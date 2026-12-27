import type { Prisma } from "@prisma/client";
import { AppError } from "../../lib/errors";

export async function lockAccount(tx: Prisma.TransactionClient, userId: string) {
  const rows = await tx.$queryRaw<{id: string}[]>`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
  if (!rows.length) throw new AppError(404, "ACCOUNT_NOT_FOUND", "账户不存在。");
}

type Change = {
  userId: string;
  delta: number;
  reason: string;
  requestId: string;
  kind: "practice" | "purchase" | "adjustment";
  groupId?: string;
  actorId?: string;
};

// Callers hold the user's row lock until the transaction commits.
export async function recordChange(tx: Prisma.TransactionClient, change: Change) {
  const { userId, delta, kind, requestId } = change;
  const existing = await tx.pointsTransaction.findUnique({ where: { userId_requestId: { userId, requestId } } });
  if (existing) {
    if (existing.kind !== kind || existing.delta !== delta || existing.reason !== change.reason ||
        existing.actorId !== (change.actorId ?? null)) {
      throw new AppError(409, "DUPLICATE_REQUEST", "操作编号已使用。");
    }
    return existing;
  }
  const account = await tx.userPoints.upsert({ where: { userId }, create: { userId }, update: {} });
  const after = account.balance + delta;
  if (after < 0) throw new AppError(409, "INSUFFICIENT_POINTS", "积分不足，先去完成一组练习吧。");
  await tx.userPoints.update({
    where: { userId },
    data: {
      balance: after,
      earned: { increment: kind === "practice" ? delta : 0 },
      spent: { increment: kind === "purchase" ? -delta : 0 },
    },
  });
  return tx.pointsTransaction.create({ data: { ...change, before: account.balance, after } });
}
