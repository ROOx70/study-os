import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const API = "http://127.0.0.1:3100";
const ORIGIN = "http://127.0.0.1:4173";
const env = fs.readFileSync(path.join(ROOT, "apps/api/.env"), "utf8").split(/\r?\n/);
const testUrl = env.find((line) => line.startsWith("TEST_DATABASE_URL="))?.slice("TEST_DATABASE_URL=".length);
if (!testUrl) throw new Error("TEST_DATABASE_URL missing");
const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } });
const results = [];
let failed = 0;
const check = (name, condition, detail = "") => { const pass = Boolean(condition); if (!pass) failed += 1; results.push({ name, pass, detail }); console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` :: ${detail}` : ""}`); };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const date = (offsetDays = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offsetDays * 86400000));

class Client {
  constructor() { this.cookies = new Map(); this.csrf = null; }
  store(response) { for (const raw of response.headers.getSetCookie?.() || []) { const [pair] = raw.split(";"); const i = pair.indexOf("="); const k = pair.slice(0, i); const v = pair.slice(i + 1); if (v) { this.cookies.set(k, v); if (k === "studyos_csrf") this.csrf = v; } else this.cookies.delete(k); } }
  async request(method, pathname, body) {
    if (!["GET", "HEAD"].includes(method) && !this.csrf) { const r = await fetch(`${API}/api/v1/auth/csrf`, { headers: { Origin: ORIGIN } }); this.store(r); this.csrf = (await r.json()).csrfToken; }
    const headers = { Origin: ORIGIN }; const cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "); if (cookie) headers.Cookie = cookie; if (this.csrf) headers["X-CSRF-Token"] = this.csrf;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(`${API}/api/v1${pathname}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000) });
    this.store(response);
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  }
}

async function main() {
  const client = new Client();
  const login = await client.request("POST", "/auth/login", { identifier: "phasefour", password: "PhaseFour#2026", rememberMe: false });
  if (login.status !== 200) throw new Error("需要先运行 tests/api/phase4-check.mjs 生成含真实学习记录的验收账户。");
  const userId = login.data.account.user.id;
  check("使用阶段 04 验收账户登录", login.status === 200 && Boolean(userId));

  const beforePlans = await client.request("GET", "/plans");
  check("可读取真实学习计划列表", beforePlans.status === 200 && Array.isArray(beforePlans.data.plans));
  const badPlan = await client.request("POST", "/plans", { title: "非法日期范围", startDate: date(7), endDate: date(1) });
  const planRes = await client.request("POST", "/plans", { title: "阶段 05 验收周计划", description: "计划、任务、计时、统计与建议", startDate: date(-1), endDate: date(6) });
  const plan = planRes.data.plan;
  check("创建学习计划并拒绝结束早于开始", planRes.status === 201 && Boolean(plan.id) && badPlan.status === 400 && badPlan.data.error.code === "INVALID_DATE_RANGE");
  const patchPlan = await client.request("PATCH", `/plans/${plan.id}`, { title: "阶段 05 验收周计划（更新）" });
  check("可编辑学习计划且只更新传入字段", patchPlan.status === 200 && patchPlan.data.plan.title.includes("更新") && patchPlan.data.plan.description === "计划、任务、计时、统计与建议");
  const dummyPlan = await client.request("POST", "/plans", { title: "待删除计划", startDate: date(), endDate: date(1) });
  const deleteDummy = await client.request("DELETE", `/plans/${dummyPlan.data.plan.id}`);
  check("可删除空学习计划", deleteDummy.status === 204);
  const subjects = await client.request("GET", "/subjects");
  const subjectId = subjects.data.subjects.find((s) => s.name === "数学")?.id ?? subjects.data.subjects[0].id;
  const invalidTask = await client.request("POST", "/tasks", { title: "非法任务", dueDate: date(), plannedMinutes: 9999 });
  const taskRes = await client.request("POST", "/tasks", { title: "完成阶段 05 计时验收", description: "真实计时闭环", dueDate: date(), plannedMinutes: 30, priority: "high", subjectId, planId: plan.id });
  const task = taskRes.data.task;
  const task2 = await client.request("POST", "/tasks", { title: "明日巩固错题", dueDate: date(1), plannedMinutes: 20, priority: "medium", subjectId });
  check("创建任务并关联计划、科目、优先级和计划时长", taskRes.status === 201 && task.status === "todo" && task.subject.id === subjectId && task.plan.id === plan.id && task.priority === "high" && task.plannedMinutes === 30 && task2.status === 201 && invalidTask.status === 400);
  const tasksList = await client.request("GET", `/tasks?from=${date()}&to=${date()}`);
  check("可按日期范围读取今日任务并返回关联信息", tasksList.status === 200 && tasksList.data.tasks.some((t) => t.id === task.id && t.subject.name === "数学") && !tasksList.data.tasks.some((t) => t.id === task2.data.task.id));

  // Real timer: start -> run -> pause -> no counting while paused -> resume -> stop.
  const start = await client.request("POST", "/timer/start", { taskId: task.id, note: "阶段 05 计时" });
  check("学习计时启动并自动将待办任务推进为进行中", start.status === 201 && start.data.active.status === "running" && typeof start.data.active.elapsedSeconds === "number");
  const secondStart = await client.request("POST", "/timer/start", { subjectId });
  check("已有进行中计时时拒绝再开一个计时", secondStart.status === 409 && secondStart.data.error.code === "TIMER_ALREADY_ACTIVE");
  await sleep(1200);
  const paused = await client.request("POST", "/timer/pause", {});
  check("暂停计时会累计已运行秒数", paused.status === 200 && paused.data.active.status === "paused" && paused.data.active.accumulatedSeconds >= 1 && paused.data.active.elapsedSeconds === paused.data.active.accumulatedSeconds, `accumulated=${paused.data.active?.accumulatedSeconds}`);
  const pausedSeconds = paused.data.active.elapsedSeconds;
  await sleep(1100);
  const pausedAgain = await client.request("GET", "/timer");
  check("暂停期间显示秒数保持不变", pausedAgain.status === 200 && pausedAgain.data.active.status === "paused" && pausedAgain.data.active.elapsedSeconds === pausedSeconds);
  const resumed = await client.request("POST", "/timer/resume", {});
  check("恢复计时重新进入运行状态", resumed.status === 200 && resumed.data.active.status === "running" && resumed.data.active.lastResumedAt);
  await sleep(1100);
  const stopped = await client.request("POST", "/timer/stop", {});
  const savedRecord = stopped.data.record;
  check("停止计时生成真实学习记录并保留累计时长", stopped.status === 200 && savedRecord.status === "ended" && savedRecord.durationSeconds >= 2 && savedRecord.endedAt && savedRecord.lastResumedAt === null && savedRecord.elapsedSeconds === savedRecord.durationSeconds, `seconds=${savedRecord?.durationSeconds}`);
  const taskAfterStop = await client.request("GET", `/tasks?from=${date()}&to=${date()}`);
  check("计时开始会把关联任务标记为进行中，停止不伪造完成", taskAfterStop.data.tasks.find((t) => t.id === task.id)?.status === "in_progress");
  const events = await prisma.studyTaskEvent.count({ where: { taskId: task.id, userId } });
  check("任务状态与计时事件写入 study_task_events", events >= 3, `events=${events}`);
  const complete = await client.request("PATCH", `/tasks/${task.id}`, { status: "completed" });
  const completedStart = await client.request("POST", "/timer/start", { taskId: task.id });
  const reopened = await client.request("PATCH", `/tasks/${task.id}`, { status: "todo" });
  check("完成任务记录完成时间，并拒绝为已完成任务开启新计时", complete.status === 200 && complete.data.task.status === "completed" && complete.data.task.completedAt && completedStart.status === 409 && completedStart.data.error.code === "TASK_COMPLETED" && reopened.data.task.status === "todo" && reopened.data.task.completedAt === null);
  check("只改任务状态不会清空描述、计划时长、优先级与关联", complete.data.task.description === "真实计时闭环" && complete.data.task.plannedMinutes === 30 && complete.data.task.priority === "high" && complete.data.task.subject?.id === subjectId && complete.data.task.plan?.id === plan.id);

  const standalone = await client.request("POST", "/timer/start", { subjectId, note: "独立科目计时" });
  await sleep(1100);
  const standaloneStop = await client.request("POST", "/timer/stop", {});
  check("不关联任务也可按科目进行真实计时", standalone.status === 201 && standalone.data.active.subjectId === subjectId && standaloneStop.data.record.durationSeconds >= 1);
  const records = await client.request("GET", "/study-records?limit=10");
  check("可读取已完成的学习记录（不含进行中）", records.status === 200 && records.data.records.length >= 2 && records.data.records.every((r) => r.status === "ended" && r.endedAt && !("lastResumedAt" in r && r.lastResumedAt)));

  // Stats compare against direct database truth.
  const overview = await client.request("GET", "/stats/overview?days=14");
  const stat = overview.data;
  const dbPractice = await prisma.practiceRecord.count({ where: { userId } });
  const dbWrong = await prisma.wrongQuestion.count({ where: { userId } });
  const dbStudySum = (await prisma.studyRecord.findMany({ where: { userId, endedAt: { not: null } }, select: { durationSeconds: true } })).reduce((sum, r) => sum + r.durationSeconds, 0);
  check("统计概览汇总练习、错题、计时数据与数据库真实值一致", overview.status === 200 && stat.summary.practiceTotal === dbPractice && stat.summary.wrongCount === dbWrong && stat.summary.totalStudySeconds === dbStudySum && stat.summary.todayStudySeconds >= 3 && stat.daily.length === 14 && stat.daily[13].date === date(), `practice=${stat.summary?.practiceTotal}/${dbPractice} wrong=${stat.summary?.wrongCount}/${dbWrong} study=${stat.summary?.totalStudySeconds}/${dbStudySum}`);
  check("每日趋势按账户时区聚合真实日期", stat.timezone === "Asia/Shanghai" && stat.daily[13].studySeconds >= 3 && stat.daily[13].practiceCount >= 0 && stat.daily[13].date === date());
  check("科目维度与题型维度来自真实记录", stat.subjects.some((s) => s.id === subjectId && s.practiceCount > 0) && stat.questionTypes.length >= 1 && stat.questionTypes.every((t) => t.total > 0 && (t.accuracy === null || (t.accuracy >= 0 && t.accuracy <= 100))));
  const invalidDays = await client.request("GET", "/stats/overview?days=3");
  check("统计天数参数非法时返回 400", invalidDays.status === 400);

  await prisma.userPreferences.update({ where: { userId }, data: { dailyGoalMinutes: 25 } });
  const suggestions = await client.request("GET", "/stats/review-suggestions");
  const suggestion = suggestions.data.suggestions;
  check("复习建议基于真实数据生成且每个都有可执行入口", suggestions.status === 200 && suggestion.length >= 1 && suggestion.every((s) => s.id && s.title && s.reason && s.actionPath.startsWith("/app/")) && suggestion.some((s) => s.kind === "goal" || s.kind === "wrong" || s.kind === "knowledge_point"), `count=${suggestion.length}`);
  check("同日学习不足可生成今日目标建议", suggestion.some((s) => s.kind === "goal" && /还差/.test(s.title)));
  await prisma.userPreferences.update({ where: { userId }, data: { dailyGoalMinutes: 0 } });

  const other = new Client();
  const otherLogin = await other.request("POST", "/auth/login", { identifier: "otherowner", password: "OtherOwner#2026", rememberMe: false });
  const otherTasks = await other.request("GET", "/tasks");
  const crossPatch = await other.request("PATCH", `/tasks/${task.id}`, { title: "越权" });
  const crossPlan = await other.request("PATCH", `/plans/${plan.id}`, { title: "越权" });
  const otherStats = await other.request("GET", "/stats/overview");
  check("另一账户看不到且不能修改任务/计划，统计只含自己的数据", otherLogin.status === 200 && otherTasks.data.tasks.length === 0 && crossPatch.status === 404 && crossPlan.status === 404 && otherStats.status === 200 && otherStats.data.summary.practiceTotal === 0 && otherStats.data.summary.totalStudySeconds === 0);
  const deleteTask = await client.request("DELETE", `/tasks/${task2.data.task.id}`);
  check("可删除自己的任务", deleteTask.status === 204);

  await client.request("POST", "/auth/logout-all", {});
  const afterLogout = await client.request("GET", "/plans");
  check("退出所有设备后计划与统计接口均要求重新登录", afterLogout.status === 401);
}

const startedAt = new Date().toISOString();
let fatalError = null;
try { await main(); } catch (error) { fatalError = error instanceof Error ? error.stack || error.message : String(error); check("阶段 05 API 测试主流程执行完成", false, (error instanceof Error ? error.message : String(error)).slice(0, 300)); console.error(error); } finally {
  const passed = results.filter((r) => r.pass).length;
  fs.mkdirSync(path.join(ROOT, "test-artifacts"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "test-artifacts/phase5-api-results.json"), JSON.stringify({ startedAt, finishedAt: new Date().toISOString(), summary: { passed, failed }, checks: results, fatalError }, null, 2));
  console.log(`\n${passed} passed, ${failed} failed.`);
  await prisma.$disconnect().catch(() => undefined);
  process.exitCode = failed > 0 ? 1 : 0;
}
