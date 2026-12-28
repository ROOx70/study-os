import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db";
import { requireAuth } from "../../middleware/auth";
import { AppError } from "../../lib/errors";
import { parseOrThrow } from "../../lib/validation";

export const announcementRouter = Router();
export const announcementAdminRouter = Router();
announcementRouter.use(requireAuth);

const idSchema = z.string().uuid();
const revision = z.number().int().positive();
const content = z.object({
  title: z.string().trim().min(1).max(100),
  body: z.string().trim().min(1).max(5000),
}).strict();
const missing = () => new AppError(404, "ANNOUNCEMENT_MISSING", "这条公告已删除。");
const changed = () => new AppError(409, "ANNOUNCEMENT_CHANGED", "公告已更新，请刷新后再操作。");

announcementRouter.get("/", async (req, res) => {
  const userId = req.auth!.userId;
  const page = parseOrThrow(z.coerce.number().int().min(1).max(100000).default(1), req.query.page);
  const [rows, unread] = await Promise.all([
    prisma.announcement.findMany({
      orderBy: [{ pinnedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * 15, take: 16,
      include: { reads: { where: { userId }, select: { revision: true } } },
    }),
    prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*) AS count FROM announcements a
      LEFT JOIN announcement_reads r ON r.announcement_id = a.id AND r.user_id = ${userId}
      WHERE r.revision IS NULL OR r.revision < a.revision`,
  ]);
  res.json({
    items: rows.slice(0, 15).map(({ reads, ...row }) => ({ ...row, read: reads[0]?.revision === row.revision })),
    unread: Number(unread[0]?.count ?? 0), more: rows.length > 15,
  });
});

announcementRouter.post("/:id/read", async (req, res) => {
  const announcementId = parseOrThrow(idSchema, req.params.id);
  const userId = req.auth!.userId;
  const seen = parseOrThrow(revision, req.body.revision);
  await prisma.$transaction(async tx => {
    const row = await tx.announcement.findUnique({ where: { id: announcementId }, select: { revision: true } });
    if (!row) throw missing();
    if (row.revision !== seen) throw changed();
    await tx.announcementRead.upsert({
      where: { userId_announcementId: { userId, announcementId } },
      create: { userId, announcementId, revision: seen },
      update: { revision: seen },
    });
  });
  res.json({ ok: true });
});

// Mounted behind the administrator's session and role checks.
announcementAdminRouter.post("/", async (req, res) => {
  const input = parseOrThrow(content.extend({ pinned: z.boolean() }), req.body);
  const actorId = req.auth!.userId;
  const item = await prisma.$transaction(async tx => {
    const row = await tx.announcement.create({
      data: { title: input.title, body: input.body, pinnedAt: input.pinned ? new Date() : null },
    });
    await tx.adminAction.create({ data: {
      actorId, targetId: actorId, action: "announce", detail: row.title + (input.pinned ? " · 已置顶" : ""),
    } });
    return row;
  });
  res.status(201).json(item);
});

const mutation = z.discriminatedUnion("action", [
  content.extend({ action: z.literal("edit"), revision }),
  z.object({ action: z.literal("pin"), pinned: z.boolean(), revision }).strict(),
  z.object({ action: z.literal("delete"), revision }).strict(),
]);

announcementAdminRouter.post("/:id/actions", async (req, res) => {
  const id = parseOrThrow(idSchema, req.params.id);
  const input = parseOrThrow(mutation, req.body);
  const actorId = req.auth!.userId;
  await prisma.$transaction(async tx => {
    const row = await tx.announcement.findUnique({ where: { id } });
    if (!row) throw missing();
    if (row.revision !== input.revision) throw changed();
    const where = { id, revision: input.revision };
    let detail = row.title;
    let action: string;
    if (input.action === "delete") {
      if (!(await tx.announcement.deleteMany({ where })).count) throw changed();
      action = "announcement_delete";
    } else if (input.action === "edit") {
      if (row.title === input.title && row.body === input.body) return;
      const result = await tx.announcement.updateMany({
        where, data: { title: input.title, body: input.body, revision: { increment: 1 } },
      });
      if (!result.count) throw changed();
      action = "announcement_edit";
      detail = input.title;
    } else {
      if (Boolean(row.pinnedAt) === input.pinned) return;
      const result = await tx.announcement.updateMany({
        where, data: { pinnedAt: input.pinned ? new Date() : null },
      });
      if (!result.count) throw changed();
      action = input.pinned ? "announcement_pin" : "announcement_unpin";
    }
    await tx.adminAction.create({ data: { actorId, targetId: actorId, action, detail } });
  });
  res.json({ ok: true });
});
