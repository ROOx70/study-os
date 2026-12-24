import { ExamSessionStatus, Prisma, QuestionStatus, type QuestionType } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";
import { parseOrThrow } from "../../lib/validation";
import { requireAuth } from "../../middleware/auth";
import { QUESTION_TYPES, dbQuestionType, gradeObjective, normalizeSubmittedAnswer, questionInclude } from "../learning/questions-core";
import { markWrong, markWrongReviewCorrect } from "../learning/wrong-book";

type Snapshot = {
  id: string; type: QuestionType; stem: string; explanation: string; difficulty: number; source: string;
  subject: { id: string; name: string }; chapter: { id: string; name: string } | null;
  knowledgePoints: { id: string; name: string }[]; tags: { id: string; name: string }[];
  options: { key: string; content: string }[]; correctKeys: string[]; acceptedAnswers: string[];
  referenceAnswer: string; rubric: string;
};

const manualItemSchema = z.object({ questionId: z.string().uuid(), score: z.number().int().min(1).max(100) });
const createPaperSchema = z.object({
  title: z.string().trim().min(1, "请输入试卷名称。").max(100),
  description: z.string().trim().max(500).optional().default(""),
  durationMinutes: z.number().int().min(1).max(600),
  assemblyMode: z.enum(["auto", "manual"]),
  subjectId: z.string().uuid().optional(),
  types: z.array(z.enum(QUESTION_TYPES)).optional(),
  count: z.number().int().min(1).max(200).optional(),
  perQuestionScore: z.number().int().min(1).max(100).optional(),
  items: z.array(manualItemSchema).min(1).max(200).optional(),
});
const answerSchema = z.object({ selectedAnswer: z.unknown().optional(), markedForReview: z.boolean().optional() });
const gradeSchema = z.object({ awardedScore: z.number().int().min(0).max(100), comment: z.string().trim().max(500).optional() });

const snapshotFrom = (question: Prisma.QuestionGetPayload<{ include: typeof questionInclude }>): Snapshot => ({
  id: question.id, type: question.type, stem: question.stem, explanation: question.explanation ?? "", difficulty: question.difficulty, source: question.source,
  subject: { id: question.subject.id, name: question.subject.name }, chapter: question.chapter,
  knowledgePoints: question.knowledgePoints.map((link) => link.knowledgePoint), tags: question.tags.map((link) => link.tag),
  options: question.options.map((option) => ({ key: option.key, content: option.content })),
  correctKeys: Array.isArray(question.correctKeys) ? question.correctKeys.filter((x): x is string => typeof x === "string") : [],
  acceptedAnswers: Array.isArray(question.acceptedAnswers) ? question.acceptedAnswers.filter((x): x is string => typeof x === "string") : [],
  referenceAnswer: question.referenceAnswer ?? "", rubric: question.rubric ?? "",
});

function publicSnapshot(snapshot: Snapshot, reveal: boolean) {
  const base = {
    id: snapshot.id, type: snapshot.type.toLowerCase(), stem: snapshot.stem, difficulty: snapshot.difficulty, source: snapshot.source,
    subject: snapshot.subject, chapter: snapshot.chapter, knowledgePoints: snapshot.knowledgePoints, tags: snapshot.tags, options: snapshot.options,
  };
  return reveal ? { ...base, explanation: snapshot.explanation, correctKeys: snapshot.correctKeys, acceptedAnswers: snapshot.acceptedAnswers, referenceAnswer: snapshot.referenceAnswer, rubric: snapshot.rubric } : base;
}

const sessionInclude = { questions: { orderBy: { position: "asc" as const }, include: { answer: true } } } satisfies Prisma.ExamSessionInclude;
type SessionWithQuestions = Prisma.ExamSessionGetPayload<{ include: typeof sessionInclude }>;

async function loadSession(userId: string, sessionId: string) {
  const session = await prisma.examSession.findFirst({ where: { id: sessionId, userId }, include: sessionInclude });
  if (!session) throw new AppError(404, "EXAM_SESSION_NOT_FOUND", "没有找到这场考试。");
  return session;
}

export async function sweepExpiredExamSessions() {
  const expired = await prisma.examSession.findMany({ where: { status: ExamSessionStatus.IN_PROGRESS, deadlineAt: { lte: new Date() } }, select: { id: true, userId: true }, take: 50 });
  for (const item of expired) {
    try { await finalizeExam(item.userId, item.id, true); } catch { /* next sweep retries; API remains available */ }
  }
}

async function finalizeExam(userId: string, sessionId: string, auto: boolean) {
  const session = await loadSession(userId, sessionId);
  if (session.status !== ExamSessionStatus.IN_PROGRESS) return session;
  const now = new Date();
  const autoSubmitted = auto || session.deadlineAt.getTime() <= now.getTime();
  let objectiveScore = 0;
  let subjectiveScore = 0;
  let hasPendingManual = false;
  for (const item of session.questions) {
    const snapshot = item.snapshot as unknown as Snapshot;
    const answer = item.answer;
    if (!answer) continue;
    const selected = answer.selectedAnswer;
    const hasAnswer = selected !== null && selected !== undefined && (!Array.isArray(selected) || selected.length > 0) && selected !== "";
    let isCorrect: boolean | null = false;
    let awardedScore = 0;
    let gradedAt: Date | null = now;
    if (snapshot.type === "SHORT_ANSWER") {
      if (hasAnswer) { isCorrect = null; awardedScore = 0; gradedAt = null; hasPendingManual = true; }
    } else if (hasAnswer) {
      const correct = gradeObjective({ type: snapshot.type, correctKeys: snapshot.correctKeys, acceptedAnswers: snapshot.acceptedAnswers }, selected);
      isCorrect = correct;
      awardedScore = correct ? Number(item.score) : 0;
      if (correct) objectiveScore += awardedScore;
      await prisma.$transaction(async (tx) => {
        if (correct) await markWrongReviewCorrect(tx, userId, snapshot.id); else await markWrong(tx, userId, snapshot.id);
      });
    }
    await prisma.examAnswer.update({
      where: { id: answer.id },
      data: { isCorrect, awardedScore, gradedAt },
    });
  }
  // If the same question was answered correctly in a normal exam, it must not stay in the wrong book.
  for (const item of session.questions) {
    const snapshot = item.snapshot as unknown as Snapshot;
    if (snapshot.type === "SHORT_ANSWER" || !item.answer) continue;
    if (item.answer.isCorrect === true || item.answer.awardedScore !== null) {
      // Objective correctness is handled above. This loop is intentionally left to keep historical exam data stable.
    }
  }
  const finalized = await prisma.examSession.update({
    where: { id: session.id },
    data: {
      status: hasPendingManual ? ExamSessionStatus.PARTIALLY_GRADED : ExamSessionStatus.GRADED,
      submittedAt: now, autoSubmitted, objectiveScore, subjectiveScore, finalScore: objectiveScore + subjectiveScore, lastSavedAt: now,
    },
    include: sessionInclude,
  });
  return finalized;
}

function sessionProgress(session: SessionWithQuestions) {
  const answers = session.questions.map((item) => item.answer).filter((answer): answer is NonNullable<typeof answer> => Boolean(answer));
  return {
    answered: answers.filter((answer) => answer.selectedAnswer !== null && !(Array.isArray(answer.selectedAnswer) && answer.selectedAnswer.length === 0) && answer.selectedAnswer !== "").length,
    flagged: answers.filter((answer) => answer.markedForReview).length,
    total: session.questions.length,
  };
}

function serializeSession(session: SessionWithQuestions) {
  return {
    id: session.id, paperId: session.paperId, title: session.title, status: session.status.toLowerCase(),
    durationMinutes: session.durationMinutes, maxScore: Number(session.maxScore), objectiveScore: Number(session.objectiveScore),
    subjectiveScore: Number(session.subjectiveScore), finalScore: Number(session.finalScore),
    startedAt: session.startedAt.toISOString(), deadlineAt: session.deadlineAt.toISOString(), serverNow: new Date().toISOString(),
    submittedAt: session.submittedAt?.toISOString() ?? null, autoSubmitted: session.autoSubmitted, lastSavedAt: session.lastSavedAt.toISOString(),
    progress: sessionProgress(session),
    questions: session.questions.map((item) => {
      const snapshot = item.snapshot as unknown as Snapshot;
      return {
        itemId: item.id, position: item.position, score: Number(item.score),
        selectedAnswer: item.answer?.selectedAnswer ?? null,
        markedForReview: item.answer?.markedForReview ?? false,
        question: publicSnapshot(snapshot, false),
      };
    }),
  };
}

function reportOf(session: SessionWithQuestions) {
  let correct = 0, wrong = 0, unanswered = 0, pendingManual = 0;
  const byType = new Map<string, { type: string; total: number; correct: number; score: number; maxScore: number }>();
  const bySubject = new Map<string, { subject: string; total: number; correct: number; score: number; maxScore: number }>();
  const questions = session.questions.map((item) => {
    const snapshot = item.snapshot as unknown as Snapshot;
    const answer = item.answer;
    const selected = answer?.selectedAnswer;
    const answered = selected !== null && selected !== undefined && selected !== "" && !(Array.isArray(selected) && selected.length === 0);
    const pending = snapshot.type === "SHORT_ANSWER" && answered && answer?.gradedAt === null;
    const isCorrect = answer?.isCorrect ?? null;
    if (pending) pendingManual += 1;
    else if (!answered) unanswered += 1;
    else if (isCorrect) correct += 1;
    else wrong += 1;
    const type = snapshot.type.toLowerCase();
    const t = byType.get(type) ?? { type, total: 0, correct: 0, score: 0, maxScore: 0 };
    t.total += 1; if (isCorrect) t.correct += 1; t.score += Number(answer?.awardedScore ?? 0); t.maxScore += Number(item.score); byType.set(type, t);
    const s = bySubject.get(snapshot.subject.name) ?? { subject: snapshot.subject.name, total: 0, correct: 0, score: 0, maxScore: 0 };
    s.total += 1; if (isCorrect) s.correct += 1; s.score += Number(answer?.awardedScore ?? 0); s.maxScore += Number(item.score); bySubject.set(snapshot.subject.name, s);
    return {
      itemId: item.id, position: item.position, score: Number(item.score), awardedScore: answer?.awardedScore === null || answer?.awardedScore === undefined ? null : Number(answer.awardedScore),
      isCorrect, needsManual: pending, selectedAnswer: selected ?? null, markedForReview: answer?.markedForReview ?? false,
      gradingComment: answer?.gradingComment ?? "", question: publicSnapshot(snapshot, true),
    };
  });
  return {
    id: session.id, paperId: session.paperId, title: session.title, status: session.status.toLowerCase(),
    durationMinutes: session.durationMinutes, maxScore: Number(session.maxScore), objectiveScore: Number(session.objectiveScore),
    subjectiveScore: Number(session.subjectiveScore), finalScore: Number(session.finalScore),
    percent: Number(session.maxScore) > 0 ? Math.round((Number(session.finalScore) / Number(session.maxScore)) * 1000) / 10 : 0,
    startedAt: session.startedAt.toISOString(), submittedAt: session.submittedAt?.toISOString() ?? null, autoSubmitted: session.autoSubmitted,
    stats: { total: session.questions.length, correct, wrong, unanswered, pendingManual },
    byType: [...byType.values()], bySubject: [...bySubject.values()], questions,
  };
}

export const examsRouter = Router();
examsRouter.use(requireAuth);

examsRouter.get("/papers", async (req, res) => {
  const userId = req.auth!.userId;
  const papers = await prisma.examPaper.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, include: { _count: { select: { questions: true, sessions: true } } } });
  res.json({ papers: papers.map((paper) => ({ id: paper.id, title: paper.title, description: paper.description, durationMinutes: paper.durationMinutes, totalScore: Number(paper.totalScore), assemblyMode: paper.assemblyMode.toLowerCase(), questionCount: paper._count.questions, sessionCount: paper._count.sessions, createdAt: paper.createdAt.toISOString() })) });
});

examsRouter.post("/papers", async (req, res) => {
  const input = parseOrThrow(createPaperSchema, req.body);
  const userId = req.auth!.userId;
  if (input.assemblyMode === "manual") {
    if (!input.items || input.items.length === 0) throw new AppError(400, "ITEMS_REQUIRED", "手动组卷至少需要选择一道题。");
    const ids = input.items.map((item) => item.questionId);
    if (new Set(ids).size !== ids.length) throw new AppError(400, "DUPLICATE_QUESTION", "同一道题不能重复加入试卷。");
    const count = await prisma.question.count({ where: { userId, id: { in: ids }, status: QuestionStatus.ACTIVE } });
    if (count !== ids.length) throw new AppError(400, "QUESTION_NOT_FOUND", "部分题目不存在或已归档。");
  } else {
    if (!input.count || !input.perQuestionScore) throw new AppError(400, "AUTO_SETTINGS_REQUIRED", "自动组卷需要设置题量与每题分值。");
  }
  const paper = await prisma.$transaction(async (tx) => {
    let items: { questionId: string; score: number }[] = input.items ?? [];
    if (input.assemblyMode === "auto") {
      let candidates = await tx.question.findMany({ where: { userId, status: QuestionStatus.ACTIVE, ...(input.subjectId ? { subjectId: input.subjectId } : {}), ...(input.types?.length ? { type: { in: input.types.map((type) => dbQuestionType(type)) } } : {}) }, select: { id: true }, orderBy: { createdAt: "asc" } });
      candidates = candidates.sort(() => Math.random() - 0.5).slice(0, input.count!);
      if (candidates.length < input.count!) throw new AppError(400, "NOT_ENOUGH_QUESTIONS", `符合条件的题目不足，需要 ${input.count} 道，当前只有 ${candidates.length} 道。`);
      items = candidates.map((question) => ({ questionId: question.id, score: input.perQuestionScore! }));
    }
    const totalScore = items.reduce((sum, item) => sum + item.score, 0);
    return tx.examPaper.create({
      data: {
        userId, title: input.title, description: input.description, durationMinutes: input.durationMinutes, totalScore,
        assemblyMode: input.assemblyMode === "auto" ? "AUTO" : "MANUAL",
        blueprint: input.assemblyMode === "auto" ? { subjectId: input.subjectId ?? null, types: input.types ?? [], count: input.count, perQuestionScore: input.perQuestionScore } : undefined,
        questions: { create: items.map((item, index) => ({ questionId: item.questionId, position: index + 1, score: item.score })) },
      },
      include: { _count: { select: { questions: true } } },
    });
  });
  res.status(201).json({ paper: { id: paper.id, title: paper.title, questionCount: paper._count.questions, totalScore: Number(paper.totalScore) } });
});

examsRouter.delete("/papers/:paperId", async (req, res) => {
  const userId = req.auth!.userId;
  const paper = await prisma.examPaper.findFirst({ where: { id: req.params.paperId as string, userId } });
  if (!paper) throw new AppError(404, "PAPER_NOT_FOUND", "没有找到这张试卷。");
  const sessions = await prisma.examSession.count({ where: { paperId: paper.id } });
  if (sessions > 0) throw new AppError(409, "PAPER_IN_USE", "这张试卷已有考试记录，不能删除。");
  await prisma.examPaper.delete({ where: { id: paper.id } });
  res.status(204).end();
});

examsRouter.post("/papers/:paperId/sessions", async (req, res) => {
  const userId = req.auth!.userId;
  const paper = await prisma.examPaper.findFirst({ where: { id: req.params.paperId as string, userId }, include: { questions: { include: { question: { include: questionInclude } } } } });
  if (!paper) throw new AppError(404, "PAPER_NOT_FOUND", "没有找到这张试卷。");
  if (paper.questions.length === 0) throw new AppError(400, "EMPTY_PAPER", "试卷还没有题目。");
  const now = new Date();
  const session = await prisma.examSession.create({
    data: {
      userId, paperId: paper.id, title: paper.title, durationMinutes: paper.durationMinutes, maxScore: paper.totalScore,
      startedAt: now, deadlineAt: new Date(now.getTime() + paper.durationMinutes * 60 * 1000), lastSavedAt: now,
      questions: { create: paper.questions.map((item) => ({ questionId: item.questionId, position: item.position, score: item.score, snapshot: snapshotFrom(item.question) as unknown as Prisma.InputJsonValue })) },
    },
    include: { questions: { select: { id: true } } },
  });
  await prisma.examAnswer.createMany({ data: session.questions.map((question) => ({ sessionId: session.id, itemId: question.id })) });
  res.status(201).json({ sessionId: session.id });
});

examsRouter.get("/sessions", async (req, res) => {
  const sessions = await prisma.examSession.findMany({ where: { userId: req.auth!.userId }, orderBy: { startedAt: "desc" }, take: 30 });
  res.json({ sessions: sessions.map((session) => ({ id: session.id, paperId: session.paperId, title: session.title, status: session.status.toLowerCase(), maxScore: Number(session.maxScore), finalScore: Number(session.finalScore), objectiveScore: Number(session.objectiveScore), subjectiveScore: Number(session.subjectiveScore), startedAt: session.startedAt.toISOString(), submittedAt: session.submittedAt?.toISOString() ?? null, autoSubmitted: session.autoSubmitted })) });
});

examsRouter.get("/sessions/:sessionId", async (req, res) => {
  let session = await loadSession(req.auth!.userId, req.params.sessionId as string);
  if (session.status === ExamSessionStatus.IN_PROGRESS && session.deadlineAt.getTime() <= Date.now()) session = await finalizeExam(req.auth!.userId, session.id, true);
  res.json({ session: serializeSession(session) });
});

examsRouter.patch("/sessions/:sessionId/answers/:itemId", async (req, res) => {
  const input = parseOrThrow(answerSchema, req.body);
  let session = await loadSession(req.auth!.userId, req.params.sessionId as string);
  if (session.status !== ExamSessionStatus.IN_PROGRESS) throw new AppError(409, "EXAM_SUBMITTED", "这场考试已经交卷，不能再修改答案。");
  if (session.deadlineAt.getTime() <= Date.now()) {
    await finalizeExam(req.auth!.userId, session.id, true);
    throw new AppError(409, "EXAM_ENDED", "考试时间已到，系统已自动交卷。");
  }
  const item = session.questions.find((entry) => entry.id === req.params.itemId);
  if (!item) throw new AppError(404, "EXAM_ITEM_NOT_FOUND", "没有找到这道题。");
  const snapshot = item.snapshot as unknown as Snapshot;
  const data: Prisma.ExamAnswerUpdateInput = {};
  if (input.selectedAnswer !== undefined) {
    if (input.selectedAnswer === null || (Array.isArray(input.selectedAnswer) && input.selectedAnswer.length === 0)) data.selectedAnswer = Prisma.DbNull;
    else {
      const normalized = normalizeSubmittedAnswer(snapshot.type, input.selectedAnswer);
      if (snapshot.type !== "FILL_BLANK" && snapshot.type !== "SHORT_ANSWER" && Array.isArray(normalized) && normalized.some((key) => !snapshot.options.some((option) => option.key === key))) throw new AppError(400, "INVALID_ANSWER", "所选选项不存在。");
      data.selectedAnswer = normalized as Prisma.InputJsonValue;
    }
    data.savedAt = new Date();
  }
  if (input.markedForReview !== undefined) data.markedForReview = input.markedForReview;
  const now = new Date();
  await prisma.$transaction([
    prisma.examAnswer.update({ where: { id: item.answer!.id }, data }),
    prisma.examSession.update({ where: { id: session.id }, data: { lastSavedAt: now } }),
  ]);
  res.json({ savedAt: now.toISOString(), itemId: item.id });
});

examsRouter.post("/sessions/:sessionId/submit", async (req, res) => {
  const session = await loadSession(req.auth!.userId, req.params.sessionId as string);
  if (session.status === ExamSessionStatus.IN_PROGRESS) {
    await finalizeExam(req.auth!.userId, session.id, session.deadlineAt.getTime() <= Date.now());
  }
  res.json({ submitted: true, sessionId: session.id });
});

examsRouter.get("/sessions/:sessionId/report", async (req, res) => {
  let session = await loadSession(req.auth!.userId, req.params.sessionId as string);
  if (session.status === ExamSessionStatus.IN_PROGRESS && session.deadlineAt.getTime() <= Date.now()) session = await finalizeExam(req.auth!.userId, session.id, true);
  if (session.status === ExamSessionStatus.IN_PROGRESS) throw new AppError(409, "EXAM_IN_PROGRESS", "考试尚未提交，请先完成并交卷。");
  res.json({ report: reportOf(session) });
});

examsRouter.patch("/sessions/:sessionId/questions/:itemId/grade", async (req, res) => {
  const input = parseOrThrow(gradeSchema, req.body);
  const userId = req.auth!.userId;
  const session = await loadSession(userId, req.params.sessionId as string);
  if (session.status === ExamSessionStatus.IN_PROGRESS) throw new AppError(409, "EXAM_IN_PROGRESS", "请先交卷，再评分。");
  const item = session.questions.find((entry) => entry.id === req.params.itemId);
  if (!item) throw new AppError(404, "EXAM_ITEM_NOT_FOUND", "没有找到这道题。");
  const snapshot = item.snapshot as unknown as Snapshot;
  if (snapshot.type !== "SHORT_ANSWER") throw new AppError(400, "NOT_SUBJECTIVE", "只有简答题需要人工评分。");
  if (item.score.lessThan(input.awardedScore)) throw new AppError(400, "SCORE_TOO_HIGH", "评分不能超过这道题的分值。");
  const answer = await prisma.examAnswer.update({ where: { id: item.answer!.id }, data: { awardedScore: input.awardedScore, isCorrect: input.awardedScore === Number(item.score), gradedAt: new Date(), gradingComment: input.comment ?? "" } });
  if (input.awardedScore < Number(item.score)) await markWrong(prisma, userId, snapshot.id);
  const fresh = await loadSession(userId, session.id);
  const subjective = fresh.questions.filter((entry) => (entry.snapshot as unknown as Snapshot).type === "SHORT_ANSWER").reduce((sum, entry) => sum + Number(entry.answer?.awardedScore ?? 0), 0);
  const pending = fresh.questions.some((entry) => (entry.snapshot as unknown as Snapshot).type === "SHORT_ANSWER" && entry.answer?.gradedAt === null && entry.answer?.selectedAnswer !== null);
  await prisma.examSession.update({ where: { id: session.id }, data: { subjectiveScore: subjective, finalScore: Number(fresh.objectiveScore) + subjective, status: pending ? ExamSessionStatus.PARTIALLY_GRADED : ExamSessionStatus.GRADED } });
  res.json({ graded: true, answerId: answer.id });
});
