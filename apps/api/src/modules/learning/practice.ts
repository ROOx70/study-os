import { PracticeItemStatus, PracticeMode, Prisma, QuestionStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";
import { parseOrThrow } from "../../lib/validation";
import { requireAuth } from "../../middleware/auth";
import {
  QUESTION_TYPES,
  dbQuestionType,
  gradeObjective,
  normalizeSubmittedAnswer,
  questionInclude,
  serializeQuestion,
} from "./questions-core";
import { markWrong, markWrongReviewCorrect } from "./wrong-book";

import { settleGroup } from "../points/service";
import { lockAccount } from "../points/ledger";

const modeValues = ["sequential", "random", "chapter", "knowledge_point", "wrong", "custom"] as const;
const createSessionSchema = z.object({
  mode: z.enum(modeValues, { error: "练习模式无效。" }),
  subjectId: z.string().uuid().optional(),
  chapterId: z.string().uuid().optional(),
  knowledgePointId: z.string().uuid().optional(),
  questionType: z.enum(QUESTION_TYPES).optional(),
  difficulty: z.number().int().min(1).max(5).optional(),
  count: z.number().int().min(1).max(200).optional(),
  order: z.enum(["sequential", "random"]).optional(),
});
const markSchema = z.object({ markedForReview: z.boolean() });
const submitSchema = z.object({ answer: z.unknown() });
const selfGradeSchema = z.object({ correct: z.boolean() });

const sessionInclude = {
  answerGroup: { select: { id: true, snapshots: true, reward: true } },
  subject: { select: { id: true, name: true, color: true } },
  items: {
    orderBy: { position: "asc" as const },
    include: { question: { include: questionInclude } },
  },
} satisfies Prisma.PracticeSessionInclude;

type SessionWithItems = Prisma.PracticeSessionGetPayload<{ include: typeof sessionInclude }>;
type SessionItemWithQuestion = SessionWithItems["items"][number];

function hiddenQuestion(question: SessionItemWithQuestion["question"]) {
  const full = serializeQuestion(question, { withAnswer: false }) as Record<string, unknown>;
  delete full.explanation;
  return full;
}

type Snapshot = ReturnType<typeof serializeQuestion>;
function snapshotFor(session: SessionWithItems, item: SessionItemWithQuestion) {
  const snapshots = session.answerGroup?.snapshots as Record<string, Snapshot> | undefined;
  return snapshots?.[item.questionId];
}

function serializeItem(item: SessionItemWithQuestion, snapshot?: Snapshot) {
  const reveal = item.status === "CORRECT" || item.status === "WRONG" || item.status === "AWAITING_SELF_GRADE";
  let question: Record<string, unknown> = reveal ? serializeQuestion(item.question) : hiddenQuestion(item.question);
  if (snapshot) {
    question = { ...snapshot };
    if (!reveal) {
      for (const field of ["correctKeys", "acceptedAnswers", "referenceAnswer", "rubric", "explanation"]) {
        delete question[field];
      }
    }
  }
  return {
    id: item.id,
    position: item.position,
    status: item.status.toLowerCase(),
    selectedAnswer: item.selectedAnswer ?? null,
    markedForReview: item.markedForReview,
    answeredAt: item.answeredAt?.toISOString() ?? null,
    question,
  };
}

function serializeSession(session: SessionWithItems) {
  const answered = session.items.filter((item) => item.status === "CORRECT" || item.status === "WRONG").length;
  const pending = session.items.filter((item) => item.status === "AWAITING_SELF_GRADE").length;
  return {
    id: session.id,
    mode: session.mode.toLowerCase(),
    status: session.status.toLowerCase(),
    subject: session.subject,
    startedAt: session.startedAt.toISOString(),
    completedAt: session.completedAt?.toISOString() ?? null,
    totalQuestions: session.totalQuestions,
    correctCount: session.correctCount,
    wrongCount: session.wrongCount,
    currentCombo: session.currentCombo,
    bestCombo: session.bestCombo,
    progress: { answered, pending, remaining: session.totalQuestions - answered - pending },
    points: session.answerGroup ? { groupId: session.answerGroup.id, reward: session.answerGroup.reward } : null,
    items: session.items.map(item => serializeItem(item, snapshotFor(session, item))),
  };
}

async function getOwnedSession(userId: string, sessionId: string) {
  const session = await prisma.practiceSession.findFirst({ where: { id: sessionId, userId }, include: sessionInclude });
  if (!session) throw new AppError(404, "PRACTICE_NOT_FOUND", "没有找到这次练习。");
  return session;
}

async function chapterSubtreeIds(userId: string, subjectId: string | undefined, rootId: string) {
  const chapters = await prisma.chapter.findMany({ where: { userId, ...(subjectId ? { subjectId } : {}) }, select: { id: true, parentId: true } });
  const ids = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const chapter of chapters) {
      if (chapter.parentId && ids.has(chapter.parentId) && !ids.has(chapter.id)) { ids.add(chapter.id); changed = true; }
    }
  }
  return [...ids];
}

function shuffled<T>(values: T[]): T[] {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

async function buildSession(userId: string, input: z.infer<typeof createSessionSchema>) {
  if (input.subjectId) {
    const subject = await prisma.subject.findFirst({ where: { id: input.subjectId, userId } });
    if (!subject) throw new AppError(404, "SUBJECT_NOT_FOUND", "没有找到这个科目。");
  }
  let chapterIds: string[] | null = null;
  if (input.chapterId) {
    const chapter = await prisma.chapter.findFirst({ where: { id: input.chapterId, userId } });
    if (!chapter) throw new AppError(404, "CHAPTER_NOT_FOUND", "没有找到这个章节。");
    if (input.subjectId && chapter.subjectId !== input.subjectId) throw new AppError(400, "INVALID_CHAPTER", "章节必须属于所选科目。");
    chapterIds = await chapterSubtreeIds(userId, input.subjectId, input.chapterId);
  }
  if (input.knowledgePointId) {
    const point = await prisma.knowledgePoint.findFirst({ where: { id: input.knowledgePointId, userId } });
    if (!point) throw new AppError(404, "KNOWLEDGE_POINT_NOT_FOUND", "没有找到这个知识点。");
    if (input.subjectId && point.subjectId !== input.subjectId) throw new AppError(400, "INVALID_KNOWLEDGE_POINT", "知识点必须属于所选科目。");
  }
  if (input.mode === "chapter" && !input.chapterId) throw new AppError(400, "CHAPTER_REQUIRED", "章节练习需要选择一个章节。");
  if (input.mode === "knowledge_point" && !input.knowledgePointId) throw new AppError(400, "KNOWLEDGE_POINT_REQUIRED", "知识点专项需要选择一个知识点。");
  if (input.mode === "custom" && !input.subjectId && !input.chapterId && !input.knowledgePointId && !input.questionType && !input.difficulty) {
    throw new AppError(400, "FILTER_REQUIRED", "自定义练习至少需要设置一个筛选条件。");
  }

  let questions = await prisma.question.findMany({
    where: { userId, status: QuestionStatus.ACTIVE },
    include: questionInclude,
    orderBy: { createdAt: "asc" },
  });
  const type = input.questionType ? dbQuestionType(input.questionType) : null;
  questions = questions.filter((question) => {
    if (input.subjectId && question.subjectId !== input.subjectId) return false;
    if (chapterIds && (!question.chapterId || !chapterIds.includes(question.chapterId))) return false;
    if (input.knowledgePointId && !question.knowledgePoints.some((link) => link.knowledgePointId === input.knowledgePointId)) return false;
    if (type && question.type !== type) return false;
    if (input.difficulty && question.difficulty !== input.difficulty) return false;
    return true;
  });
  if (input.mode === "wrong") {
    const wrongEntries = await prisma.wrongQuestion.findMany({ where: { userId }, select: { questionId: true, nextReviewAt: true, wrongCount: true } });
    const wrongMap = new Map(wrongEntries.map((entry) => [entry.questionId, entry]));
    questions = questions.filter((question) => wrongMap.has(question.id)).sort((a, b) => {
      const wa = wrongMap.get(a.id)!;
      const wb = wrongMap.get(b.id)!;
      return wa.nextReviewAt.getTime() - wb.nextReviewAt.getTime() || wb.wrongCount - wa.wrongCount;
    });
  }
  const order = input.mode === "random" ? "random" : input.mode === "wrong" ? "sequential" : input.order ?? (input.mode === "custom" ? "random" : "sequential");
  if (order === "random") questions = shuffled(questions);
  if (input.mode === "sequential" && questions.length) {
    const answered = await prisma.practiceRecord.findMany({
      where: { userId, session: { mode: "SEQUENTIAL" } },
      distinct: ["questionId"], select: { questionId: true },
    });
    const seen = new Set(answered.map(record => record.questionId));
    const remaining = questions.filter(question => !seen.has(question.id));
    if (remaining.length) questions = remaining;
  }
  const defaultCount = input.mode === "sequential" ? 5 :
    input.mode === "chapter" || input.mode === "knowledge_point" ? 200 : input.mode === "random" ? 10 : 20;
  questions = questions.slice(0, input.count ?? defaultCount);
  if (questions.length === 0) throw new AppError(400, "NO_QUESTIONS", "没有符合条件的题目，请调整范围或先导入题目。");

  const session = await prisma.practiceSession.create({
    data: {
      userId,
      subjectId: input.subjectId ?? null,
      mode: input.mode.toUpperCase() as PracticeMode,
      totalQuestions: questions.length,
      config: { ...input, order },
      items: { create: questions.map((question, index) => ({ questionId: question.id, position: index + 1 })) },
    },
    include: sessionInclude,
  });
  return serializeSession(session);
}

export const practiceRouter = Router();
practiceRouter.use(requireAuth);

practiceRouter.post("/sessions", async (req, res) => {
  const input = parseOrThrow(createSessionSchema, req.body);
  res.status(201).json({ session: await buildSession(req.auth!.userId, input) });
});

practiceRouter.get("/sessions", async (req, res) => {
  const userId = req.auth!.userId;
  const sessions = await prisma.practiceSession.findMany({ where: { userId }, orderBy: { startedAt: "desc" }, take: 30, include: { answerGroup: { select: { id: true } }, subject: { select: { id: true, name: true, color: true } } } });
  res.json({
    sessions: sessions.map((session) => ({
      id: session.id,
      isPoints: Boolean(session.answerGroup),
      mode: session.mode.toLowerCase(),
      status: session.status.toLowerCase(),
      subject: session.subject,
      totalQuestions: session.totalQuestions,
      correctCount: session.correctCount,
      wrongCount: session.wrongCount,
      bestCombo: session.bestCombo,
      startedAt: session.startedAt.toISOString(),
      completedAt: session.completedAt?.toISOString() ?? null,
    })),
  });
});

practiceRouter.get("/sessions/:sessionId", async (req, res) => {
  res.json({ session: serializeSession(await getOwnedSession(req.auth!.userId, req.params.sessionId as string)) });
});

practiceRouter.patch("/sessions/:sessionId/items/:itemId", async (req, res) => {
  const input = parseOrThrow(markSchema, req.body);
  const session = await getOwnedSession(req.auth!.userId, req.params.sessionId as string);
  const item = session.items.find((entry) => entry.id === req.params.itemId);
  if (!item) throw new AppError(404, "PRACTICE_ITEM_NOT_FOUND", "没有找到这道练习题。");
  await prisma.practiceSessionItem.update({ where: { id: item.id }, data: { markedForReview: input.markedForReview } });
  res.json({ markedForReview: input.markedForReview });
});

function validateChoiceKeys(question: { type: SessionItemWithQuestion["question"]["type"]; options: { key: string }[] }, answer: unknown) {
  if (question.type === "SINGLE_CHOICE" || question.type === "MULTIPLE_CHOICE" || question.type === "TRUE_FALSE") {
    const optionKeys = new Set(question.options.map((option) => option.key));
    if (Array.isArray(answer) && answer.some((key) => typeof key !== "string" || !optionKeys.has(key))) {
      throw new AppError(400, "INVALID_ANSWER", "所选选项不存在。");
    }
  }
}

async function finalizeItem(
  userId: string,
  sessionId: string,
  item: SessionItemWithQuestion,
  answer: unknown,
  correct: boolean,
  gradingMethod: "objective" | "self",
) {
  await prisma.$transaction(async (tx) => {
    await lockAccount(tx, userId);
    const session = await tx.practiceSession.findFirstOrThrow({
      where: { id: sessionId, userId },
      include: { answerGroup: { select: { id: true } } },
    });
    const current = await tx.practiceSessionItem.findFirstOrThrow({ where: { id: item.id, sessionId } });
    const expected = gradingMethod === "self" ? "AWAITING_SELF_GRADE" : "UNANSWERED";
    if (current.status !== expected || session.status === "COMPLETED") {
      if (session.answerGroup && current.status === (correct ? "CORRECT" : "WRONG") &&
          JSON.stringify(current.selectedAnswer) === JSON.stringify(answer)) return;
      throw new AppError(409, "ALREADY_ANSWERED", "这道题已经提交过了。");
    }
    const now = new Date();
    const nextCombo = correct ? session.currentCombo + 1 : 0;
    await tx.practiceSessionItem.update({
      where: { id: item.id },
      data: { status: correct ? "CORRECT" : "WRONG", selectedAnswer: answer as Prisma.InputJsonValue, answeredAt: now },
    });
    await tx.practiceRecord.create({
      data: { userId, sessionId, itemId: item.id, questionId: item.questionId,
        selectedAnswer: answer as Prisma.InputJsonValue, isCorrect: correct, gradingMethod },
    });
    if (!correct) await markWrong(tx, userId, item.questionId);
    else if (session.mode === PracticeMode.WRONG) await markWrongReviewCorrect(tx, userId, item.questionId);
    const remaining = await tx.practiceSessionItem.count({ where: { sessionId, status: { in: ["UNANSWERED", "AWAITING_SELF_GRADE"] } } });
    await tx.practiceSession.update({
      where: { id: sessionId },
      data: {
        correctCount: { increment: correct ? 1 : 0 },
        wrongCount: { increment: correct ? 0 : 1 },
        currentCombo: nextCombo, bestCombo: Math.max(session.bestCombo, nextCombo), lastActivityAt: now,
        ...(remaining === 0 ? { status: "COMPLETED", completedAt: now } : {}),
      },
    });
    if (remaining === 0 && session.answerGroup) await settleGroup(tx, userId, sessionId, session.answerGroup.id);
  });
  return serializeSession(await getOwnedSession(userId, sessionId));
}

practiceRouter.post("/sessions/:sessionId/items/:itemId/submit", async (req, res) => {
  const userId = req.auth!.userId;
  const input = parseOrThrow(submitSchema.strict(), req.body);
  const session = await getOwnedSession(userId, req.params.sessionId as string);
  const item = session.items.find(entry => entry.id === req.params.itemId);
  if (!item) throw new AppError(404, "PRACTICE_ITEM_NOT_FOUND", "没有找到这道练习题。");
  const snapshot = snapshotFor(session, item);
  const question = snapshot ? { ...snapshot, type: dbQuestionType(snapshot.type) } : item.question;
  const answer = normalizeSubmittedAnswer(question.type, input.answer);
  validateChoiceKeys(question, answer);
  if (item.status !== PracticeItemStatus.UNANSWERED) {
    if (snapshot && JSON.stringify(item.selectedAnswer) === JSON.stringify(answer)) {
      res.json({ requiresSelfAssessment: false, correct: item.status === "CORRECT", answer, session: serializeSession(session) });
      return;
    }
    throw new AppError(409, "ALREADY_ANSWERED", "这道题已经提交过了。");
  }
  if (question.type === "SHORT_ANSWER") {
    await prisma.$transaction([
      prisma.practiceSessionItem.update({ where: { id: item.id, status: "UNANSWERED" }, data: { status: "AWAITING_SELF_GRADE", selectedAnswer: answer as Prisma.InputJsonValue, answeredAt: new Date() } }),
      prisma.practiceSession.update({ where: { id: session.id }, data: { lastActivityAt: new Date() } }),
    ]);
    res.json({ requiresSelfAssessment: true, session: serializeSession(await getOwnedSession(userId, session.id)) });
    return;
  }

  const correct = gradeObjective({ ...question, correctKeys: question.correctKeys ?? null, acceptedAnswers: question.acceptedAnswers ?? null }, answer);
  const updated = await finalizeItem(userId, session.id, item, answer, correct, "objective");
  res.json({ requiresSelfAssessment: false, correct, answer, session: updated });
});

practiceRouter.post("/sessions/:sessionId/items/:itemId/self-grade", async (req, res) => {
  const input = parseOrThrow(selfGradeSchema, req.body);
  const userId = req.auth!.userId;
  const session = await getOwnedSession(userId, req.params.sessionId as string);
  const item = session.items.find((entry) => entry.id === req.params.itemId);
  if (!item) throw new AppError(404, "PRACTICE_ITEM_NOT_FOUND", "没有找到这道练习题。");
  if (item.status !== PracticeItemStatus.AWAITING_SELF_GRADE || item.question.type !== "SHORT_ANSWER") {
    throw new AppError(409, "NOT_PENDING_SELF_GRADE", "这道题不需要人工自评。");
  }
  const updated = await finalizeItem(userId, session.id, item, item.selectedAnswer ?? "", input.correct, "self");
  res.json({ correct: input.correct, session: updated });
});
