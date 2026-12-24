import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

// Focused regression test for "放弃本次计时" and deleting an ended study record.
// Run against the isolated test API (3100 / study_os_test), never production.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const API = process.env.STUDY_OS_TEST_API_URL ?? "http://127.0.0.1:3100";
const ORIGIN = process.env.STUDY_OS_TEST_WEB_ORIGIN ?? "http://127.0.0.1:4173";
const env = fs.readFileSync(path.join(ROOT, "apps/api/.env"), "utf8").split(/\r?\n/);
const testUrl = env.find((line) => line.startsWith("TEST_DATABASE_URL="))?.slice("TEST_DATABASE_URL=".length);
if (!testUrl) throw new Error("TEST_DATABASE_URL missing");
const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } });
const suffix = `${Date.now().toString(36).slice(-5)}${crypto.randomBytes(3).toString("hex")}`;
const password = "TimerCleanup#2026";
const results = [];
let failed = 0;
const userIds = [];
function check(name, condition, detail = "") {
  const pass = Boolean(condition);
  if (!pass) failed += 1;
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` :: ${detail}` : ""}`);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

class Client {
  constructor() { this.cookies = new Map(); this.csrf = null; }
  store(response) {
    for (const raw of response.headers.getSetCookie?.() || []) {
      const [pair] = raw.split(";"); const i = pair.indexOf("="); const k = pair.slice(0, i); const v = pair.slice(i + 1);
      if (v) { this.cookies.set(k, v); if (k === "studyos_csrf") this.csrf = v; } else this.cookies.delete(k);
    }
  }
  async request(method, pathname, body) {
    if (!["GET", "HEAD"].includes(method) && !this.csrf) {
      const r = await fetch(`${API}/api/v1/auth/csrf`, { headers: { Origin: ORIGIN } });
      this.store(r); this.csrf = (await r.json()).csrfToken;
    }
    const headers = { Origin: ORIGIN };
    const cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    if (cookie) headers.Cookie = cookie;
    if (this.csrf) headers["X-CSRF-Token"] = this.csrf;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(`${API}/api/v1${pathname}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000) });
    this.store(response);
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  }
}

async function main() {
  try {
  const client = new Client();
  const username = `tq_${suffix}`;
  const registered = await client.request("POST", "/auth/register", { username, email: `${username}@example.test`, password, confirmPassword: password });
  check("新账户注册成功", registered.status === 201, `status=${registered.status} ${registered.data.error?.message ?? ""}`);
  const userId = registered.data.account.user.id;
  userIds.push(userId);

  const subjects = await client.request("GET", "/subjects");
  const subjectId = subjects.data.subjects[0].id;
  const task = await client.request("POST", "/tasks", { title: "计时取消回归测试", dueDate: today, plannedMinutes: 30, priority: "medium", subjectId });
  check("测试任务创建成功", task.status === 201, `status=${task.status}`);
  const taskId = task.data.task.id;

  const started = await client.request("POST", "/timer/start", { taskId, note: "准备放弃的计时" });
  const activeId = started.data.active.id;
  check("开始计时创建进行中的记录", started.status === 201 && started.data.active.status === "running" && typeof activeId === "string");
  const activeDelete = await client.request("DELETE", `/study-records/${activeId}`);
  check("进行中的计时应通过放弃计时取消，不能当历史记录直接删除", activeDelete.status === 409 && activeDelete.data.error.code === "TIMER_ACTIVE_RECORD", `status=${activeDelete.status}`);

  const cancelled = await client.request("POST", "/timer/cancel", {});
  const afterCancel = await client.request("GET", "/timer");
  const afterCancelRecords = await client.request("GET", "/study-records?limit=30");
  const dbAfterCancel = await prisma.studyRecord.count({ where: { id: activeId } });
  const cancelEvent = await prisma.studyTaskEvent.count({ where: { taskId, userId, type: "timer_cancelled" } });
  check("放弃计时返回 204 并清空当前计时", cancelled.status === 204 && afterCancel.status === 200 && afterCancel.data.active === null);
  check("放弃计时后没有保存任何学习记录", afterCancelRecords.status === 200 && afterCancelRecords.data.records.length === 0 && dbAfterCancel === 0);
  check("放弃计时写入任务审计事件", cancelEvent === 1, `events=${cancelEvent}`);
  const cancelAgain = await client.request("POST", "/timer/cancel", {});
  check("没有进行中的计时时放弃返回 404", cancelAgain.status === 404 && cancelAgain.data.error.code === "NO_ACTIVE_TIMER");

  const restarted = await client.request("POST", "/timer/start", { taskId, note: "要删除的已保存计时" });
  await sleep(1200);
  const stopped = await client.request("POST", "/timer/stop", {});
  const savedId = stopped.data.record.id;
  const beforeDelete = await client.request("GET", "/study-records?limit=30");
  const statsBefore = await client.request("GET", "/stats/overview?days=14");
  check("结束计时正常保存结束记录", restarted.status === 201 && stopped.status === 200 && savedId && stopped.data.record.durationSeconds >= 1);
  check("已保存记录出现在最近学习记录中", beforeDelete.status === 200 && beforeDelete.data.records.some((r) => r.id === savedId));
  check("删除前统计包含刚刚保存的时长", statsBefore.status === 200 && statsBefore.data.summary.totalStudySeconds === stopped.data.record.durationSeconds, `seconds=${statsBefore.data.summary.totalStudySeconds}`);

  const deleted = await client.request("DELETE", `/study-records/${savedId}`);
  const afterDelete = await client.request("GET", "/study-records?limit=30");
  const statsAfter = await client.request("GET", "/stats/overview?days=14");
  const dbAfterDelete = await prisma.studyRecord.count({ where: { id: savedId } });
  const deleteEvent = await prisma.studyTaskEvent.count({ where: { taskId, userId, type: "record_deleted" } });
  check("删除已保存学习记录返回 204", deleted.status === 204 && dbAfterDelete === 0);
  check("删除后记录列表与统计立即不再包含该记录", afterDelete.status === 200 && !afterDelete.data.records.some((r) => r.id === savedId) && statsAfter.status === 200 && statsAfter.data.summary.totalStudySeconds === 0, `seconds=${statsAfter.data.summary.totalStudySeconds}`);
  check("删除记录写入任务审计事件", deleteEvent === 1, `events=${deleteEvent}`);
  const deleteAgain = await client.request("DELETE", `/study-records/${savedId}`);
  check("重复删除同一条记录返回 404", deleteAgain.status === 404 && deleteAgain.data.error.code === "RECORD_NOT_FOUND");

  const keepStart = await client.request("POST", "/timer/start", { subjectId, note: "跨账户删除隔离测试" });
  await sleep(1100);
  const keepStop = await client.request("POST", "/timer/stop", {});
  const keepId = keepStop.data.record.id;
  const other = new Client();
  const otherName = `tq2_${suffix}`;
  const otherReg = await other.request("POST", "/auth/register", { username: otherName, email: `${otherName}@example.test`, password, confirmPassword: password });
  userIds.push(otherReg.data.account.user.id);
  const crossDelete = await other.request("DELETE", `/study-records/${keepId}`);
  const stillThere = await client.request("GET", "/study-records?limit=30");
  check("另一账户不能删除他人的学习记录", otherReg.status === 201 && crossDelete.status === 404 && crossDelete.data.error?.code === "RECORD_NOT_FOUND" && stillThere.data.records.some((r) => r.id === keepId), `status=${crossDelete.status}`);
  const unauth = await fetch(`${API}/api/v1/study-records/${keepId}`, { method: "DELETE", headers: { Origin: ORIGIN } });
  check("未登录请求不能删除学习记录", [401, 403].includes(unauth.status), `status=${unauth.status}`);
  check("owner 的保存记录仍可正常删除", (await client.request("DELETE", `/study-records/${keepId}`)).status === 204);
} finally {
  for (const id of userIds) await prisma.user.deleteMany({ where: { id } }).catch(() => {});
  await prisma.$disconnect();
  fs.mkdirSync(path.join(ROOT, "test-artifacts"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "test-artifacts/timer-cleanup-check.json"), JSON.stringify({ checkedAt: new Date().toISOString(), api: API, failed, results }, null, 2));
  if (failed > 0) process.exitCode = 1;
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
