import { QuestionStatus, WrongMasteryStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";

function dayKey(date: Date, timeZone: string) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  }
}
const pct = (correct: number, total: number) => (total > 0 ? Math.round((correct / total) * 1000) / 10 : null);

export async function computeOverview(userId: string, days: number) {
  const [profile, preferences, records, practiceRecords, exams, wrongEntries, subjects, questionCounts] = await Promise.all([
    prisma.userProfile.findUnique({ where: { userId } }),
    prisma.userPreferences.findUnique({ where: { userId } }),
    prisma.studyRecord.findMany({ where: { userId, endedAt: { not: null } }, select: { id: true, subjectId: true, durationSeconds: true, endedAt: true, lastResumedAt: true, accumulatedSeconds: true, startedAt: true } }),
    prisma.practiceRecord.findMany({ where: { userId }, select: { questionId: true, isCorrect: true, createdAt: true, question: { select: { type: true, subjectId: true } } } }),
    prisma.examSession.findMany({ where: { userId, submittedAt: { not: null } }, select: { id: true, submittedAt: true, finalScore: true, maxScore: true, status: true, startedAt: true } }),
    prisma.wrongQuestion.findMany({ where: { userId }, select: { masteryStatus: true, nextReviewAt: true, question: { select: { subjectId: true } } } }),
    prisma.subject.findMany({ where: { userId }, select: { id: true, name: true, color: true } }),
    prisma.question.groupBy({ by: ["subjectId"], where: { userId, status: QuestionStatus.ACTIVE }, _count: { _all: true } }),
  ]);
  const timeZone = profile?.timezone || "Asia/Shanghai";
  const now = new Date();
  const daysList = Array.from({ length: days }, (_, index) => dayKey(new Date(now.getTime() - (days - 1 - index) * 86400000), timeZone));
  const dailyMap = new Map(daysList.map((date) => [date, { date, studySeconds: 0, practiceCount: 0, examCount: 0 }]));
  const includeDay = (date: Date | null) => date ? dailyMap.get(dayKey(date, timeZone)) : undefined;
  let totalStudySeconds = 0; let todayStudySeconds = 0;
  const todayKey = dayKey(now, timeZone);
  for (const record of records) {
    const seconds = record.endedAt ? (record.durationSeconds || record.accumulatedSeconds) : record.accumulatedSeconds;
    totalStudySeconds += seconds;
    const day = includeDay(record.endedAt);
    if (record.endedAt && dayKey(record.endedAt, timeZone) === todayKey) todayStudySeconds += seconds;
    if (day) day.studySeconds += seconds;
  }
  for (const record of practiceRecords) { const day = includeDay(record.createdAt); if (day) day.practiceCount += 1; }
  for (const exam of exams) { const day = includeDay(exam.submittedAt); if (day) day.examCount += 1; }
  const practiceTotal = practiceRecords.length;
  const correctTotal = practiceRecords.filter((record) => record.isCorrect).length;
  const todayPractice = practiceRecords.filter((record) => dayKey(record.createdAt, timeZone) === todayKey);
  const gradedExams = exams.filter((exam) => exam.status === "GRADED");
  const examPercent = gradedExams.length > 0 ? gradedExams.reduce((sum, exam) => sum + (Number(exam.maxScore) > 0 ? (Number(exam.finalScore) / Number(exam.maxScore)) * 100 : 0), 0) / gradedExams.length : null;
  const weekStart = new Date(now.getTime() - 6 * 86400000);
  const weekStudySeconds = records.filter((record) => record.endedAt && record.endedAt >= weekStart).reduce((sum, record) => sum + (record.durationSeconds || record.accumulatedSeconds), 0);
  const todayPracticeCount = todayPractice.length;
  const todayCorrect = todayPractice.filter((record) => record.isCorrect).length;

  const activeDates = new Set<string>();
  for (const record of records) if (record.endedAt) activeDates.add(dayKey(record.endedAt, timeZone));
  for (const record of practiceRecords) activeDates.add(dayKey(record.createdAt, timeZone));
  for (const exam of exams) if (exam.submittedAt) activeDates.add(dayKey(exam.submittedAt, timeZone));
  let streakDays = 0;
  for (let index = 0; index < 366; index += 1) {
    const key = dayKey(new Date(now.getTime() - index * 86400000), timeZone);
    if (!activeDates.has(key)) break;
    streakDays += 1;
  }
  const questionCountMap = new Map(questionCounts.map((row) => [row.subjectId, row._count._all]));
  const subjectRows = subjects.map((subject) => {
    const practices = practiceRecords.filter((record) => record.question.subjectId === subject.id);
    const correct = practices.filter((record) => record.isCorrect).length;
    return {
      id: subject.id, name: subject.name, color: subject.color,
      questionCount: questionCountMap.get(subject.id) ?? 0,
      studySeconds: records.filter((record) => record.subjectId === subject.id).reduce((sum, record) => sum + (record.durationSeconds || record.accumulatedSeconds), 0),
      practiceCount: practices.length, correctCount: correct, accuracy: pct(correct, practices.length),
      wrongCount: wrongEntries.filter((entry) => entry.question.subjectId === subject.id).length,
    };
  });
  const typeMap = new Map<string, { type: string; total: number; correct: number }>();
  for (const record of practiceRecords) {
    const type = record.question.type.toLowerCase();
    const row = typeMap.get(type) ?? { type, total: 0, correct: 0 };
    row.total += 1; if (record.isCorrect) row.correct += 1;
    typeMap.set(type, row);
  }
  return {
    generatedAt: now.toISOString(), timezone: timeZone, days,
    summary: {
      totalStudySeconds, todayStudySeconds, weekStudySeconds,
      practiceTotal, practiceCorrect: correctTotal, accuracy: pct(correctTotal, practiceTotal),
      todayPracticeCount, todayAccuracy: pct(todayCorrect, todayPracticeCount),
      examSubmitted: exams.length, gradedExamCount: gradedExams.length, averageExamPercent: examPercent === null ? null : Math.round(examPercent * 10) / 10,
      wrongCount: wrongEntries.length, dueWrongCount: wrongEntries.filter((entry) => entry.masteryStatus === WrongMasteryStatus.LEARNING && entry.nextReviewAt.getTime() <= now.getTime()).length,
      masteredWrongCount: wrongEntries.filter((entry) => entry.masteryStatus === WrongMasteryStatus.MASTERED).length,
      streakDays, dailyGoalMinutes: preferences?.dailyGoalMinutes ?? 0,
    },
    daily: [...dailyMap.values()],
    subjects: subjectRows,
    questionTypes: [...typeMap.values()].map((row) => ({ ...row, accuracy: pct(row.correct, row.total) })),
  };
}

export const statsRouter = Router();
statsRouter.use(requireAuth);
statsRouter.get("/overview", async (req, res) => {
  const parsed = z.object({ days: z.coerce.number().int().min(7).max(90).optional().default(14) }).safeParse(req.query);
  if (!parsed.success) throw new AppError(400, "VALIDATION_ERROR", "统计天数需要在 7–90 天之间。");
  res.json(await computeOverview(req.auth!.userId, parsed.data.days));
});

statsRouter.get("/review-suggestions", async (req, res) => {
  const userId = req.auth!.userId;
  const now = new Date();
  const [profile, preferences, records, wrongEntries, points] = await Promise.all([
    prisma.userProfile.findUnique({ where: { userId } }),
    prisma.userPreferences.findUnique({ where: { userId } }),
    prisma.studyRecord.findMany({ where: { userId, endedAt: { not: null } }, select: { durationSeconds: true, endedAt: true } }),
    prisma.wrongQuestion.findMany({
      where: { userId, masteryStatus: { not: WrongMasteryStatus.MASTERED } },
      include: { question: { select: { id: true, stem: true, subject: { select: { id: true, name: true } } } } },
      orderBy: [{ nextReviewAt: "asc" }, { wrongCount: "desc" }], take: 8,
    }),
    prisma.knowledgePoint.findMany({
      where: { userId, mastery: { in: ["learning", "not_started"] } },
      include: { subject: { select: { id: true, name: true } }, questions: { select: { question: { select: { practiceRecords: { where: { userId }, select: { isCorrect: true } } } } } } },
      orderBy: { updatedAt: "desc" }, take: 12,
    }),
  ]);
  const timeZone = profile?.timezone || "Asia/Shanghai";
  const todayKey = dayKey(now, timeZone);
  const todayMinutes = Math.round(records.filter((record) => record.endedAt && dayKey(record.endedAt, timeZone) === todayKey).reduce((sum, record) => sum + (record.durationSeconds || 0), 0) / 60);
  const goal = preferences?.dailyGoalMinutes ?? 0;
  const suggestions: Array<{ id: string; kind: string; title: string; reason: string; actionPath: string; priority: number; subjectName?: string }> = [];
  if (goal > 0 && todayMinutes < goal) {
    suggestions.push({ id: "daily-goal", kind: "goal", title: `今天还差 ${goal - todayMinutes} 分钟`, reason: "打开学习计时，围绕最需要巩固的内容专注一会儿。", actionPath: "/app/plan", priority: 20 });
  }
  for (const entry of wrongEntries) {
    const due = entry.nextReviewAt.getTime() <= now.getTime();
    suggestions.push({
      id: `wrong-${entry.questionId}`, kind: "wrong", title: `复习错题：${entry.question.stem.slice(0, 36)}${entry.question.stem.length > 36 ? "…" : ""}`,
      reason: `${due ? "已到复习时间" : "可提前复习"} · 已答错 ${entry.wrongCount} 次 · ${entry.question.subject.name}`,
      actionPath: "/app/wrong-book", priority: due ? 100 + entry.wrongCount : 50 + entry.wrongCount, subjectName: entry.question.subject.name,
    });
  }
  for (const point of points) {
    const attempts = point.questions.flatMap((link) => link.question.practiceRecords);
    const correct = attempts.filter((record) => record.isCorrect).length;
    if ((point.mastery === "not_started" && attempts.length === 0) || (attempts.length > 0 && pct(correct, attempts.length)! < 70) || point.mastery === "learning") {
      const accuracy = pct(correct, attempts.length);
      suggestions.push({
        id: `point-${point.id}`, kind: "knowledge_point", title: `知识点：${point.name}`,
        reason: attempts.length > 0 ? `正确率 ${accuracy ?? 0}% · 关联 ${point.questions.length} 道题 · ${point.subject.name}` : `尚未练习 · 关联 ${point.questions.length} 道题 · ${point.subject.name}`,
        actionPath: `/app/subjects/${point.subject.id}`, priority: accuracy !== null && accuracy < 60 ? 85 : point.mastery === "learning" ? 70 : 35, subjectName: point.subject.name,
      });
    }
  }
  suggestions.sort((a, b) => b.priority - a.priority);
  res.json({ generatedAt: now.toISOString(), suggestions: suggestions.slice(0, 8) });
});
