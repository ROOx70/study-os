import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db";
import { requireAuth } from "../../middleware/auth";
import { parseOrThrow } from "../../lib/validation";
import { startGroup } from "./service";

export const pointsRouter = Router();
pointsRouter.use(requireAuth);

pointsRouter.get("/", async (req, res) => {
  const userId = req.auth!.userId;
  const [wallet, group] = await Promise.all([
    prisma.userPoints.findUnique({ where: { userId }, select: { balance: true, spent: true, earned: true } }),
    prisma.answerGroup.findUnique({
      where: { activeUserId: userId },
      select: { sessionId: true, session: { select: { correctCount: true, wrongCount: true } } },
    }),
  ]);
  res.json({
    ...(wallet ?? { balance: 0, earned: 0, spent: 0 }),
    active: group ? { id: group.sessionId, answered: group.session.correctCount + group.session.wrongCount } : null,
  });
});

pointsRouter.get("/transactions", async (req, res) => {
  const userId = req.auth!.userId;
  const cursor = parseOrThrow(z.string().uuid().optional(), req.query.cursor);
  const last = cursor ? await prisma.pointsTransaction.findFirst({ where: { id: cursor, userId } }) : null;
  const rows = await prisma.pointsTransaction.findMany({
    where: { userId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...(last ? { cursor: { id: last.id }, skip: 1 } : {}), take: 21,
    select: { id: true, kind: true, delta: true, before: true, after: true, reason: true, createdAt: true },
  });
  res.json({ rows: rows.slice(0, 20), next: rows.length > 20 ? rows[19]!.id : null });
});

pointsRouter.post("/groups", async (req, res) => {
  res.json({ sessionId: await startGroup(req.auth!.userId) });
});
