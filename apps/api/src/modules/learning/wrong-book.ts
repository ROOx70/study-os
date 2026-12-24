import { Prisma, WrongMasteryStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";
import { parseOrThrow } from "../../lib/validation";
import { requireAuth } from "../../middleware/auth";
import { questionInclude, serializeQuestion } from "./questions-core";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;
const INTERVALS = [1, 3, 7, 14, 30];

export async function markWrong(db: Db, userId: string, questionId: string) {
  const now = new Date();
  return db.wrongQuestion.upsert({
    where: { userId_questionId: { userId, questionId } },
    create: { userId, questionId, wrongCount: 1, firstWrongAt: now, lastWrongAt: now, nextReviewAt: now },
    update: {
      wrongCount: { increment: 1 },
      consecutiveCorrect: 0,
      intervalDays: 0,
      masteryStatus: WrongMasteryStatus.LEARNING,
      lastWrongAt: now,
      nextReviewAt: now,
    },
  });
}

export async function markWrongReviewCorrect(db: Db, userId: string, questionId: string) {
  const entry = await db.wrongQuestion.findUnique({ where: { userId_questionId: { userId, questionId } } });
  if (!entry) return null;
  const now = new Date();
  const consecutiveCorrect = entry.consecutiveCorrect + 1;
  const intervalDays = INTERVALS[Math.min(consecutiveCorrect - 1, INTERVALS.length - 1)] ?? 30;
  const masteryStatus = consecutiveCorrect >= 3 ? WrongMasteryStatus.MASTERED : WrongMasteryStatus.LEARNING;
  return db.wrongQuestion.update({
    where: { id: entry.id },
    data: {
      consecutiveCorrect,
      intervalDays,
      masteryStatus,
      lastCorrectAt: now,
      nextReviewAt: new Date(now.getTime() + intervalDays * 24 * 60 * 60 * 1000),
    },
  });
}

const listQuerySchema = z.object({
  subjectId: z.string().uuid().optional(),
  chapterId: z.string().uuid().optional(),
  knowledgePointId: z.string().uuid().optional(),
  mastery: z.enum(["all", "learning", "mastered"]).optional().default("all"),
  sort: z.enum(["wrongCount", "nextReview", "lastWrong"]).optional().default("wrongCount"),
});

function serializeEntry(entry: {
  questionId: string;
  wrongCount: number;
  consecutiveCorrect: number;
  intervalDays: number;
  masteryStatus: WrongMasteryStatus;
  firstWrongAt: Date;
  lastWrongAt: Date;
  lastCorrectAt: Date | null;
  nextReviewAt: Date;
  note: string | null;
  question: Parameters<typeof serializeQuestion>[0];
}) {
  return {
    questionId: entry.questionId,
    wrongCount: entry.wrongCount,
    consecutiveCorrect: entry.consecutiveCorrect,
    intervalDays: entry.intervalDays,
    masteryStatus: entry.masteryStatus.toLowerCase(),
    firstWrongAt: entry.firstWrongAt.toISOString(),
    lastWrongAt: entry.lastWrongAt.toISOString(),
    lastCorrectAt: entry.lastCorrectAt?.toISOString() ?? null,
    nextReviewAt: entry.nextReviewAt.toISOString(),
    due: entry.nextReviewAt.getTime() <= Date.now(),
    note: entry.note ?? "",
    question: serializeQuestion(entry.question),
  };
}

export async function listWrongBook(userId: string, filters: z.infer<typeof listQuerySchema>) {
  const where: Prisma.WrongQuestionWhereInput = {
    userId,
    ...(filters.mastery !== "all" ? { masteryStatus: filters.mastery.toUpperCase() as WrongMasteryStatus } : {}),
    ...(filters.subjectId || filters.chapterId || filters.knowledgePointId
      ? {
          question: {
            ...(filters.subjectId ? { subjectId: filters.subjectId } : {}),
            ...(filters.chapterId ? { chapterId: filters.chapterId } : {}),
            ...(filters.knowledgePointId ? { knowledgePoints: { some: { knowledgePointId: filters.knowledgePointId } } } : {}),
          },
        }
      : {}),
  };
  const orderBy: Prisma.WrongQuestionOrderByWithRelationInput[] =
    filters.sort === "nextReview"
      ? [{ nextReviewAt: "asc" }]
      : filters.sort === "lastWrong"
        ? [{ lastWrongAt: "desc" }]
        : [{ wrongCount: "desc" }, { lastWrongAt: "desc" }];
  const entries = await prisma.wrongQuestion.findMany({
    where,
    include: { question: { include: questionInclude } },
    orderBy,
    take: 500,
  });
  return entries.map(serializeEntry);
}

const updateSchema = z
  .object({
    note: z.string().max(3000, "笔记最多 3000 个字符。").optional(),
    mastered: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "没有需要更新的内容。");

export const wrongBookRouter = Router();
wrongBookRouter.use(requireAuth);

wrongBookRouter.get("/", async (req, res) => {
  try {
    const filters = parseOrThrow(listQuerySchema, req.query);
    res.json({ entries: await listWrongBook(req.auth!.userId, filters) });
  } catch (error) {
    if (error instanceof z.ZodError) throw new AppError(400, "VALIDATION_ERROR", "筛选条件无效。");
    throw error;
  }
});

wrongBookRouter.get("/:questionId/history", async (req, res) => {
  const userId = req.auth!.userId;
  const questionId = req.params.questionId as string;
  const entry = await prisma.wrongQuestion.findFirst({ where: { userId, questionId } });
  if (!entry) throw new AppError(404, "WRONG_ENTRY_NOT_FOUND", "错题本中没有这道题。");
  const [records, examAnswers] = await Promise.all([
    prisma.practiceRecord.findMany({
      where: { userId, questionId },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, selectedAnswer: true, isCorrect: true, gradingMethod: true, createdAt: true },
    }),
    prisma.examAnswer.findMany({
      where: { session: { userId, submittedAt: { not: null } }, item: { questionId } },
      include: { session: { select: { id: true, title: true, submittedAt: true } } },
      orderBy: { updatedAt: "desc" },
      take: 20,
    }),
  ]);
  res.json({
    history: [
      ...records.map((record) => ({
        kind: "practice",
        at: record.createdAt.toISOString(),
        isCorrect: record.isCorrect,
        selectedAnswer: record.selectedAnswer,
        label: record.gradingMethod === "self" ? "练习 · 自评" : "练习 · 判分",
      })),
      ...examAnswers.map((answer) => ({
        kind: "exam",
        at: (answer.session.submittedAt ?? answer.updatedAt).toISOString(),
        isCorrect: answer.isCorrect,
        selectedAnswer: answer.selectedAnswer,
        label: `考试 · ${answer.session.title}`,
      })),
    ].sort((a, b) => b.at.localeCompare(a.at)),
  });
});

wrongBookRouter.patch("/:questionId", async (req, res) => {
  const userId = req.auth!.userId;
  const questionId = req.params.questionId as string;
  const input = parseOrThrow(updateSchema, req.body);
  const entry = await prisma.wrongQuestion.findFirst({ where: { userId, questionId } });
  if (!entry) throw new AppError(404, "WRONG_ENTRY_NOT_FOUND", "错题本中没有这道题。");
  const data: Prisma.WrongQuestionUpdateInput = {};
  if (input.note !== undefined) data.note = input.note.trim();
  if (input.mastered !== undefined) {
    data.masteryStatus = input.mastered ? WrongMasteryStatus.MASTERED : WrongMasteryStatus.LEARNING;
    data.nextReviewAt = new Date(Date.now() + (input.mastered ? 30 : 0) * 24 * 60 * 60 * 1000);
    if (!input.mastered) data.consecutiveCorrect = 0;
  }
  const updated = await prisma.wrongQuestion.update({
    where: { id: entry.id },
    data,
    include: { question: { include: questionInclude } },
  });
  res.json({ entry: serializeEntry(updated) });
});
