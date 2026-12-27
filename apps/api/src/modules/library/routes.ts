import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../db";
import { requireAuth } from "../../middleware/auth";
import { AppError } from "../../lib/errors";
import { parseOrThrow } from "../../lib/validation";
import { lockAccount } from "../points/ledger";
import { parseDocument } from "./document";

export const libraryRouter = Router();
libraryRouter.use(requireAuth);
const defaults = ["数学", "英语", "语文", "专业课", "计算机", "学习计划", "随手记录", "其他"];
const id = z.string().uuid();
const bookInput = z.object({
  title: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240),
  categoryId: id,
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  style: z.enum(["plain", "paper", "classic", "manual", "illustrated"]),
}).strict();
const noteInput = z.object({
  title: z.string().max(120), body: z.array(z.unknown()), notebookId: id,
}).strict();
const saveInput = noteInput.extend({ version: z.number().int().positive(), saveId: id });
const filters = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  q: z.string().trim().max(100).optional(),
  categoryId: id.optional(), notebookId: id.optional(),
  trash: z.enum(["1", "0"]).optional(),
});
const summary = {
  id: true, title: true, notebookId: true, updatedAt: true, version: true,
  notebook: { select: { title: true, category: { select: { name: true } } } },
};
const missing = () => new AppError(404, "LIBRARY_NOT_FOUND", "找不到这本笔记本或笔记。");
const conflict = () => new AppError(409, "NOTE_CONFLICT", "这篇笔记已在其他窗口修改，请保留草稿并核对最新版本。");

async function checkBook(tx: Prisma.TransactionClient, userId: string, notebookId: string) {
  if (!await tx.notebook.findFirst({ where: { id: notebookId, userId, deletedAt: null }, select: { id: true } })) throw missing();
}

libraryRouter.get("/categories", async (req, res) => {
  const userId = req.auth!.userId;
  const where = { userId };
  if (!await prisma.noteCategory.count({ where: { userId, preset: true } })) {
    await prisma.noteCategory.createMany({ data: defaults.map(name => ({ userId, name, preset: true })), skipDuplicates: true });
  }
  res.json(await prisma.noteCategory.findMany({ where, orderBy: [{ preset: "desc" }, { name: "asc" }] }));
});

libraryRouter.post("/categories", async (req, res) => {
  const userId = req.auth!.userId;
  const name = parseOrThrow(z.string().trim().min(1).max(40), req.body.name);
  res.json(await prisma.noteCategory.upsert({
    where: { userId_name: { userId, name } }, create: { userId, name }, update: {},
  }));
});

libraryRouter.get("/notebooks", async (req, res) => {
  const userId = req.auth!.userId;
  const { page, trash, categoryId } = parseOrThrow(filters, req.query);
  const items = await prisma.notebook.findMany({
    where: { userId, categoryId, deletedAt: trash === "1" ? { not: null } : null },
    include: { category: true, _count: { select: { notes: { where: { deletedAt: null } } } } },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }], skip: (page - 1) * 24, take: 25,
  });
  res.json({ items: items.slice(0, 24), more: items.length > 24 });
});

libraryRouter.get("/notebooks/:id", async (req, res) => {
  const book = await prisma.notebook.findFirst({
    where: { id: req.params.id, userId: req.auth!.userId, deletedAt: null }, include: { category: true },
  });
  if (!book) throw missing();
  res.json(book);
});

libraryRouter.post("/notebooks", async (req, res) => {
  const userId = req.auth!.userId;
  const input = parseOrThrow(bookInput, req.body);
  if (!await prisma.noteCategory.findFirst({ where: { id: input.categoryId, userId } })) throw missing();
  res.status(201).json(await prisma.notebook.create({ data: { ...input, userId } }));
});

libraryRouter.patch("/notebooks/:id", async (req, res) => {
  const userId = req.auth!.userId;
  const input = parseOrThrow(bookInput, req.body);
  if (!await prisma.noteCategory.findFirst({ where: { id: input.categoryId, userId } })) throw missing();
  const result = await prisma.notebook.updateMany({ where: { userId, id: req.params.id, deletedAt: null }, data: input });
  if (!result.count) throw missing();
  res.json({ ok: true });
});

libraryRouter.get("/notes", async (req, res) => {
  const userId = req.auth!.userId;
  const { page, trash, q, notebookId, categoryId } = parseOrThrow(filters, req.query);
  const items = await prisma.note.findMany({
    where: {
      userId, notebookId, deletedAt: trash === "1" ? { not: null } : null,
      notebook: { userId, categoryId, deletedAt: null },
      ...(q ? { OR: [{ title: { contains: q } }, { plainText: { contains: q } }] } : {}),
    },
    select: summary, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], skip: (page - 1) * 20, take: 21,
  });
  res.json({ items: items.slice(0, 20), more: items.length > 20 });
});

libraryRouter.get("/notes/:id", async (req, res) => {
  const note = await prisma.note.findFirst({
    where: { id: req.params.id, userId: req.auth!.userId, deletedAt: null, notebook: { deletedAt: null } },
    select: { ...summary, body: true, lastSaveId: true },
  });
  if (!note) throw missing();
  res.json(note);
});

libraryRouter.post("/notes", async (req, res) => {
  const userId = req.auth!.userId;
  const input = parseOrThrow(noteInput, req.body);
  const doc = parseDocument(input.body);
  const note = await prisma.$transaction(async tx => {
    await lockAccount(tx, userId);
    await checkBook(tx, userId, input.notebookId);
    const created = await tx.note.create({
      data: { ...input, ...doc, userId }, select: { ...summary, body: true, lastSaveId: true },
    });
    await tx.notebook.update({ where: { id: input.notebookId }, data: { updatedAt: new Date() } });
    return created;
  });
  res.status(201).json(note);
});

libraryRouter.patch("/notes/:id", async (req, res) => {
  const userId = req.auth!.userId;
  const noteId = req.params.id as string;
  const { version, saveId, ...input } = parseOrThrow(saveInput, req.body);
  const doc = parseDocument(input.body);
  const result = await prisma.$transaction(async tx => {
    await lockAccount(tx, userId);
    const current = await tx.note.findFirst({
      where: { id: noteId, userId, deletedAt: null, notebook: { deletedAt: null } },
      select: { version: true, lastSaveId: true, notebookId: true },
    });
    if (!current) throw missing();
    if (current.lastSaveId === saveId) return { version: current.version };
    if (current.version !== version) throw conflict();
    await checkBook(tx, userId, input.notebookId);
    const updated = await tx.note.update({
      where: { id: noteId, userId, version },
      data: { ...input, ...doc, version: { increment: 1 }, lastSaveId: saveId }, select: { version: true },
    });
    await tx.notebook.updateMany({
      where: { userId, id: { in: [current.notebookId, input.notebookId] } }, data: { updatedAt: new Date() },
    });
    return updated;
  });
  res.json(result);
});

for (const resource of ["notes", "notebooks"] as const) {
  for (const restore of [false, true]) {
    const route = "/" + resource + "/:id" + (restore ? "/restore" : "");
    libraryRouter[restore ? "post" : "delete"](route, async (req, res) => {
      const userId = req.auth!.userId;
      const where = { userId, id: String(req.params.id), deletedAt: restore ? { not: null } : null };
      const deletedAt = restore ? null : new Date();
      await prisma.$transaction(async tx => {
        await lockAccount(tx, userId);
        if (resource === "notebooks") {
          const changed = await tx.notebook.updateMany({ where, data: { deletedAt } });
          if (!changed.count) throw missing();
          return;
        }
        const note = await tx.note.findFirst({ where, select: { notebookId: true } });
        if (!note) throw missing();
        await checkBook(tx, userId, note.notebookId);
        await tx.note.updateMany({ where, data: { deletedAt, version: { increment: 1 } } });
        await tx.notebook.update({ where: { id: note.notebookId }, data: { updatedAt: new Date() } });
      });
      res.json({ ok: true });
    });
  }
}
