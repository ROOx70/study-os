import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

// Local UI regression: custom checkbox / option-key centering and timer cleanup actions.
// Requires test API on 3100, built preview on 4173, and study_os_test.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BASE = process.env.STUDY_OS_TEST_WEB_ORIGIN ?? "http://127.0.0.1:4173";
const API = process.env.STUDY_OS_TEST_API_URL ?? "http://127.0.0.1:3100";
const ORIGIN = BASE;
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PORT = 9347;
const PROFILE = path.join(ROOT, "test-artifacts/edge-profile-timer-cleanup");
const ART = path.join(ROOT, "test-artifacts");
fs.mkdirSync(ART, { recursive: true });
fs.rmSync(PROFILE, { recursive: true, force: true });
const env = fs.readFileSync(path.join(ROOT, "apps/api/.env"), "utf8").split(/\r?\n/);
const testUrl = env.find((line) => line.startsWith("TEST_DATABASE_URL="))?.slice("TEST_DATABASE_URL=".length);
if (!testUrl) throw new Error("TEST_DATABASE_URL missing");
const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const errors = [];
let passed = 0;
let userId = null;
const checks = [];
function check(name, condition, detail = "") {
  if (!condition) throw new Error(`FAIL ${name}${detail ? ` :: ${detail}` : ""}`);
  passed += 1;
  checks.push({ name, pass: true });
  console.log("PASS", name);
}

class ApiClient {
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

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 1; this.pending = new Map();
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(e.data);
      if (m.id) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
      else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
      else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
    });
  }
  send(method, params = {}) { const id = this.id++; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })); }); }
}
const evalJs = async (cdp, expression) => {
  const r = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
};
const wait = async (fn, timeout = 15000) => { const end = Date.now() + timeout; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = String(e); } await sleep(200); } throw new Error("timeout: " + String(last)); };

async function main() {
  const api = new ApiClient();
  const suffix = `${Date.now().toString(36).slice(-5)}${crypto.randomBytes(3).toString("hex")}`;
  const username = `uiq_${suffix}`;
  const password = "UiClean#2026";
  const registered = await api.request("POST", "/auth/register", { username, email: `${username}@example.test`, password, confirmPassword: password });
  if (registered.status !== 201) throw new Error(`register failed: ${JSON.stringify(registered.data)}`);
  userId = registered.data.account.user.id;
  const subjectId = (await api.request("GET", "/subjects")).data.subjects[0].id;
  const question = await api.request("POST", "/questions", { type: "single_choice", stem: "界面样式回归：下面哪个选项是正确选项？", explanation: "回归测试解析", difficulty: 2, source: "UI回归", subjectId, options: [{ key: "A", content: "这个选项是正确答案" }, { key: "B", content: "这个选项是干扰项" }], correctKeys: ["A"] });
  if (question.status !== 201) throw new Error(`question create failed: ${JSON.stringify(question.data)}`);

  if (!(await fetch(`${BASE}/login`)).ok) throw new Error("preview not ready");
  const edge = spawn(EDGE, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--mute-audio", "--no-proxy-server", "--remote-allow-origins=*", `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, "--window-size=1440,1000", "about:blank"], { stdio: "ignore" });
  let ws;
  try {
    await wait(async () => { try { return (await fetch(`http://127.0.0.1:${PORT}/json/version`, { signal: AbortSignal.timeout(1000) })).ok; } catch { return false; } }, 20000);
    const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.addEventListener("open", resolve, { once: true }); ws.addEventListener("error", reject, { once: true }); });
    const cdp = new CDP(ws);
    await cdp.send("Page.enable"); await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    const go = async (route) => {
      await cdp.send("Page.navigate", { url: BASE + route }); await sleep(500);
      await wait(async () => { const t = await evalJs(cdp, "document.body.innerText || ''"); return t.length > 80 && !t.includes("正在整理你的学习空间") && !t.includes("正在确认登录状态"); });
      await evalJs(cdp, "document.fonts.ready.then(()=>true)"); await sleep(350);
    };
    const bodyText = () => evalJs(cdp, "document.body.innerText || ''");
    const clickButton = async (label, scope = "document") => evalJs(cdp, `(() => { const root=${scope}; const b=[...root.querySelectorAll('button')].find((x)=>x.innerText.trim()===${JSON.stringify(label)} && !x.disabled); if(!b) return false; b.click(); return true; })()`);
    const dialogText = () => evalJs(cdp, "(document.querySelector('dialog[open]')?.innerText || '')");
    const clickDialogButton = async (label) => evalJs(cdp, `(() => { const d=document.querySelector('dialog[open]'); if(!d) return false; const b=[...d.querySelectorAll('button')].find((x)=>x.innerText.trim()===${JSON.stringify(label)} && !x.disabled); if(!b) return false; b.click(); return true; })()`);
    const shot = async (name) => { const png = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true }); fs.writeFileSync(path.join(ART, name), Buffer.from(png.data, "base64")); };

    await go("/login");
    await evalJs(cdp, `(() => { const set=(name,v)=>{const el=document.querySelector('input[name='+name+']'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true}));}; set('identifier',${JSON.stringify(username)}); set('password',${JSON.stringify(password)}); document.querySelector('button[type=submit]').click(); return true; })()`);
    await wait(async () => (await evalJs(cdp, "location.pathname")) === "/app", 15000);
    await sleep(600);

    // 1) Question bank: custom checkbox and centered correct-option badge.
    await go("/app/questions");
    await wait(async () => (await bodyText()).includes("界面样式回归：下面哪个选项是正确选项？"));
    const cbBefore = await evalJs(cdp, `(() => { const cb=document.querySelector('article input[type=checkbox]'); if(!cb) return null; const s=getComputedStyle(cb); return {appearance:s.appearance || s.webkitAppearance, width:s.width, height:s.height, radius:s.borderRadius, background:s.backgroundColor, image:s.backgroundImage}; })()`);
    check("题目列表的默认选择框已替换为站点自绘样式", cbBefore && cbBefore.appearance === "none" && cbBefore.width === "16px" && cbBefore.height === "16px" && cbBefore.radius !== "0px" && cbBefore.background !== "rgba(0, 0, 0, 0)" && !cbBefore.image.includes("data:"), JSON.stringify(cbBefore));
    await evalJs(cdp, "document.querySelector('article input[type=checkbox]').click()");
    await sleep(250);
    const cbAfter = await evalJs(cdp, `(() => { const cb=document.querySelector('article input[type=checkbox]'); const s=getComputedStyle(cb); return {checked:cb.checked, background:s.backgroundColor, image:s.backgroundImage, articleSelected:cb.closest('article').className.includes('border-accent')}; })()`);
    check("选择框勾选后显示站点主色的对勾并高亮题目", cbAfter.checked && cbAfter.background === "rgb(21, 63, 53)" && (cbAfter.image.includes("svg") || cbAfter.image.includes("data:image")) && cbAfter.articleSelected, JSON.stringify(cbAfter));
    const badge = await evalJs(cdp, `(() => { const spans=[...document.querySelectorAll('article li span')]; const el=spans.find((s)=>s.textContent.trim()==='A' && s.className.includes('leading-none')); if(!el) return null; const s=getComputedStyle(el); const r=el.getBoundingClientRect(); const range=document.createRange(); range.selectNodeContents(el); const tr=range.getBoundingClientRect(); return {lineHeight:s.lineHeight,fontSize:s.fontSize,display:s.display,background:s.backgroundColor,centerDelta:Math.round(((tr.top+tr.bottom)/2-(r.top+r.bottom)/2)*100)/100}; })()`);
    check("选项字母徽章使用紧凑行高并居中显示", badge && parseFloat(badge.lineHeight) <= parseFloat(badge.fontSize) * 1.2 && badge.display === "grid" && Math.abs(badge.centerDelta) <= 1.5, JSON.stringify(badge));
    await shot("ui-questions-styled.png");

    // 2) Plan page: give up an active timer, then undo a saved timer and delete from history.
    await go("/app/plan");
    await wait(async () => (await bodyText()).includes("开始一段专注") && (await bodyText()).includes("最近的学习记录"));
    check("开始前没有已保存的学习记录", (await bodyText()).includes("还没有已保存的学习记录"));
    check("点击开始计时", await clickButton("开始计时"));
    await wait(async () => (await bodyText()).includes("放弃本次计时") && (await bodyText()).includes("结束并保存"));
    check("进行中的计时显示放弃本次计时按钮", await clickButton("放弃本次计时"));
    await wait(async () => (await dialogText()).includes("放弃本次计时？"));
    await shot("ui-timer-cancel-confirm.png");
    check("放弃确认弹窗点击继续计时可以关闭", await clickDialogButton("继续计时"));
    await wait(async () => !(await dialogText()).includes("放弃本次计时？"));
    check("关闭确认弹窗后计时仍然保留", (await bodyText()).includes("计时中"));
    check("再次打开放弃计时确认", await clickButton("放弃本次计时"));
    await wait(async () => (await dialogText()).includes("确认放弃"));
    check("确认放弃本次计时", await clickDialogButton("确认放弃"));
    await wait(async () => (await bodyText()).includes("等待开始") && (await bodyText()).includes("还没有已保存的学习记录"));
    const afterCancelApi = await api.request("GET", "/timer"); const afterCancelRecords = await api.request("GET", "/study-records?limit=30");
    check("放弃后服务端没有剩余计时或学习记录", afterCancelApi.data.active === null && afterCancelRecords.data.records.length === 0);

    check("再次开始计时", await clickButton("开始计时"));
    await wait(async () => (await bodyText()).includes("结束并保存"));
    await sleep(1250);
    check("点击结束并保存生成学习记录", await clickButton("结束并保存"));
    await wait(async () => (await bodyText()).includes("学习记录已保存") && (await bodyText()).includes("撤销保存"));
    await shot("ui-timer-saved.png");
    check("已保存提示提供撤销保存", await clickButton("撤销保存"));
    await wait(async () => (await dialogText()).includes("删除这条学习记录？"));
    await shot("ui-timer-delete-confirm.png");
    check("撤销保存需要再次确认删除", await clickDialogButton("确认删除"));
    await wait(async () => !(await dialogText()).includes("删除这条学习记录？") && (await bodyText()).includes("还没有已保存的学习记录"));
    const afterUndo = await api.request("GET", "/study-records?limit=30"); const statsAfterUndo = await api.request("GET", "/stats/overview?days=14");
    check("撤销保存后记录和统计都清零", afterUndo.data.records.length === 0 && statsAfterUndo.data.summary.totalStudySeconds === 0);

    check("第三次开始计时", await clickButton("开始计时"));
    await wait(async () => (await bodyText()).includes("结束并保存"));
    await sleep(1150);
    check("第三次结束并保存", await clickButton("结束并保存"));
    await wait(async () => (await bodyText()).includes("学习记录已保存"));
    const trashClicked = await evalJs(cdp, `(() => { const b=document.querySelector('button[aria-label^="删除学习记录："]'); if(!b) return false; b.click(); return true; })()`);
    check("最近学习记录卡片有删除按钮", trashClicked);
    await wait(async () => (await dialogText()).includes("删除这条学习记录？"));
    check("从记录列表确认删除该记录", await clickDialogButton("确认删除"));
    await wait(async () => (await bodyText()).includes("还没有已保存的学习记录"));
    const afterListDelete = await api.request("GET", "/study-records?limit=30");
    check("从列表删除后服务端记录为空", afterListDelete.data.records.length === 0);

    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await go("/app/plan");
    await wait(async () => (await bodyText()).includes("开始一段专注"));
    const mobilePlan = await evalJs(cdp, "({scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth})");
    check("移动端学习计划页无横向溢出", mobilePlan.scrollWidth <= mobilePlan.innerWidth + 1, JSON.stringify(mobilePlan));
    await shot("ui-timer-mobile.png");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await go("/app/questions");
    await wait(async () => (await bodyText()).includes("界面样式回归：下面哪个选项是正确选项？"));
    const mobileQuestions = await evalJs(cdp, "({scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth})");
    check("移动端题库页无横向溢出", mobileQuestions.scrollWidth <= mobileQuestions.innerWidth + 1, JSON.stringify(mobileQuestions));

    check("浏览器没有未捕获 JS 异常或 console.error", errors.length === 0, errors.join("\n").slice(0, 1000));
    fs.writeFileSync(path.join(ART, "timer-cleanup-ui-smoke.json"), JSON.stringify({ passed, checks, errors, screenshots: ["ui-questions-styled.png", "ui-timer-cancel-confirm.png", "ui-timer-saved.png", "ui-timer-delete-confirm.png", "ui-timer-mobile.png"] }, null, 2));
  } finally {
    try { ws?.close(); } catch {}
    edge.kill();
    if (userId) await prisma.user.deleteMany({ where: { id: userId } }).catch(() => {});
    await prisma.$disconnect();
  }
}
main().catch((error) => { console.error("SMOKE FAILED", error.stack || error); fs.writeFileSync(path.join(ART, "timer-cleanup-ui-smoke.json"), JSON.stringify({ passed, passedChecks: passed, checks, error: String(error), errors }, null, 2)); process.exitCode = 1; });
