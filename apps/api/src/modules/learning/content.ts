import { Prisma, QuestionStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";
import { parseOrThrow } from "../../lib/validation";
import { requireAuth } from "../../middleware/auth";

export const DEFAULT_SUBJECTS = [
  { name: "语文", description: "语言积累、阅读与表达", icon: "book-open", color: "clay", position: 1 },
  { name: "数学", description: "概念、方法与运算", icon: "sigma", color: "pine", position: 2 },
  { name: "英语", description: "词汇、语法与阅读", icon: "languages", color: "ochre", position: 3 },
  { name: "计算机专业课程", description: "专业基础与核心知识", icon: "monitor", color: "slate", position: 4 },
] as const;

const subjectCreateSchema = z.object({
  name: z.string().trim().min(1, "请输入科目名称。").max(40, "科目名称最多 40 个字符。"),
  description: z.string().trim().max(300, "科目介绍最多 300 个字符。").optional().default(""),
  icon: z.string().trim().max(32).optional().default("book"),
  color: z.string().trim().max(24).optional().default("pine"),
});
const subjectUpdateSchema = subjectCreateSchema.partial().refine((value) => Object.keys(value).length > 0, "没有需要更新的资料。");
const chapterCreateSchema = z.object({
  name: z.string().trim().min(1, "请输入章节名称。").max(80, "章节名称最多 80 个字符。"),
  parentId: z.string().uuid("上级章节无效。").nullable().optional(),
  position: z.number().int().min(0).max(100000).optional(),
});
const chapterUpdateSchema = chapterCreateSchema.partial().refine((value) => Object.keys(value).length > 0, "没有需要更新的资料。");
const kpSchema = z.object({
  subjectId: z.string().uuid("科目无效。"),
  chapterId: z.string().uuid("章节无效。").nullable().optional(),
  name: z.string().trim().min(1, "请输入知识点名称。").max(100, "知识点名称最多 100 个字符。"),
  description: z.string().trim().max(600, "知识点介绍最多 600 个字符。").optional().default(""),
  notes: z.string().max(10000, "笔记最多 10000 个字符。").optional(),
  mastery: z.enum(["not_started", "learning", "mastered"]).optional().default("not_started"),
  difficulty: z.number().int().min(1).max(5).optional().default(3),
});
const kpUpdateSchema = kpSchema.omit({ subjectId: true }).partial().refine((value) => Object.keys(value).length > 0, "没有需要更新的资料。");

function uniqueError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new AppError(409, "ALREADY_EXISTS", "这个名称已经被使用，请换一个。");
  }
  throw error;
}

async function requireSubject(userId: string, subjectId: string) {
  const subject = await prisma.subject.findFirst({ where: { id: subjectId, userId } });
  if (!subject) throw new AppError(404, "SUBJECT_NOT_FOUND", "没有找到这个科目。");
  return subject;
}

async function requireChapter(userId: string, chapterId: string) {
  const chapter = await prisma.chapter.findFirst({ where: { id: chapterId, userId } });
  if (!chapter) throw new AppError(404, "CHAPTER_NOT_FOUND", "没有找到这个章节。");
  return chapter;
}

async function descendantChapterIds(rootId: string, subjectId: string): Promise<string[]> {
  const chapters = await prisma.chapter.findMany({ where: { subjectId }, select: { id: true, parentId: true } });
  const result: string[] = [];
  const queue = [rootId];
  while (queue.length) {
    const current = queue.shift()!;
    for (const chapter of chapters) {
      if (chapter.parentId === current && !result.includes(chapter.id)) {
        result.push(chapter.id);
        queue.push(chapter.id);
      }
    }
  }
  return result;
}

function buildChapterTree(chapters: { id: string; parentId: string | null; name: string; position: number }[]) {
  const byParent = new Map<string | null, typeof chapters>();
  for (const chapter of chapters) {
    const list = byParent.get(chapter.parentId) ?? [];
    list.push(chapter);
    byParent.set(chapter.parentId, list);
  }
  const build = (parentId: string | null): unknown[] =>
    (byParent.get(parentId) ?? []).map((chapter) => ({
      id: chapter.id,
      name: chapter.name,
      parentId: chapter.parentId,
      position: chapter.position,
      children: build(chapter.id),
    }));
  return build(null);
}

async function subjectStats(userId: string, questionIds: string[]) {
  const records = await prisma.practiceRecord.findMany({
    where: { userId, questionId: { in: questionIds } },
    select: { isCorrect: true, questionId: true },
  });
  const answered = records.length;
  const correct = records.filter((record) => record.isCorrect).length;
  const wrongCount = await prisma.wrongQuestion.count({ where: { userId, questionId: { in: questionIds } } });
  return { answered, correct, wrongCount, accuracy: answered > 0 ? Math.round((correct / answered) * 1000) / 10 : null };
}

export async function listSubjects(userId: string) {
  const subjects = await prisma.subject.findMany({
    where: { userId },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    include: { _count: { select: { chapters: true, knowledgePoints: true, questions: { where: { status: QuestionStatus.ACTIVE } } } } },
  });
  const result = [];
  for (const subject of subjects) {
    const questionIds = (await prisma.question.findMany({ where: { userId, subjectId: subject.id, status: QuestionStatus.ACTIVE }, select: { id: true } })).map((q) => q.id);
    result.push({
      id: subject.id,
      name: subject.name,
      description: subject.description,
      icon: subject.icon,
      color: subject.color,
      position: subject.position,
      counts: { chapters: subject._count.chapters, knowledgePoints: subject._count.knowledgePoints, questions: subject._count.questions },
      stats: await subjectStats(userId, questionIds),
    });
  }
  return result;
}

export async function getSubjectDetail(userId: string, subjectId: string) {
  const subject = await requireSubject(userId, subjectId);
  const [chapters, points, questionRows, records] = await Promise.all([
    prisma.chapter.findMany({ where: { userId, subjectId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
    prisma.knowledgePoint.findMany({ where: { userId, subjectId }, orderBy: [{ createdAt: "asc" }] }),
    prisma.question.findMany({ where: { userId, subjectId, status: QuestionStatus.ACTIVE }, select: { id: true, chapterId: true, knowledgePoints: { select: { knowledgePointId: true } } } }),
    prisma.practiceRecord.findMany({ where: { userId }, select: { isCorrect: true, questionId: true } }),
  ]);
  const ids = questionRows.map((q) => q.id);
  const subjectQuestionIds = new Set(ids);
  const subjectRecords = records.filter((record) => subjectQuestionIds.has(record.questionId));
  const correct = subjectRecords.filter((record) => record.isCorrect).length;
  const byChapter = new Map<string, number>();
  const byPoint = new Map<string, { questionCount: number; attempts: number; correct: number }>();
  for (const q of questionRows) {
    if (q.chapterId) byChapter.set(q.chapterId, (byChapter.get(q.chapterId) ?? 0) + 1);
    for (const link of q.knowledgePoints) {
      const current = byPoint.get(link.knowledgePointId) ?? { questionCount: 0, attempts: 0, correct: 0 };
      current.questionCount += 1;
      byPoint.set(link.knowledgePointId, current);
    }
  }
  const recordByQuestion = new Map<string, { attempts: number; correct: number }>();
  for (const record of subjectRecords) {
    const current = recordByQuestion.get(record.questionId) ?? { attempts: 0, correct: 0 };
    current.attempts += 1;
    if (record.isCorrect) current.correct += 1;
    recordByQuestion.set(record.questionId, current);
  }
  for (const q of questionRows) {
    const stats = recordByQuestion.get(q.id);
    for (const link of q.knowledgePoints) {
      const point = byPoint.get(link.knowledgePointId)!;
      point.attempts += stats?.attempts ?? 0;
      point.correct += stats?.correct ?? 0;
    }
  }
  const tree = buildChapterTree(chapters).map((node) => ({
    ...(node as object),
    questionCount: byChapter.get((node as { id: string }).id) ?? 0,
  }));
  return {
    subject: { ...subject, createdAt: subject.createdAt.toISOString(), updatedAt: subject.updatedAt.toISOString() },
    chapters: tree,
    knowledgePoints: points.map((point) => {
      const s = byPoint.get(point.id) ?? { questionCount: 0, attempts: 0, correct: 0 };
      return {
        id: point.id,
        subjectId: point.subjectId,
        chapterId: point.chapterId,
        name: point.name,
        description: point.description,
        notes: point.notes ?? "",
        mastery: point.mastery,
        difficulty: point.difficulty,
        questionCount: s.questionCount,
        stats: { attempts: s.attempts, correct: s.correct, accuracy: s.attempts ? Math.round((s.correct / s.attempts) * 1000) / 10 : null },
      };
    }),
    stats: {
      questions: ids.length,
      answered: subjectRecords.length,
      correct,
      wrongCount: await prisma.wrongQuestion.count({ where: { userId, questionId: { in: ids } } }),
      accuracy: subjectRecords.length ? Math.round((correct / subjectRecords.length) * 1000) / 10 : null,
    },
  };
}

export const contentRouter = Router();
contentRouter.use(requireAuth);

contentRouter.get("/subjects", async (req, res) => {
  res.json({ subjects: await listSubjects(req.auth!.userId) });
});

contentRouter.post("/subjects", async (req, res) => {
  const input = parseOrThrow(subjectCreateSchema, req.body);
  try {
    const subject = await prisma.subject.create({ data: { ...input, userId: req.auth!.userId } });
    res.status(201).json({ subject });
  } catch (error) {
    uniqueError(error);
  }
});

contentRouter.get("/subjects/:subjectId", async (req, res) => {
  res.json(await getSubjectDetail(req.auth!.userId, req.params.subjectId as string));
});

contentRouter.patch("/subjects/:subjectId", async (req, res) => {
  const input = parseOrThrow(subjectUpdateSchema, req.body);
  await requireSubject(req.auth!.userId, req.params.subjectId as string);
  try {
    const subject = await prisma.subject.update({ where: { id: req.params.subjectId as string }, data: input });
    res.json({ subject });
  } catch (error) {
    uniqueError(error);
  }
});

contentRouter.delete("/subjects/:subjectId", async (req, res) => {
  const userId = req.auth!.userId;
  const subjectId = req.params.subjectId as string;
  await requireSubject(userId, subjectId);
  const questionCount = await prisma.question.count({ where: { userId, subjectId } });
  if (questionCount > 0) {
    throw new AppError(409, "SUBJECT_IN_USE", `这个科目下还有 ${questionCount} 道题目，请先移动或删除题目。`);
  }
  await prisma.subject.delete({ where: { id: subjectId } });
  res.status(204).end();
});

contentRouter.post("/subjects/:subjectId/chapters", async (req, res) => {
  const userId = req.auth!.userId;
  const subjectId = req.params.subjectId as string;
  await requireSubject(userId, subjectId);
  const input = parseOrThrow(chapterCreateSchema, req.body);
  if (input.parentId) {
    const parent = await requireChapter(userId, input.parentId);
    if (parent.subjectId !== subjectId) throw new AppError(400, "INVALID_PARENT", "上级章节必须属于同一科目。");
  }
  const siblings = await prisma.chapter.count({ where: { userId, subjectId, parentId: input.parentId ?? null } });
  const chapter = await prisma.chapter.create({
    data: { userId, subjectId, name: input.name, parentId: input.parentId ?? null, position: input.position ?? siblings + 1 },
  });
  res.status(201).json({ chapter });
});

contentRouter.patch("/chapters/:chapterId", async (req, res) => {
  const userId = req.auth!.userId;
  const chapter = await requireChapter(userId, req.params.chapterId as string);
  const input = parseOrThrow(chapterUpdateSchema, req.body);
  if (input.parentId !== undefined) {
    if (input.parentId === chapter.id) throw new AppError(400, "INVALID_PARENT", "章节不能成为自己的上级。");
    if (input.parentId) {
      const parent = await requireChapter(userId, input.parentId);
      if (parent.subjectId !== chapter.subjectId) throw new AppError(400, "INVALID_PARENT", "上级章节必须属于同一科目。");
      const descendants = await descendantChapterIds(chapter.id, chapter.subjectId);
      if (descendants.includes(input.parentId)) throw new AppError(400, "INVALID_PARENT", "不能把章节移动到它的下级章节。");
    }
  }
  const updated = await prisma.chapter.update({ where: { id: chapter.id }, data: input });
  res.json({ chapter: updated });
});

contentRouter.delete("/chapters/:chapterId", async (req, res) => {
  const userId = req.auth!.userId;
  const chapter = await requireChapter(userId, req.params.chapterId as string);
  const [children, questions, points] = await Promise.all([
    prisma.chapter.count({ where: { parentId: chapter.id } }),
    prisma.question.count({ where: { userId, chapterId: chapter.id } }),
    prisma.knowledgePoint.count({ where: { userId, chapterId: chapter.id } }),
  ]);
  if (children + questions + points > 0) {
    throw new AppError(409, "CHAPTER_IN_USE", "这个章节仍有子章节、知识点或题目，请先移动或删除它们。");
  }
  await prisma.chapter.delete({ where: { id: chapter.id } });
  res.status(204).end();
});

contentRouter.post("/knowledge-points", async (req, res) => {
  const userId = req.auth!.userId;
  const input = parseOrThrow(kpSchema, req.body);
  await requireSubject(userId, input.subjectId);
  if (input.chapterId) {
    const chapter = await requireChapter(userId, input.chapterId);
    if (chapter.subjectId !== input.subjectId) throw new AppError(400, "INVALID_CHAPTER", "章节必须属于所选科目。");
  }
  const point = await prisma.knowledgePoint.create({
    data: {
      userId,
      subjectId: input.subjectId,
      chapterId: input.chapterId ?? null,
      name: input.name,
      description: input.description,
      notes: input.notes ?? "",
      mastery: input.mastery,
      difficulty: input.difficulty,
    },
  });
  res.status(201).json({ knowledgePoint: point });
});

contentRouter.patch("/knowledge-points/:pointId", async (req, res) => {
  const userId = req.auth!.userId;
  const point = await prisma.knowledgePoint.findFirst({ where: { id: req.params.pointId as string, userId } });
  if (!point) throw new AppError(404, "KNOWLEDGE_POINT_NOT_FOUND", "没有找到这个知识点。");
  const input = parseOrThrow(kpUpdateSchema, req.body);
  if (input.chapterId) {
    const chapter = await requireChapter(userId, input.chapterId);
    if (chapter.subjectId !== point.subjectId) throw new AppError(400, "INVALID_CHAPTER", "章节必须属于同一科目。");
  }
  const updated = await prisma.knowledgePoint.update({
    where: { id: point.id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.mastery !== undefined ? { mastery: input.mastery } : {}),
      ...(input.difficulty !== undefined ? { difficulty: input.difficulty } : {}),
      ...(input.chapterId !== undefined ? { chapterId: input.chapterId } : {}),
    },
  });
  res.json({ knowledgePoint: updated });
});

contentRouter.delete("/knowledge-points/:pointId", async (req, res) => {
  const point = await prisma.knowledgePoint.findFirst({ where: { id: req.params.pointId as string, userId: req.auth!.userId } });
  if (!point) throw new AppError(404, "KNOWLEDGE_POINT_NOT_FOUND", "没有找到这个知识点。");
  await prisma.knowledgePoint.delete({ where: { id: point.id } });
  res.status(204).end();
});
