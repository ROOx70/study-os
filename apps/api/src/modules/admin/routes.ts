import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";
import { parseOrThrow } from "../../lib/validation";
import { requireAuth } from "../../middleware/auth";
import { announcementAdminRouter } from "../announcements/routes";
import { lockAccount, recordChange } from "../points/ledger";

export const adminRouter = Router();
adminRouter.use(requireAuth);
adminRouter.use(async (req, _res, next) => {
  const session = await prisma.userSession.findFirst({
    where: {
      id: req.auth!.sessionId, userId: req.auth!.userId, revokedAt: null, expiresAt: { gt: new Date() },
      adminVerifiedAt: { gt: new Date(Date.now() - 3600000) },
      user: { role: "ADMIN", disabledAt: null },
    },
    select: { id: true },
  });
  if (!session) throw new AppError(403, "ADMIN_REQUIRED", "请重新验证管理员身份。");
  next();
});

adminRouter.use("/announcements", announcementAdminRouter);

adminRouter.get("/overview", async (_req, res) => {
  const now = new Date();
  const [users, disabled, activeSessions, questions, practices, exams, notebooks, notes, points] = await Promise.all([
    prisma.user.count(), prisma.user.count({ where: { disabledAt: { not: null } } }),
    prisma.userSession.count({ where: { revokedAt: null, expiresAt: { gt: now } } }),
    prisma.question.count({ where: { status: "ACTIVE" } }),
    prisma.practiceSession.count({ where: { status: "COMPLETED" } }),
    prisma.examSession.count({ where: { submittedAt: { not: null } } }),
    prisma.notebook.count({ where: { deletedAt: null } }),
    prisma.note.count({ where: { deletedAt: null, notebook: { deletedAt: null } } }),
    prisma.userPoints.aggregate({ _sum: { balance: true } }),
  ]);
  res.json({ users, disabled, activeSessions, questions, practices, exams, notebooks, notes,
    balance: points._sum.balance ?? 0, checkedAt: now.toISOString() });
});

const listSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  q: z.string().trim().max(100).optional(),
  status: z.enum(["all", "active", "disabled"]).default("all"),
});

adminRouter.get("/users", async (req, res) => {
  const { page, q, status } = parseOrThrow(listSchema, req.query);
  const where = {
    ...(q ? { username: { contains: q } } : {}),
    ...(status === "all" ? {} : { disabledAt: status === "active" ? null : { not: null } }),
  };
  const [total, items] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 20, take: 20,
      select: {
        username: true, id: true, role: true, createdAt: true, disabledAt: true, emailVerifiedAt: true,
        points: { select: { balance: true } },
        _count: { select: {
          sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } },
          questions: { where: { status: "ACTIVE" } },
        } },
      },
    }),
  ]);
  res.json({ items, total });
});

adminRouter.get("/actions", async (req, res) => {
  const { page } = parseOrThrow(listSchema, req.query);
  const entries = await prisma.adminAction.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 21, skip: (page - 1) * 20,
  });
  const ids = [...new Set(entries.flatMap(row => [row.actorId, row.targetId]))];
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true } });
  const names = new Map(users.map(user => [user.id, user.username]));
  res.json({ items: entries.slice(0, 20).map(row => ({
    ...row, actor: names.get(row.actorId) ?? "已移除", target: names.get(row.targetId) ?? "已移除",
  })), more: entries.length > 20 });
});

const operation = z.discriminatedUnion("action", [
  z.object({ action: z.literal("disable"), reason: z.string().trim().min(1).max(160) }).strict(),
  z.object({ action: z.literal("enable") }).strict(),
  z.object({ action: z.literal("revoke") }).strict(),
  z.object({ action: z.literal("adjust"), reason: z.string().trim().min(1).max(160),
    delta: z.number().int().min(-1000000).max(1000000).refine(n => n !== 0), requestId: z.string().uuid() }).strict(),
]);

adminRouter.post("/users/:id/actions", async (req, res) => {
  const targetId = parseOrThrow(z.string().uuid(), req.params.id);
  const actorId = req.auth!.userId;
  const input = parseOrThrow(operation, req.body);
  if (targetId === actorId) throw new AppError(403, "PROTECTED_ACCOUNT", "不能对自己的管理员账号执行此操作。");
  await prisma.$transaction(async tx => {
    await lockAccount(tx, targetId);
    const target = await tx.user.findUniqueOrThrow({ where: { id: targetId }, select: { role: true, disabledAt: true } });
    if (target.role !== "USER") throw new AppError(403, "PROTECTED_ACCOUNT", "管理员账号受保护。");
    const now = new Date();
    let detail: string;
    if (input.action === "adjust") {
      const requestId = "admin:" + input.requestId;
      const previous = await tx.pointsTransaction.findUnique({ where: { userId_requestId: { userId: targetId, requestId } } });
      const row = await recordChange(tx, { userId: targetId, actorId, kind: "adjustment", requestId,
        delta: input.delta, reason: input.reason });
      if (previous) return;
      detail = (input.delta > 0 ? "+" : "") + input.delta / 2 + " SP · " + row.before / 2 + " → " + row.after / 2 + " · " + input.reason;
    } else if (input.action === "enable") {
      if (!target.disabledAt) return;
      await tx.user.update({ where: { id: targetId }, data: { disabledAt: null } });
      detail = "恢复账号登录";
    } else {
      if (input.action === "disable") {
        if (target.disabledAt) return;
        await tx.user.update({ where: { id: targetId }, data: { disabledAt: now } });
      }
      const sessions = await tx.userSession.updateMany({
        where: { userId: targetId, revokedAt: null, expiresAt: { gt: now } }, data: { revokedAt: now },
      });
      detail = (input.action === "disable" ? input.reason + " · " : "") + "撤销 " + sessions.count + " 个会话";
    }
    await tx.adminAction.create({ data: { actorId, targetId, action: input.action, detail } });
  });
  res.json({ ok: true });
});
