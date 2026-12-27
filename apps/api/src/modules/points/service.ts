import type { Prisma } from "@prisma/client";
import { randomInt } from "node:crypto";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";
import { questionInclude, serializeQuestion } from "../learning/questions-core";
import { GROUP_SIZE, rewardUnits } from "./scoring";
import { lockAccount, recordChange } from "./ledger";

export async function startGroup(userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockAccount(tx, userId);
    const active = await tx.answerGroup.findUnique({ where: { activeUserId: userId } });
    if (active) return active.sessionId;
    const candidates = await tx.question.findMany({
      where: { userId, status: "ACTIVE", type: { not: "SHORT_ANSWER" } },
      select: { id: true },
    });
    if (candidates.length < GROUP_SIZE) {
      throw new AppError(400, "NOT_ENOUGH_QUESTIONS", "积分练习需要至少 15 道有效客观题，请先补充题库。");
    }
    const recent = await tx.practiceRecord.findMany({
      where: { userId }, select: { questionId: true }, orderBy: { createdAt: "desc" }, take: 60,
    });
    const used = new Set(recent.map(row => row.questionId));
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [candidates[i], candidates[j]] = [candidates[j]!, candidates[i]!];
    }
    candidates.sort((a, b) => Number(used.has(a.id)) - Number(used.has(b.id)));
    const ids = candidates.slice(0, GROUP_SIZE).map(q => q.id);
    const questions = await tx.question.findMany({
      where: { userId, id: { in: ids }, status: "ACTIVE", type: { not: "SHORT_ANSWER" } },
      include: questionInclude,
    });
    if (questions.length !== GROUP_SIZE) throw new AppError(409, "BANK_CHANGED", "题库已变更，请重新开始。");
    const snapshots = Object.fromEntries(questions.map(q => [q.id, serializeQuestion(q)]));
    const session = await tx.practiceSession.create({
      data: {
        userId, mode: "RANDOM", totalQuestions: GROUP_SIZE,
        items: { create: ids.map((questionId, index) => ({ questionId, position: index + 1 })) },
        answerGroup: { create: { userId, activeUserId: userId, snapshots: snapshots as Prisma.InputJsonValue } },
      },
    });
    return session.id;
  });
}

export async function settleGroup(tx: Prisma.TransactionClient, userId: string, sessionId: string, groupId: string) {
  const where = { userId, sessionId, gradingMethod: "objective" };
  const answered = await tx.practiceRecord.count({ where });
  const correct = await tx.practiceRecord.count({ where: { ...where, isCorrect: true } });
  const reward = rewardUnits(answered, correct);
  if (reward === null) throw new AppError(409, "GROUP_INCOMPLETE", "答题组尚未完成。");
  await tx.answerGroup.update({
    where: { id: groupId, userId, settledAt: null },
    data: { activeUserId: null, correctCount: correct, reward, settledAt: new Date() },
  });
  await recordChange(tx, {
    userId, groupId, delta: reward, kind: "practice", requestId: "group:" + groupId,
    reason: "积分练习 · 答对 " + correct + "/15",
  });
}
