import { Prisma, StudyTaskPriority, StudyTaskStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";
import { formatDateOnly, parseDateOnly } from "../../lib/time";
import { parseOrThrow } from "../../lib/validation";
import { requireAuth } from "../../middleware/auth";

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式应为 YYYY-MM-DD。");
function toDate(value: string, label: string) {
  const date = parseDateOnly(value);
  if (!date) throw new AppError(400, "VALIDATION_ERROR", `${label}无效。`);
  return date;
}
const planSchema = z.object({
  title: z.string().trim().min(1, "请输入计划名称。").max(100),
  description: z.string().trim().max(500).optional().default(""),
  startDate: dateString,
  endDate: dateString,
});
const planUpdateSchema = z.object({
  title: z.string().trim().min(1, "请输入计划名称。").max(100).optional(),
  description: z.string().trim().max(500).optional(),
  startDate: dateString.optional(),
  endDate: dateString.optional(),
}).refine((value) => Object.keys(value).length > 0, "没有需要更新的内容。");
const period = z.enum(["morning", "afternoon", "evening"]).nullable().optional();
const checklist = z.array(z.object({
  id: z.string().uuid(), title: z.string().trim().min(1).max(120), done: z.boolean(),
}).strict()).max(30).refine(items => new Set(items.map(item => item.id)).size === items.length, "清单项不能重复。");
type Checklist = z.infer<typeof checklist>;

function progressStatus(items: Checklist): StudyTaskStatus {
  if (items.every(item => item.done)) return "COMPLETED";
  return items.some(item => item.done) ? "IN_PROGRESS" : "TODO";
}

const taskSchema = z.object({
  checklist: checklist.optional(),
  period,
  title: z.string().trim().min(1, "请输入任务内容。").max(160),
  description: z.string().trim().max(1000).optional().default(""),
  dueDate: dateString,
  plannedMinutes: z.number().int().min(0).max(1440).optional().default(0),
  priority: z.enum(["low", "medium", "high"]).optional().default("medium"),
  status: z.enum(["todo", "in_progress", "completed"]).optional().default("todo"),
  subjectId: z.string().uuid().nullable().optional(),
  planId: z.string().uuid().nullable().optional(),
});
const taskUpdateSchema = z.object({
  checklist: checklist.optional(),
  expectedUpdatedAt: z.string().datetime().optional(),
  period,
  title: z.string().trim().min(1, "请输入任务内容。").max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  dueDate: dateString.optional(),
  plannedMinutes: z.number().int().min(0).max(1440).optional(),
  priority: z.enum(["low", "medium", "high"]).optional(),
  status: z.enum(["todo", "in_progress", "completed"]).optional(),
  subjectId: z.string().uuid().nullable().optional(),
  planId: z.string().uuid().nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, "没有需要更新的内容。");

function serializePlan(plan: Prisma.StudyPlanGetPayload<{ include: { tasks: true } }>) {
  return {
    id: plan.id, title: plan.title, description: plan.description, status: plan.status.toLowerCase(),
    startDate: formatDateOnly(plan.startDate), endDate: formatDateOnly(plan.endDate),
    taskCount: plan.tasks.length, completedTaskCount: plan.tasks.filter((task) => task.status === "COMPLETED").length,
    createdAt: plan.createdAt.toISOString(),
  };
}

function serializeTask(task: Prisma.StudyTaskGetPayload<{ include: { subject: { select: { id: true; name: true; color: true } }; plan: { select: { id: true; title: true } } } }>) {
  return {
    id: task.id, title: task.title, description: task.description, dueDate: formatDateOnly(task.dueDate),
    checklist: task.checklist ?? [],
    period: task.period, plannedMinutes: task.plannedMinutes, priority: task.priority.toLowerCase(), status: task.status.toLowerCase(),
    completedAt: task.completedAt?.toISOString() ?? null, subject: task.subject, plan: task.plan,
    createdAt: task.createdAt.toISOString(), updatedAt: task.updatedAt.toISOString(),
  };
}
const taskInclude = { subject: { select: { id: true, name: true, color: true } }, plan: { select: { id: true, title: true } } } satisfies Prisma.StudyTaskInclude;

async function assertTaskRefs(userId: string, input: { subjectId?: string | null; planId?: string | null }) {
  if (input.subjectId) {
    const subject = await prisma.subject.findFirst({ where: { id: input.subjectId, userId } });
    if (!subject) throw new AppError(400, "SUBJECT_NOT_FOUND", "所选科目不存在。");
  }
  if (input.planId) {
    const plan = await prisma.studyPlan.findFirst({ where: { id: input.planId, userId } });
    if (!plan) throw new AppError(400, "PLAN_NOT_FOUND", "所选学习计划不存在。");
  }
}

export const plansRouter = Router();
plansRouter.use(requireAuth);
plansRouter.get("/", async (req, res) => {
  const plans = await prisma.studyPlan.findMany({ where: { userId: req.auth!.userId }, include: { tasks: true }, orderBy: [{ status: "asc" }, { startDate: "desc" }] });
  res.json({ plans: plans.map(serializePlan) });
});
plansRouter.post("/", async (req, res) => {
  const input = parseOrThrow(planSchema, req.body);
  const startDate = toDate(input.startDate, "开始日期"); const endDate = toDate(input.endDate, "结束日期");
  if (endDate < startDate) throw new AppError(400, "INVALID_DATE_RANGE", "结束日期不能早于开始日期。");
  const plan = await prisma.studyPlan.create({ data: { userId: req.auth!.userId, title: input.title, description: input.description, startDate, endDate }, include: { tasks: true } });
  res.status(201).json({ plan: serializePlan(plan) });
});
plansRouter.patch("/:planId", async (req, res) => {
  const userId = req.auth!.userId;
  const existing = await prisma.studyPlan.findFirst({ where: { id: req.params.planId as string, userId } });
  if (!existing) throw new AppError(404, "PLAN_NOT_FOUND", "没有找到这个学习计划。");
  const input = parseOrThrow(planUpdateSchema, req.body);
  const startDate = input.startDate ? toDate(input.startDate, "开始日期") : existing.startDate;
  const endDate = input.endDate ? toDate(input.endDate, "结束日期") : existing.endDate;
  if (endDate < startDate) throw new AppError(400, "INVALID_DATE_RANGE", "结束日期不能早于开始日期。");
  const status = req.body?.status === "archived" ? "ARCHIVED" : req.body?.status === "active" ? "ACTIVE" : undefined;
  const data: Prisma.StudyPlanUpdateInput = {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    startDate, endDate, ...(status ? { status } : {}),
  };
  const plan = await prisma.studyPlan.update({ where: { id: existing.id }, data, include: { tasks: true } });
  res.json({ plan: serializePlan(plan) });
});
plansRouter.delete("/:planId", async (req, res) => {
  const plan = await prisma.studyPlan.findFirst({ where: { id: req.params.planId as string, userId: req.auth!.userId } });
  if (!plan) throw new AppError(404, "PLAN_NOT_FOUND", "没有找到这个学习计划。");
  await prisma.studyPlan.delete({ where: { id: plan.id } });
  res.status(204).end();
});

const taskQuery = z.object({ from: dateString.optional(), to: dateString.optional(), status: z.enum(["todo", "in_progress", "completed"]).optional(), subjectId: z.string().uuid().optional(), planId: z.string().uuid().optional() });
export const tasksRouter = Router();
tasksRouter.use(requireAuth);
tasksRouter.get("/", async (req, res) => {
  const query = parseOrThrow(taskQuery, req.query);
  const userId = req.auth!.userId;
  const where: Prisma.StudyTaskWhereInput = {
    userId,
    ...(query.from ? { dueDate: { gte: toDate(query.from, "开始日期") } } : {}),
    ...(query.to ? { dueDate: { ...(query.from ? { gte: toDate(query.from, "开始日期") } : {}), lte: toDate(query.to, "结束日期") } } : {}),
    ...(query.status ? { status: query.status.toUpperCase() as StudyTaskStatus } : {}),
    ...(query.subjectId ? { subjectId: query.subjectId } : {}),
    ...(query.planId ? { planId: query.planId } : {}),
  };
  const tasks = await prisma.studyTask.findMany({ where, include: taskInclude, orderBy: [{ dueDate: "asc" }, { status: "asc" }, { createdAt: "asc" }], take: 500 });
  res.json({ tasks: tasks.map(serializeTask) });
});
async function createTasks(userId: string, inputs: z.infer<typeof taskSchema>[]) {
  for (const input of inputs) await assertTaskRefs(userId, input);
  return prisma.$transaction(async tx => {
    const tasks = [];
    for (const input of inputs) {
      const dueDate = toDate(input.dueDate, "截止日期");
      const status = input.checklist?.length ? progressStatus(input.checklist) : input.status.toUpperCase() as StudyTaskStatus;
      const created = await tx.studyTask.create({
        data: {
          userId, title: input.title, description: input.description, dueDate, period: input.period,
          plannedMinutes: input.plannedMinutes, priority: input.priority.toUpperCase() as StudyTaskPriority,
          status, subjectId: input.subjectId ?? null, planId: input.planId ?? null,
          ...(input.checklist?.length ? { checklist: input.checklist } : {}),
          ...(status === "COMPLETED" ? { completedAt: new Date() } : {}),
        },
        include: taskInclude,
      });
      await tx.studyTaskEvent.create({ data: { userId, taskId: created.id, type: "created", detail: { title: created.title } } });
      tasks.push(serializeTask(created));
    }
    return tasks;
  }, { timeout: 15000 });
}

tasksRouter.post("/", async (req, res) => {
  const input = parseOrThrow(taskSchema, req.body);
  const tasks = await createTasks(req.auth!.userId, [input]);
  res.status(201).json({ task: tasks[0] });
});

tasksRouter.post("/batch", async (req, res) => {
  const inputs = parseOrThrow(z.array(taskSchema).min(1).max(90), req.body);
  const tasks = await createTasks(req.auth!.userId, inputs);
  res.status(201).json({ tasks });
});
tasksRouter.patch("/:taskId", async (req, res) => {
  const userId = req.auth!.userId;
  const existing = await prisma.studyTask.findFirst({ where: { id: req.params.taskId as string, userId } });
  if (!existing) throw new AppError(404, "TASK_NOT_FOUND", "没有找到这个任务。");
  const input = parseOrThrow(taskUpdateSchema, req.body);
  await assertTaskRefs(userId, input);
  if (input.expectedUpdatedAt && existing.updatedAt.toISOString() !== input.expectedUpdatedAt) {
    throw new AppError(409, "TASK_CHANGED", "任务已在其他页面修改，请刷新后再试。");
  }
  let status = input.status ? input.status.toUpperCase() as StudyTaskStatus : undefined;
  const items = input.checklist ?? checklist.parse(existing.checklist ?? []);
  if (items.length && input.checklist) status = progressStatus(items);
  const nextItems = !input.checklist && status && items.length
    ? items.map(item => ({ ...item, done: status === "COMPLETED" || (status === "IN_PROGRESS" && item.done) }))
    : input.checklist;
  const data: Prisma.StudyTaskUncheckedUpdateManyInput = {
    ...(nextItems ? { checklist: nextItems.length ? nextItems : Prisma.DbNull } : {}),
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.dueDate !== undefined ? { dueDate: toDate(input.dueDate, "截止日期") } : {}),
    ...(input.period !== undefined ? { period: input.period } : {}),
    ...(input.plannedMinutes !== undefined ? { plannedMinutes: input.plannedMinutes } : {}),
    ...(input.priority !== undefined ? { priority: input.priority.toUpperCase() as StudyTaskPriority } : {}),
    ...(input.subjectId !== undefined ? { subjectId: input.subjectId } : {}),
    ...(input.planId !== undefined ? { planId: input.planId } : {}),
    ...(status && status !== existing.status ? { status, completedAt: status === "COMPLETED" ? new Date() : null } : {}),
  };
  const task = await prisma.$transaction(async (tx) => {
    const result = await tx.studyTask.updateMany({
      where: { id: existing.id, userId, updatedAt: existing.updatedAt },
      data,
    });
    if (!result.count) throw new AppError(409, "TASK_CHANGED", "任务已更新，请刷新后重试。");
    const updated = await tx.studyTask.findUniqueOrThrow({ where: { id: existing.id }, include: taskInclude });
    if (status && status !== existing.status) await tx.studyTaskEvent.create({ data: { userId, taskId: existing.id, type: "status_changed", detail: { from: existing.status, to: status } } });
    return updated;
  });
  res.json({ task: serializeTask(task) });
});
tasksRouter.delete("/:taskId", async (req, res) => {
  const userId = req.auth!.userId;
  const existing = await prisma.studyTask.findFirst({ where: { id: req.params.taskId as string, userId } });
  if (!existing) throw new AppError(404, "TASK_NOT_FOUND", "没有找到这个任务。");
  await prisma.studyTask.delete({ where: { id: existing.id } });
  res.status(204).end();
});

type RecordRow = Prisma.StudyRecordGetPayload<object>;
function timerView(record: RecordRow, now = new Date()) {
  const running = !record.endedAt && record.lastResumedAt !== null;
  const elapsedSeconds = record.endedAt ? record.durationSeconds : record.accumulatedSeconds + (running && record.lastResumedAt ? Math.max(0, Math.floor((now.getTime() - record.lastResumedAt.getTime()) / 1000)) : 0);
  return {
    id: record.id, status: record.endedAt ? "ended" : running ? "running" : "paused", taskId: record.taskId, subjectId: record.subjectId,
    note: record.note, startedAt: record.startedAt.toISOString(), lastResumedAt: record.lastResumedAt?.toISOString() ?? null,
    endedAt: record.endedAt?.toISOString() ?? null, accumulatedSeconds: record.accumulatedSeconds, durationSeconds: record.durationSeconds,
    elapsedSeconds, serverNow: now.toISOString(),
  };
}
async function activeRecord(userId: string) { return prisma.studyRecord.findFirst({ where: { userId, endedAt: null }, orderBy: { startedAt: "desc" } }); }
async function ownedTask(userId: string, taskId: string) {
  const task = await prisma.studyTask.findFirst({ where: { id: taskId, userId } });
  if (!task) throw new AppError(404, "TASK_NOT_FOUND", "没有找到这个任务。");
  if (task.status === "COMPLETED") throw new AppError(409, "TASK_COMPLETED", "已完成的任务不能再启动计时，请先恢复为待办。");
  return task;
}
function elapsed(record: RecordRow, now: Date) { return record.accumulatedSeconds + (record.lastResumedAt ? Math.max(0, Math.floor((now.getTime() - record.lastResumedAt.getTime()) / 1000)) : 0); }

export const timerRouter = Router();
timerRouter.use(requireAuth);
timerRouter.get("/", async (req, res) => {
  const active = await activeRecord(req.auth!.userId);
  res.json({ active: active ? timerView(active) : null, serverNow: new Date().toISOString() });
});
const timerStartSchema = z.object({ taskId: z.string().uuid().optional(), subjectId: z.string().uuid().optional(), note: z.string().trim().max(300).optional().default("") });
timerRouter.post("/start", async (req, res) => {
  const userId = req.auth!.userId;
  const input = parseOrThrow(timerStartSchema, req.body);
  if (await activeRecord(userId)) throw new AppError(409, "TIMER_ALREADY_ACTIVE", "已有进行中的计时，请先暂停或结束它。");
  let task: Awaited<ReturnType<typeof ownedTask>> | null = null;
  if (input.taskId) task = await ownedTask(userId, input.taskId);
  const subjectId = input.subjectId ?? task?.subjectId ?? null;
  if (subjectId) {
    const subject = await prisma.subject.findFirst({ where: { id: subjectId, userId } });
    if (!subject) throw new AppError(400, "SUBJECT_NOT_FOUND", "所选科目不存在。");
    if (task?.subjectId && input.subjectId && task.subjectId !== input.subjectId) throw new AppError(400, "SUBJECT_MISMATCH", "计时科目与任务所属科目不一致。");
  }
  const now = new Date();
  const record = await prisma.$transaction(async (tx) => {
    const created = await tx.studyRecord.create({ data: { userId, taskId: task?.id ?? null, subjectId, note: input.note ?? task?.title ?? "", startedAt: now, lastResumedAt: now } });
    if (task) {
      if (task.status === "TODO") await tx.studyTask.update({ where: { id: task.id }, data: { status: "IN_PROGRESS" } });
      await tx.studyTaskEvent.create({ data: { userId, taskId: task.id, type: "timer_started", detail: { recordId: created.id } } });
    }
    return created;
  });
  res.status(201).json({ active: timerView(record, now) });
});
timerRouter.post("/pause", async (req, res) => {
  const userId = req.auth!.userId;
  const active = await activeRecord(userId);
  if (!active) throw new AppError(404, "NO_ACTIVE_TIMER", "当前没有进行中的学习计时。");
  if (!active.lastResumedAt) { res.json({ active: timerView(active) }); return; }
  const now = new Date();
  const updated = await prisma.studyRecord.update({ where: { id: active.id }, data: { accumulatedSeconds: elapsed(active, now), lastResumedAt: null } });
  res.json({ active: timerView(updated, now) });
});
timerRouter.post("/resume", async (req, res) => {
  const userId = req.auth!.userId;
  const active = await activeRecord(userId);
  if (!active) throw new AppError(404, "NO_ACTIVE_TIMER", "当前没有暂停中的学习计时。");
  if (active.lastResumedAt) { res.json({ active: timerView(active) }); return; }
  const now = new Date();
  const updated = await prisma.studyRecord.update({ where: { id: active.id }, data: { lastResumedAt: now } });
  res.json({ active: timerView(updated, now) });
});
timerRouter.post("/stop", async (req, res) => {
  const userId = req.auth!.userId;
  const active = await activeRecord(userId);
  if (!active) throw new AppError(404, "NO_ACTIVE_TIMER", "当前没有进行中的学习计时。");
  const now = new Date();
  const total = elapsed(active, now);
  const record = await prisma.$transaction(async (tx) => {
    const ended = await tx.studyRecord.update({ where: { id: active.id }, data: { accumulatedSeconds: total, durationSeconds: total, endedAt: now, lastResumedAt: null } });
    if (active.taskId) await tx.studyTaskEvent.create({ data: { userId, taskId: active.taskId, type: "timer_stopped", detail: { recordId: active.id, durationSeconds: total } } });
    return ended;
  });
  res.json({ record: timerView(record, now) });
});
timerRouter.post("/cancel", async (req, res) => {
  const userId = req.auth!.userId;
  const active = await activeRecord(userId);
  if (!active) throw new AppError(404, "NO_ACTIVE_TIMER", "当前没有进行中的学习计时。");
  await prisma.$transaction(async (tx) => {
    const deleted = await tx.studyRecord.deleteMany({ where: { id: active.id, userId, endedAt: null } });
    if (deleted.count === 0) throw new AppError(409, "TIMER_STATE_CHANGED", "计时状态已经变化，请刷新后重试。");
    if (active.taskId) {
      await tx.studyTaskEvent.create({ data: { userId, taskId: active.taskId, type: "timer_cancelled", detail: { recordId: active.id } } });
    }
  });
  res.status(204).end();
});

export const recordsRouter = Router();
recordsRouter.use(requireAuth);
recordsRouter.get("/", async (req, res) => {
  const query = z.object({ limit: z.coerce.number().int().min(1).max(200).optional().default(30), from: dateString.optional(), to: dateString.optional() }).parse(req.query);
  const where: Prisma.StudyRecordWhereInput = { userId: req.auth!.userId, endedAt: { not: null }, ...(query.from || query.to ? { endedAt: { not: null, ...(query.from ? { gte: toDate(query.from, "开始日期") } : {}), ...(query.to ? { lte: new Date(toDate(query.to, "结束日期").getTime() + 24 * 60 * 60 * 1000 - 1) } : {}) } } : {}) };
  const records = await prisma.studyRecord.findMany({ where, orderBy: { endedAt: "desc" }, take: query.limit, include: { subject: { select: { id: true, name: true, color: true } }, task: { select: { id: true, title: true } } } });
  res.json({ records: records.map((record) => ({ ...timerView(record), subject: record.subject, task: record.task })) });
});
recordsRouter.delete("/:recordId", async (req, res) => {
  const userId = req.auth!.userId;
  const record = await prisma.studyRecord.findFirst({ where: { id: req.params.recordId as string, userId } });
  if (!record) throw new AppError(404, "RECORD_NOT_FOUND", "没有找到这条学习记录。");
  if (!record.endedAt) throw new AppError(409, "TIMER_ACTIVE_RECORD", "正在计时的记录不能从历史记录中删除，请先放弃本次计时。");
  await prisma.$transaction(async (tx) => {
    const deleted = await tx.studyRecord.deleteMany({ where: { id: record.id, userId, endedAt: { not: null } } });
    if (deleted.count === 0) throw new AppError(409, "TIMER_STATE_CHANGED", "学习记录已经变化，请刷新后重试。");
    if (record.taskId) {
      await tx.studyTaskEvent.create({ data: { userId, taskId: record.taskId, type: "record_deleted", detail: { recordId: record.id, durationSeconds: record.durationSeconds } } });
    }
  });
  res.status(204).end();
});
