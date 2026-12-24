import { Prisma, QuestionType } from "@prisma/client";
import { prisma } from "../../db";
import { sha256Hex } from "../../lib/crypto";
import { AppError } from "../../lib/errors";

export const QUESTION_TYPES = [
  "single_choice",
  "multiple_choice",
  "true_false",
  "fill_blank",
  "short_answer",
] as const;

export const questionInclude = {
  subject: { select: { id: true, name: true, color: true, icon: true } },
  chapter: { select: { id: true, name: true } },
  options: { orderBy: { position: "asc" } },
  knowledgePoints: {
    select: {
      knowledgePointId: true,
      knowledgePoint: { select: { id: true, name: true } },
    },
  },
  tags: { select: { tagId: true, tag: { select: { id: true, name: true } } } },
} satisfies Prisma.QuestionInclude;

export type QuestionWithDetails = Prisma.QuestionGetPayload<{ include: typeof questionInclude }>;

export type PublicQuestionType = (typeof QUESTION_TYPES)[number];

export function publicQuestionType(type: QuestionType): PublicQuestionType {
  return type.toLowerCase() as PublicQuestionType;
}

export function dbQuestionType(type: string): QuestionType {
  if (!QUESTION_TYPES.includes(type as PublicQuestionType)) {
    throw new AppError(400, "INVALID_QUESTION_TYPE", "题型无效。");
  }
  return type.toUpperCase() as QuestionType;
}

export function isChoiceType(type: QuestionType | PublicQuestionType) {
  return ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "single_choice", "multiple_choice", "true_false"].includes(type);
}

export function normalizeFillAnswer(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[\s,，。.;；:：!?！？、"“”'‘’()（）\[\]【】]/g, "");
}

export function normalizeSubmittedAnswer(type: QuestionType, raw: unknown): unknown {
  if (["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE"].includes(type)) {
    if (!Array.isArray(raw) || raw.some((value) => typeof value !== "string")) {
      throw new AppError(400, "INVALID_ANSWER", "选择题答案必须是一个或多个选项。");
    }
    const keys = [...new Set(raw.map((value) => value.trim().toUpperCase()))].sort();
    if (type !== "MULTIPLE_CHOICE" && keys.length !== 1) {
      throw new AppError(400, "INVALID_ANSWER", "单选题只能选择一个答案。");
    }
    if (keys.length === 0 || keys.length > 8) throw new AppError(400, "INVALID_ANSWER", "请选择答案。");
    return keys;
  }
  if (typeof raw !== "string") throw new AppError(400, "INVALID_ANSWER", "请输入答案。");
  const answer = raw.trim();
  if (!answer) throw new AppError(400, "INVALID_ANSWER", "请输入答案。");
  if (answer.length > 2000) throw new AppError(400, "INVALID_ANSWER", "答案过长。");
  return answer;
}

export function gradeObjective(
  question: { type: QuestionType; correctKeys: Prisma.JsonValue | null; acceptedAnswers: Prisma.JsonValue | null },
  answer: unknown,
): boolean {
  if (question.type === "SHORT_ANSWER") {
    throw new AppError(400, "SELF_ASSESSMENT_REQUIRED", "简答题需要人工评分。");
  }
  if (question.type === "FILL_BLANK") {
    if (typeof answer !== "string" || !Array.isArray(question.acceptedAnswers)) return false;
    const accepted = question.acceptedAnswers.filter((item): item is string => typeof item === "string").map(normalizeFillAnswer);
    return accepted.includes(normalizeFillAnswer(answer));
  }
  if (!Array.isArray(answer) || !Array.isArray(question.correctKeys)) return false;
  const selected = answer.filter((item): item is string => typeof item === "string").slice().sort();
  const correct = question.correctKeys.filter((item): item is string => typeof item === "string").slice().sort();
  return selected.length === correct.length && selected.every((value, index) => value === correct[index]);
}

export function makeContentHash(input: {
  type: QuestionType;
  stem: string;
  options?: { key: string; content: string }[];
}) {
  const normalized = [
    input.type,
    input.stem.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase(),
    ...(input.options ?? []).map((option) => `${option.key.toUpperCase()}:${option.content.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase()}`),
  ].join("|");
  return sha256Hex(normalized);
}

export type RawQuestionContent = {
  type: QuestionType;
  stem: string;
  explanation?: string;
  difficulty?: number;
  source?: string;
  options?: { key: string; content: string }[];
  correctKeys?: string[];
  acceptedAnswers?: string[];
  referenceAnswer?: string;
  rubric?: string;
};

export type NormalizedQuestionContent = {
  type: QuestionType;
  stem: string;
  explanation: string;
  difficulty: number;
  source: string;
  options: { key: string; content: string; position: number }[];
  correctKeys: string[] | null;
  acceptedAnswers: string[] | null;
  referenceAnswer: string | null;
  rubric: string | null;
  contentHash: string;
};

export function normalizeQuestionContent(input: RawQuestionContent): NormalizedQuestionContent {
  const type = input.type;
  const stem = input.stem.trim();
  if (!stem) throw new AppError(400, "VALIDATION_ERROR", "题干不能为空。");
  if (stem.length > 10000) throw new AppError(400, "VALIDATION_ERROR", "题干过长。");
  const explanation = (input.explanation ?? "").trim();
  if (explanation.length > 10000) throw new AppError(400, "VALIDATION_ERROR", "答案解析过长。");
  const difficulty = input.difficulty ?? 3;
  if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) throw new AppError(400, "VALIDATION_ERROR", "难度必须是 1–5 的整数。");
  const source = (input.source ?? "").trim();
  if (source.length > 160) throw new AppError(400, "VALIDATION_ERROR", "题目来源最多 160 个字符。");

  let options: NormalizedQuestionContent["options"] = [];
  let correctKeys: string[] | null = null;
  let acceptedAnswers: string[] | null = null;
  let referenceAnswer: string | null = null;
  let rubric: string | null = null;

  if (type === "SINGLE_CHOICE" || type === "MULTIPLE_CHOICE" || type === "TRUE_FALSE") {
    let rawOptions = input.options ?? [];
    if (type === "TRUE_FALSE" && rawOptions.length === 0) {
      rawOptions = [{ key: "A", content: "正确" }, { key: "B", content: "错误" }];
    }
    if (rawOptions.length < 2 || rawOptions.length > 8) throw new AppError(400, "VALIDATION_ERROR", "选择题需要 2–8 个选项。");
    const seen = new Set<string>();
    options = rawOptions.map((option, index) => {
      const key = option.key.trim().toUpperCase();
      const content = option.content.trim();
      if (!/^[A-H]$/.test(key)) throw new AppError(400, "VALIDATION_ERROR", "选项标号必须为 A–H。");
      if (seen.has(key)) throw new AppError(400, "VALIDATION_ERROR", "选项标号不能重复。");
      if (!content || content.length > 2000) throw new AppError(400, "VALIDATION_ERROR", "选项内容不能为空或过长。");
      seen.add(key);
      return { key, content, position: index + 1 };
    });
    const keys = [...new Set((input.correctKeys ?? []).map((key) => key.trim().toUpperCase()))].filter(Boolean).sort();
    if (keys.length === 0) throw new AppError(400, "VALIDATION_ERROR", "请设置正确答案。");
    if ((type === "SINGLE_CHOICE" || type === "TRUE_FALSE") && keys.length !== 1) throw new AppError(400, "VALIDATION_ERROR", "单选题和判断题只能设置一个正确答案。");
    if (keys.some((key) => !seen.has(key))) throw new AppError(400, "VALIDATION_ERROR", "正确答案不在选项中。");
    correctKeys = keys;
  } else if (type === "FILL_BLANK") {
    acceptedAnswers = [...new Set((input.acceptedAnswers ?? []).map((value) => value.trim()).filter(Boolean))].slice(0, 20);
    if (acceptedAnswers.length === 0) throw new AppError(400, "VALIDATION_ERROR", "填空题至少需要一个可接受答案。");
    if (acceptedAnswers.some((value) => value.length > 500)) throw new AppError(400, "VALIDATION_ERROR", "填空题答案过长。");
  } else if (type === "SHORT_ANSWER") {
    referenceAnswer = (input.referenceAnswer ?? "").trim();
    if (!referenceAnswer) throw new AppError(400, "VALIDATION_ERROR", "简答题需要提供参考答案。");
    if (referenceAnswer.length > 10000) throw new AppError(400, "VALIDATION_ERROR", "参考答案过长。");
    rubric = (input.rubric ?? "").trim() || null;
    if (rubric && rubric.length > 5000) throw new AppError(400, "VALIDATION_ERROR", "评分要点过长。");
  }

  return {
    type,
    stem,
    explanation,
    difficulty,
    source,
    options,
    correctKeys,
    acceptedAnswers,
    referenceAnswer,
    rubric,
    contentHash: makeContentHash({ type, stem, options: options.map(({ key, content }) => ({ key, content })) }),
  };
}

export function publicAnswerForQuestion(question: {
  type: QuestionType;
  correctKeys: Prisma.JsonValue | null;
  acceptedAnswers: Prisma.JsonValue | null;
  referenceAnswer: string | null;
  rubric: string | null;
}) {
  return {
    correctKeys: Array.isArray(question.correctKeys) ? question.correctKeys : [],
    acceptedAnswers: Array.isArray(question.acceptedAnswers) ? question.acceptedAnswers : [],
    referenceAnswer: question.referenceAnswer ?? "",
    rubric: question.rubric ?? "",
  };
}

export function serializeQuestion(question: QuestionWithDetails, { withAnswer = true }: { withAnswer?: boolean } = {}) {
  return {
    id: question.id,
    type: publicQuestionType(question.type),
    stem: question.stem,
    explanation: question.explanation ?? "",
    difficulty: question.difficulty,
    source: question.source,
    status: question.status.toLowerCase(),
    subject: question.subject,
    chapter: question.chapter,
    knowledgePoints: question.knowledgePoints.map((link) => link.knowledgePoint),
    tags: question.tags.map((link) => link.tag),
    options: question.options.map((option) => ({ id: option.id, key: option.key, content: option.content })),
    createdAt: question.createdAt.toISOString(),
    updatedAt: question.updatedAt.toISOString(),
    ...(withAnswer
      ? {
          correctKeys: Array.isArray(question.correctKeys) ? question.correctKeys : [],
          acceptedAnswers: Array.isArray(question.acceptedAnswers) ? question.acceptedAnswers : [],
          referenceAnswer: question.referenceAnswer ?? "",
          rubric: question.rubric ?? "",
        }
      : {}),
  };
}

export async function findQuestionForUser(userId: string, questionId: string) {
  const question = await prisma.question.findFirst({ where: { id: questionId, userId }, include: questionInclude });
  if (!question) throw new AppError(404, "QUESTION_NOT_FOUND", "没有找到这道题目。");
  return question;
}
