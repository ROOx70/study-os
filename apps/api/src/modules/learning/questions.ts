import ExcelJS from "exceljs";
import { Prisma, QuestionStatus, type PrismaClient } from "@prisma/client";
import { Router, type Request } from "express";
import multer from "multer";
import { z } from "zod";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";
import { parseOrThrow } from "../../lib/validation";
import { requireAuth } from "../../middleware/auth";
import {
  QUESTION_TYPES,
  dbQuestionType,
  findQuestionForUser,
  normalizeQuestionContent,
  questionInclude,
  serializeQuestion,
  type NormalizedQuestionContent,
  type QuestionWithDetails,
} from "./questions-core";

type Tx = Prisma.TransactionClient;
type QuestionDb = PrismaClient | Tx;

const questionInputSchema = z.object({
  type: z.enum(QUESTION_TYPES, { error: "题型无效。" }),
  stem: z.string().min(1, "题干不能为空。").max(10000, "题干过长。"),
  explanation: z.string().max(10000, "答案解析过长。").optional(),
  difficulty: z.number().int().min(1).max(5).optional(),
  source: z.string().max(160, "题目来源最多 160 个字符。").optional(),
  subjectId: z.string().uuid("科目无效。"),
  chapterId: z.string().uuid("章节无效。").nullable().optional(),
  knowledgePointIds: z.array(z.string().uuid()).max(12).optional(),
  tags: z.array(z.string().trim().min(1).max(24)).max(10).optional(),
  options: z.array(z.object({ key: z.string().max(4), content: z.string().max(2000) })).max(8).optional(),
  correctKeys: z.array(z.string().max(4)).max(8).optional(),
  acceptedAnswers: z.array(z.string().max(500)).max(20).optional(),
  referenceAnswer: z.string().max(10000).optional(),
  rubric: z.string().max(5000).optional(),
});

const questionQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  subjectId: z.string().uuid().optional(),
  chapterId: z.string().uuid().optional(),
  type: z.enum(QUESTION_TYPES).optional(),
  difficulty: z.coerce.number().int().min(1).max(5).optional(),
  includeArchived: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).max(10000).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

const bulkIdsSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(500) });
const bulkMoveSchema = bulkIdsSchema.extend({
  subjectId: z.string().uuid("目标科目无效。"),
  chapterId: z.string().uuid().nullable().optional(),
});

const importQuestionSchema = z.object({
  type: z.enum(QUESTION_TYPES),
  stem: z.string().max(10000),
  explanation: z.string().max(10000).optional().default(""),
  difficulty: z.number().int().min(1).max(5).optional().default(3),
  source: z.string().max(160).optional().default(""),
  subjectId: z.string().uuid(),
  chapterName: z.string().max(300).optional().default(""),
  knowledgePointNames: z.array(z.string().trim().min(1).max(100)).max(12).optional().default([]),
  tags: z.array(z.string().trim().min(1).max(24)).max(10).optional().default([]),
  options: z.array(z.object({ key: z.string().max(4), content: z.string().max(2000) })).max(8).optional().default([]),
  correctKeys: z.array(z.string().max(4)).max(8).optional().default([]),
  acceptedAnswers: z.array(z.string().max(500)).max(20).optional().default([]),
  referenceAnswer: z.string().max(10000).optional().default(""),
  rubric: z.string().max(5000).optional().default(""),
});

const importCommitSchema = z.object({
  rows: z.array(z.object({ rowNumber: z.number().int().min(1), question: importQuestionSchema })).min(1).max(2000),
  includeDuplicates: z.boolean().optional().default(false),
});

async function ensureSubjectAndChapter(db: QuestionDb, userId: string, subjectId: string, chapterId?: string | null) {
  const subject = await db.subject.findFirst({ where: { id: subjectId, userId } });
  if (!subject) throw new AppError(400, "SUBJECT_NOT_FOUND", "所选科目不存在。");
  if (chapterId) {
    const chapter = await db.chapter.findFirst({ where: { id: chapterId, userId, subjectId } });
    if (!chapter) throw new AppError(400, "CHAPTER_NOT_FOUND", "章节不存在或不属于所选科目。");
  }
}

function dedupeNames(values: string[] | undefined, max: number): string[] {
  return [...new Set((values ?? []).map((value) => value.trim()).filter(Boolean))].slice(0, max);
}

async function createQuestionInTransaction(
  tx: Tx,
  userId: string,
  input: {
    subjectId: string;
    chapterId: string | null;
    normalized: NormalizedQuestionContent;
    knowledgePointIds: string[];
    tagNames: string[];
  },
) {
  const normalized = input.normalized;
  const question = await tx.question.create({
    data: {
      userId,
      subjectId: input.subjectId,
      chapterId: input.chapterId,
      type: normalized.type,
      stem: normalized.stem,
      explanation: normalized.explanation,
      difficulty: normalized.difficulty,
      source: normalized.source,
      correctKeys: normalized.correctKeys ?? Prisma.DbNull,
      acceptedAnswers: normalized.acceptedAnswers ?? Prisma.DbNull,
      referenceAnswer: normalized.referenceAnswer,
      rubric: normalized.rubric,
      contentHash: normalized.contentHash,
      options: {
        create: normalized.options.map((option) => ({ key: option.key, content: option.content, position: option.position })),
      },
      knowledgePoints: {
        create: input.knowledgePointIds.map((knowledgePointId) => ({ knowledgePointId })),
      },
    },
  });
  for (const name of input.tagNames) {
    const tag = await tx.tag.upsert({
      where: { userId_name: { userId, name } },
      create: { userId, name },
      update: {},
    });
    await tx.questionTag.create({ data: { questionId: question.id, tagId: tag.id } });
  }
  return question.id;
}

async function requireOwnedKnowledgePoints(userId: string, subjectId: string, ids: string[], chapterId?: string | null) {
  if (ids.length === 0) return [];
  const points = await prisma.knowledgePoint.findMany({ where: { id: { in: ids }, userId }, select: { id: true, subjectId: true, chapterId: true } });
  if (points.length !== ids.length) throw new AppError(400, "KNOWLEDGE_POINT_NOT_FOUND", "部分知识点不存在。");
  if (points.some((point) => point.subjectId !== subjectId)) throw new AppError(400, "KNOWLEDGE_POINT_SUBJECT", "知识点必须属于所选科目。");
  if (chapterId && points.some((point) => point.chapterId && point.chapterId !== chapterId)) {
    throw new AppError(400, "KNOWLEDGE_POINT_CHAPTER", "知识点不属于所选章节。");
  }
  return ids;
}

function parseQuestionInput(input: z.infer<typeof questionInputSchema>) {
  const normalized = normalizeQuestionContent({
    type: dbQuestionType(input.type),
    stem: input.stem,
    explanation: input.explanation,
    difficulty: input.difficulty,
    source: input.source,
    options: input.options,
    correctKeys: input.correctKeys,
    acceptedAnswers: input.acceptedAnswers,
    referenceAnswer: input.referenceAnswer,
    rubric: input.rubric,
  });
  return {
    normalized,
    tags: dedupeNames(input.tags, 10),
    knowledgePointIds: [...new Set(input.knowledgePointIds ?? [])].slice(0, 12),
  };
}

async function createQuestionForUser(userId: string, input: z.infer<typeof questionInputSchema>) {
  await ensureSubjectAndChapter(prisma, userId, input.subjectId, input.chapterId);
  const { normalized, tags, knowledgePointIds } = parseQuestionInput(input);
  await requireOwnedKnowledgePoints(userId, input.subjectId, knowledgePointIds, input.chapterId);
  const id = await prisma.$transaction((tx) =>
    createQuestionInTransaction(tx, userId, {
      subjectId: input.subjectId,
      chapterId: input.chapterId ?? null,
      normalized,
      knowledgePointIds,
      tagNames: tags,
    }),
  );
  return (await prisma.question.findUnique({ where: { id }, include: questionInclude })) as QuestionWithDetails;
}

async function listQuestionsFor(userId: string, filters: z.infer<typeof questionQuerySchema>) {
  const page = filters.page ?? 1;
  const pageSize = filters.pageSize ?? 20;
  const where: Prisma.QuestionWhereInput = {
    userId,
    ...(filters.subjectId ? { subjectId: filters.subjectId } : {}),
    ...(filters.chapterId ? { chapterId: filters.chapterId } : {}),
    ...(filters.type ? { type: dbQuestionType(filters.type) } : {}),
    ...(filters.difficulty ? { difficulty: filters.difficulty } : {}),
    ...(filters.includeArchived === "true" ? {} : { status: QuestionStatus.ACTIVE }),
    ...(filters.search
      ? {
          OR: [
            { stem: { contains: filters.search } },
            { explanation: { contains: filters.search } },
            { source: { contains: filters.search } },
          ],
        }
      : {}),
  };
  const [total, questions] = await Promise.all([
    prisma.question.count({ where }),
    prisma.question.findMany({ where, include: questionInclude, orderBy: { updatedAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
  ]);
  return { total, page, pageSize, questions: questions.map((question) => serializeQuestion(question)) };
}

async function deleteOrArchive(userId: string, questionId: string) {
  const question = await findQuestionForUser(userId, questionId);
  if (question.status === QuestionStatus.ARCHIVED) return { archived: true };
  const [practiceItems, records, wrong, examQuestions, examSessionQuestions] = await Promise.all([
    prisma.practiceSessionItem.count({ where: { questionId } }),
    prisma.practiceRecord.count({ where: { questionId } }),
    prisma.wrongQuestion.count({ where: { questionId } }),
    prisma.examQuestion.count({ where: { questionId } }),
    prisma.examSessionQuestion.count({ where: { questionId } }),
  ]);
  if (practiceItems + records + wrong + examQuestions + examSessionQuestions > 0) {
    await prisma.question.update({ where: { id: questionId }, data: { status: QuestionStatus.ARCHIVED } });
    return { archived: true };
  }
  await prisma.question.delete({ where: { id: questionId } });
  return { archived: false };
}

const TEXT_HEADERS = [
  "type",
  "stem",
  "options",
  "correct_answer",
  "accepted_answers",
  "reference_answer",
  "rubric",
  "explanation",
  "subject",
  "chapter",
  "knowledge_points",
  "difficulty",
  "source",
  "tags",
] as const;

const SAMPLE_ROW = {
  type: "single_choice",
  stem: "示例：下列哪个数是质数？",
  options: "A. 4\nB. 5\nC. 6\nD. 8",
  correct_answer: "B",
  accepted_answers: "",
  reference_answer: "",
  rubric: "",
  explanation: "5 只能被 1 和它本身整除，所以是质数。",
  subject: "数学",
  chapter: "数与代数/质数与合数",
  knowledge_points: "质数的定义",
  difficulty: "2",
  source: "示例题",
  tags: "示例",
};

function stringValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(stringValue).filter(Boolean).join("\n");
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if ("key" in record && "content" in record) return `${stringValue(record.key)}. ${stringValue(record.content)}`;
    return Object.entries(record).map(([key, entry]) => `${key}. ${stringValue(entry)}`).join("\n");
  }
  return String(value).trim();
}

function parseCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index]!;
    const next = input[index + 1];
    if (quoted) {
      if (character === '"' && next === '"') { cell += '"'; index += 1; }
      else if (character === '"') quoted = false;
      else cell += character;
    } else if (character === '"') quoted = true;
    else if (character === ",") { row.push(cell); cell = ""; }
    else if (character === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (character !== "\r") cell += character;
  }
  if (cell.length > 0 || row.length > 0) { row.push(cell); rows.push(row); }
  return rows;
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(rows: Record<string, unknown>[]): string {
  return [TEXT_HEADERS.join(","), ...rows.map((row) => TEXT_HEADERS.map((header) => csvCell(row[header])).join(","))].join("\r\n");
}

async function parseImportFile(file: Express.Multer.File) {
  const extension = (file.originalname.split(".").pop() ?? "").toLowerCase();
  if (!["xlsx", "csv", "json"].includes(extension)) throw new AppError(400, "UNSUPPORTED_IMPORT_FILE", "仅支持 XLSX、CSV 或 JSON 文件。");
  let records: Record<string, unknown>[] = [];

  if (extension === "json") {
    let parsed: unknown;
    try { parsed = JSON.parse(file.buffer.toString("utf8")); } catch { throw new AppError(400, "INVALID_IMPORT_FILE", "JSON 文件格式不正确。"); }
    const list = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === "object" && Array.isArray((parsed as { questions?: unknown }).questions) ? (parsed as { questions: unknown[] }).questions : null);
    if (!list) throw new AppError(400, "INVALID_IMPORT_FILE", "JSON 文件需要是题目数组或 { questions: [...] }。");
    if (list.some((item) => !item || typeof item !== "object")) throw new AppError(400, "INVALID_IMPORT_FILE", "JSON 题目必须是对象。");
    records = list.map((item, index) => ({ ...(item as Record<string, unknown>), __rowNumber: index + 1 }));
  } else if (extension === "csv") {
    const rows = parseCsv(file.buffer.toString("utf8"));
    if (rows.length < 1) throw new AppError(400, "INVALID_IMPORT_FILE", "CSV 文件为空。");
    const headers = rows[0]!.map((header) => header.trim().toLowerCase());
    if (!headers.includes("type") || !headers.includes("stem")) throw new AppError(400, "INVALID_IMPORT_FILE", "CSV 需要包含 type、stem 表头。");
    records = rows.slice(1).filter((row) => row.some((cell) => cell.trim() !== "")).map((row, index) => ({
      ...Object.fromEntries(headers.map((header, column) => [header, row[column] ?? ""])),
      __rowNumber: index + 2,
    }));
  } else {
    const workbook = new ExcelJS.Workbook();
    try { await workbook.xlsx.load(file.buffer as never); } catch { throw new AppError(400, "INVALID_IMPORT_FILE", "XLSX 文件格式不正确。"); }
    const sheet = workbook.getWorksheet("Questions") ?? workbook.worksheets[0];
    if (!sheet) throw new AppError(400, "INVALID_IMPORT_FILE", "工作簿里没有题目工作表。");
    const headers = (sheet.getRow(1).values as unknown[]).slice(1).map((value) => stringValue(value).toLowerCase());
    if (!headers.includes("type") || !headers.includes("stem")) throw new AppError(400, "INVALID_IMPORT_FILE", "工作簿第一行需要包含 type、stem 表头。");
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const record: Record<string, unknown> = {};
      let hasValue = false;
      headers.forEach((header, index) => {
        const value = row.getCell(index + 1).text.trim();
        if (value) hasValue = true;
        record[header] = value;
      });
      if (hasValue) records.push({ ...record, __rowNumber: rowNumber });
    });
  }

  if (records.length === 0) throw new AppError(400, "EMPTY_IMPORT", "没有找到可读取的题目行。");
  if (records.length > 2000) throw new AppError(400, "IMPORT_TOO_LARGE", "单次最多导入 2000 道题，请拆分文件后重试。");
  return records;
}

function parseType(value: unknown): string {
  const normalized = stringValue(value).toLowerCase().replace(/[\s-]+/g, "_");
  const map: Record<string, string> = {
    single: "single_choice", single_choice: "single_choice", "单选": "single_choice", "单选题": "single_choice",
    multiple: "multiple_choice", multiple_choice: "multiple_choice", "多选": "multiple_choice", "多选题": "multiple_choice",
    true_false: "true_false", judge: "true_false", "判断": "true_false", "判断题": "true_false",
    fill: "fill_blank", fill_blank: "fill_blank", "填空": "fill_blank", "填空题": "fill_blank",
    short: "short_answer", short_answer: "short_answer", "简答": "short_answer", "简答题": "short_answer",
  };
  return map[normalized] ?? normalized;
}

function parseOptions(value: unknown): { key: string; content: string }[] {
  if (Array.isArray(value)) {
    return value.map((item, index) => {
      if (item && typeof item === "object") {
        const record = item as Record<string, unknown>;
        return { key: stringValue(record.key) || String.fromCharCode(65 + index), content: stringValue(record.content) };
      }
      const text = stringValue(item);
      const match = /^([A-Ha-h])\s*[.．、:：|)\]]\s*(.+)$/.exec(text);
      return { key: match?.[1] ?? String.fromCharCode(65 + index), content: match?.[2] ?? text };
    });
  }
  const text = stringValue(value);
  if (!text) return [];
  const pieces = text.split(/\r?\n|\|\||;/).map((piece) => piece.trim()).filter(Boolean);
  return pieces.map((piece, index) => {
    const match = /^([A-Ha-h])\s*[.．、:：|)\]]\s*(.+)$/.exec(piece);
    return { key: match?.[1]?.toUpperCase() ?? String.fromCharCode(65 + index), content: match?.[2] ?? piece };
  });
}

function splitNames(value: unknown): string[] {
  const text = stringValue(value);
  if (!text) return [];
  return [...new Set(text.split(/\r?\n|[|;；]/).map((part) => part.trim()).filter(Boolean))];
}

function parseImportAnswer(type: string, record: Record<string, unknown>) {
  if (type === "single_choice" || type === "multiple_choice" || type === "true_false") {
    const answer = stringValue(record.correct_answer);
    if (type === "true_false" && /^(正确|对|true|t|√|是)$/i.test(answer)) return { correctKeys: ["A"] };
    if (type === "true_false" && /^(错误|错|false|f|×|否)$/i.test(answer)) return { correctKeys: ["B"] };
    return { correctKeys: [...new Set(answer.toUpperCase().match(/[A-H]/g) ?? [])].sort() };
  }
  if (type === "fill_blank") {
    const raw = stringValue(record.accepted_answers) || stringValue(record.correct_answer);
    return { acceptedAnswers: raw.split(/[|\r\n]/).map((part) => part.trim()).filter(Boolean) };
  }
  return {
    referenceAnswer: stringValue(record.reference_answer) || stringValue(record.correct_answer),
    rubric: stringValue(record.rubric),
  };
}

function importContent(input: z.infer<typeof importQuestionSchema>) {
  const type = dbQuestionType(input.type);
  const parsed = parseImportAnswer(input.type, {
    correct_answer: input.correctKeys.join(""),
    accepted_answers: input.acceptedAnswers.join("|"),
    reference_answer: input.referenceAnswer,
    rubric: input.rubric,
  });
  return normalizeQuestionContent({
    type,
    stem: input.stem,
    explanation: input.explanation,
    difficulty: input.difficulty,
    source: input.source,
    options: input.options,
    ...parsed,
  });
}

async function ensureChapterPath(tx: Tx, userId: string, subjectId: string, rawPath: string): Promise<string | null> {
  const names = rawPath.split(/[\/>]/).map((name) => name.trim()).filter(Boolean).slice(0, 8);
  if (names.length === 0) return null;
  let parentId: string | null = null;
  for (const name of names) {
    let chapter: { id: string } | null = await tx.chapter.findFirst({ where: { userId, subjectId, parentId, name } });
    if (!chapter) {
      const count: number = await tx.chapter.count({ where: { userId, subjectId, parentId: parentId as string | null } });
      chapter = await tx.chapter.create({ data: { userId, subjectId, parentId: parentId as string | null, name: name.slice(0, 80), position: count + 1 } });
    }
    parentId = chapter.id;
  }
  return parentId;
}

async function ensurePointNames(tx: Tx, userId: string, subjectId: string, chapterId: string | null, names: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const name of dedupeNames(names, 12)) {
    let point = await tx.knowledgePoint.findFirst({ where: { userId, subjectId, name } });
    if (!point) point = await tx.knowledgePoint.create({ data: { userId, subjectId, chapterId, name: name.slice(0, 100) } });
    ids.push(point.id);
  }
  return ids;
}

async function buildWorkbook(rows: Record<string, unknown>[], includeInstructions: boolean) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "STUDY OS";
  const sheet = workbook.addWorksheet("Questions");
  sheet.columns = TEXT_HEADERS.map((header) => ({ header, key: header, width: ["stem", "options", "explanation", "reference_answer", "rubric"].includes(header) ? 42 : 20 }));
  for (const row of rows) sheet.addRow(row);
  sheet.getRow(1).font = { bold: true, color: { argb: "FFF6F2E8" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF153F35" } };
  if (includeInstructions) {
    const guide = workbook.addWorksheet("填写说明");
    guide.getColumn(1).width = 110;
    [
      "STUDY OS 题库导入模板",
      "请在 Questions 表填写题目，第一行是字段名，不要修改字段名；示例行请在正式导入前删除或替换。",
      "type：single_choice 单选 / multiple_choice 多选 / true_false 判断 / fill_blank 填空 / short_answer 简答。",
      "options：选择题选项写在同一个单元格，每行一个，如 A. 选项一（Excel 内按 Alt+Enter 换行）；判断题可留空。",
      "correct_answer：选择题写正确选项字母（多选如 A,C 或 AC）；判断题可写 正确/错误 或 A/B。",
      "accepted_answers：填空题可接受答案用 | 分隔；reference_answer：简答题参考答案；rubric：评分要点。",
      "subject：必须与账户中已存在的科目名称一致；chapter 用 / 分隔层级，不存在时会自动创建。",
      "knowledge_points / tags：用 | 或 ; 分隔；不存在的知识点和标签会自动创建。difficulty 为 1–5。",
      "单次最多 2000 行，文件不超过 10 MB。CSV 使用 UTF-8；JSON 使用题目对象数组并可用 options 数组。",
    ].forEach((line, index) => { const cell = guide.getCell(`A${index + 1}`); cell.value = line; if (index === 0) cell.font = { bold: true, size: 15 }; });
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function parseFilters(req: Request) {
  return questionQuerySchema.parse(req.query);
}

async function allQuestionsForExport(userId: string, filters: z.infer<typeof questionQuerySchema>) {
  const result = await listQuestionsFor(userId, { ...filters, page: 1, pageSize: 100 });
  // Fetch in pages so exports are not capped at 100 questions.
  const all = [...result.questions];
  const total = result.total;
  for (let page = 2; all.length < total; page += 1) {
    const next = await listQuestionsFor(userId, { ...filters, page, pageSize: 100 });
    if (next.questions.length === 0) break;
    all.push(...next.questions);
  }
  return all;
}

function exportRows(questions: ReturnType<typeof serializeQuestion>[]) {
  return questions.map((question) => ({
    type: question.type,
    stem: question.stem,
    options: question.options.map((option) => `${option.key}. ${option.content}`).join("\n"),
    correct_answer: question.correctKeys?.join(",") ?? "",
    accepted_answers: question.acceptedAnswers?.join("|") ?? "",
    reference_answer: question.referenceAnswer,
    rubric: question.rubric,
    explanation: question.explanation,
    subject: question.subject.name,
    chapter: question.chapter?.name ?? "",
    knowledge_points: question.knowledgePoints.map((point) => point.name).join("|"),
    difficulty: String(question.difficulty),
    source: question.source,
    tags: question.tags.map((tag) => tag.name).join("|"),
  }));
}

export const questionsRouter = Router();
questionsRouter.use(requireAuth);

const importUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 } });

questionsRouter.get("/import/template", async (req, res) => {
  const format = req.query.format === "json" ? "json" : req.query.format === "csv" ? "csv" : "xlsx";
  if (format === "json") return res.type("application/json").json([SAMPLE_ROW]);
  if (format === "csv") return res.type("text/csv").send(toCsv([SAMPLE_ROW]));
  const buffer = await buildWorkbook([SAMPLE_ROW], true);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", 'attachment; filename="study-os-question-template.xlsx"');
  res.send(buffer);
});

questionsRouter.post("/import/preview", importUpload.single("file"), async (req, res) => {
  if (!req.file) throw new AppError(400, "FILE_REQUIRED", "请选择题库文件。");
  const rawRows = await parseImportFile(req.file);
  const userId = req.auth!.userId;
  const subjects = await prisma.subject.findMany({ where: { userId }, select: { id: true, name: true } });
  const subjectByLower = new Map(subjects.map((subject) => [subject.name.toLowerCase(), subject]));
  const existingHashes = new Set((await prisma.question.findMany({ where: { userId }, select: { contentHash: true } })).map((q) => q.contentHash));
  const seen = new Set<string>();
  const rows: unknown[] = [];

  for (const record of rawRows) {
    const rowNumber = Number(record.__rowNumber ?? rows.length + 2);
    try {
      const type = parseType(record.type);
      const subjectName = stringValue(record.subject);
      const subject = subjectByLower.get(subjectName.toLowerCase());
      if (!subject) throw new AppError(400, "UNKNOWN_SUBJECT", `未找到科目「${subjectName || "未填写"}」；请先创建该科目，或在表格中使用已有科目名称。`);
      const options = parseOptions(record.options);
      const answer = parseImportAnswer(type, record);
      const normalized = normalizeQuestionContent({
        type: dbQuestionType(type),
        stem: stringValue(record.stem),
        explanation: stringValue(record.explanation),
        difficulty: Number(stringValue(record.difficulty) || 3),
        source: stringValue(record.source),
        options,
        ...answer,
      });
      const question = {
        type,
        stem: normalized.stem,
        explanation: normalized.explanation,
        difficulty: normalized.difficulty,
        source: normalized.source,
        subjectId: subject.id,
        chapterName: stringValue(record.chapter),
        knowledgePointNames: dedupeNames(splitNames(record.knowledge_points), 12),
        tags: dedupeNames(splitNames(record.tags), 10),
        options: normalized.options.map(({ key, content }) => ({ key, content })),
        correctKeys: normalized.correctKeys ?? [],
        acceptedAnswers: normalized.acceptedAnswers ?? [],
        referenceAnswer: normalized.referenceAnswer ?? "",
        rubric: normalized.rubric ?? "",
        contentHash: normalized.contentHash,
      };
      const duplicate = existingHashes.has(normalized.contentHash) || seen.has(normalized.contentHash);
      seen.add(normalized.contentHash);
      rows.push({ rowNumber, status: duplicate ? "duplicate" : "valid", errors: [], question, subjectName: subject.name });
    } catch (error) {
      rows.push({ rowNumber, status: "error", errors: [error instanceof Error ? error.message : "这一行无法识别。"], question: null });
    }
  }
  const summary = {
    total: rows.length,
    valid: rows.filter((row) => (row as { status: string }).status === "valid").length,
    duplicates: rows.filter((row) => (row as { status: string }).status === "duplicate").length,
    errors: rows.filter((row) => (row as { status: string }).status === "error").length,
  };
  res.json({ filename: req.file.originalname, summary, rows });
});

questionsRouter.post("/import/commit", async (req, res) => {
  const input = parseOrThrow(importCommitSchema, req.body);
  const userId = req.auth!.userId;
  const existingHashes = new Set((await prisma.question.findMany({ where: { userId }, select: { contentHash: true } })).map((q) => q.contentHash));
  let created = 0;
  let skippedDuplicates = 0;
  const errors: { rowNumber: number; message: string }[] = [];
  const createdQuestionIds: string[] = [];

  for (const row of input.rows) {
    try {
      const question = row.question;
      const subject = await prisma.subject.findFirst({ where: { id: question.subjectId, userId }, select: { id: true } });
      if (!subject) throw new AppError(400, "SUBJECT_NOT_FOUND", "科目不存在。");
      const normalized = importContent(question);
      if (!input.includeDuplicates && (existingHashes.has(normalized.contentHash) || createdQuestionIds.length > 0 && existingHashes.has(normalized.contentHash))) {
        skippedDuplicates += 1;
        continue;
      }
      const id = await prisma.$transaction(async (tx) => {
        const chapterId = await ensureChapterPath(tx, userId, question.subjectId, question.chapterName);
        const pointIds = await ensurePointNames(tx, userId, question.subjectId, chapterId, question.knowledgePointNames);
        return createQuestionInTransaction(tx, userId, {
          subjectId: question.subjectId,
          chapterId,
          normalized,
          knowledgePointIds: pointIds,
          tagNames: dedupeNames(question.tags, 10),
        });
      });
      created += 1;
      createdQuestionIds.push(id);
      existingHashes.add(normalized.contentHash);
    } catch (error) {
      errors.push({ rowNumber: row.rowNumber, message: error instanceof Error ? error.message : "导入失败。" });
    }
  }
  res.json({ created, skippedDuplicates, errors, createdQuestionIds });
});

questionsRouter.get("/export", async (req, res) => {
  const filters = parseFilters(req);
  const format = req.query.format === "csv" ? "csv" : req.query.format === "json" ? "json" : "xlsx";
  const questions = await allQuestionsForExport(req.auth!.userId, filters);
  const rows = exportRows(questions);
  if (format === "json") {
    res.setHeader("Content-Disposition", 'attachment; filename="study-os-questions.json"');
    res.type("application/json").send(JSON.stringify(rows, null, 2));
    return;
  }
  if (format === "csv") {
    res.setHeader("Content-Disposition", 'attachment; filename="study-os-questions.csv"');
    res.type("text/csv").send(toCsv(rows));
    return;
  }
  const buffer = await buildWorkbook(rows, false);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", 'attachment; filename="study-os-questions.xlsx"');
  res.send(buffer);
});

questionsRouter.post("/bulk-delete", async (req, res) => {
  const { ids } = parseOrThrow(bulkIdsSchema, req.body);
  let deleted = 0;
  let archived = 0;
  for (const id of ids) {
    try {
      const result = await deleteOrArchive(req.auth!.userId, id);
      if (result.archived) archived += 1; else deleted += 1;
    } catch (error) {
      if (!(error instanceof AppError && error.statusCode === 404)) throw error;
    }
  }
  res.json({ deleted, archived });
});

questionsRouter.post("/bulk-move", async (req, res) => {
  const input = parseOrThrow(bulkMoveSchema, req.body);
  await ensureSubjectAndChapter(prisma, req.auth!.userId, input.subjectId, input.chapterId);
  const result = await prisma.question.updateMany({
    where: { id: { in: input.ids }, userId: req.auth!.userId },
    data: { subjectId: input.subjectId, chapterId: input.chapterId ?? null },
  });
  res.json({ moved: result.count });
});

questionsRouter.get("/", async (req, res) => {
  try {
    const filters = parseFilters(req);
    res.json(await listQuestionsFor(req.auth!.userId, filters));
  } catch (error) {
    if (error instanceof z.ZodError) throw new AppError(400, "VALIDATION_ERROR", "筛选条件无效。");
    throw error;
  }
});

questionsRouter.post("/", async (req, res) => {
  const input = parseOrThrow(questionInputSchema, req.body);
  const question = await createQuestionForUser(req.auth!.userId, input);
  res.status(201).json({ question: serializeQuestion(question) });
});

questionsRouter.get("/:questionId", async (req, res) => {
  const question = await findQuestionForUser(req.auth!.userId, req.params.questionId as string);
  res.json({ question: serializeQuestion(question) });
});

questionsRouter.patch("/:questionId", async (req, res) => {
  const userId = req.auth!.userId;
  const existing = await findQuestionForUser(userId, req.params.questionId as string);
  const input = parseOrThrow(questionInputSchema, req.body);
  await ensureSubjectAndChapter(prisma, userId, input.subjectId, input.chapterId);
  const { normalized, tags, knowledgePointIds } = parseQuestionInput(input);
  await requireOwnedKnowledgePoints(userId, input.subjectId, knowledgePointIds, input.chapterId);
  await prisma.$transaction(async (tx) => {
    await tx.questionOption.deleteMany({ where: { questionId: existing.id } });
    await tx.questionKnowledgePoint.deleteMany({ where: { questionId: existing.id } });
    await tx.questionTag.deleteMany({ where: { questionId: existing.id } });
    await tx.question.update({
      where: { id: existing.id },
      data: {
        type: normalized.type,
        stem: normalized.stem,
        explanation: normalized.explanation,
        difficulty: normalized.difficulty,
        source: normalized.source,
        subjectId: input.subjectId,
        chapterId: input.chapterId ?? null,
        correctKeys: normalized.correctKeys ?? Prisma.DbNull,
        acceptedAnswers: normalized.acceptedAnswers ?? Prisma.DbNull,
        referenceAnswer: normalized.referenceAnswer,
        rubric: normalized.rubric,
        contentHash: normalized.contentHash,
        options: { create: normalized.options },
        knowledgePoints: { create: knowledgePointIds.map((knowledgePointId) => ({ knowledgePointId })) },
      },
    });
    for (const name of tags) {
      const tag = await tx.tag.upsert({ where: { userId_name: { userId, name } }, create: { userId, name }, update: {} });
      await tx.questionTag.create({ data: { questionId: existing.id, tagId: tag.id } });
    }
  });
  const updated = await findQuestionForUser(userId, existing.id);
  res.json({ question: serializeQuestion(updated) });
});

questionsRouter.delete("/:questionId", async (req, res) => {
  res.json(await deleteOrArchive(req.auth!.userId, req.params.questionId as string));
});
