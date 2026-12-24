import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BASE = "http://127.0.0.1:4173";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PORT = 9340;
const PROFILE = path.join(ROOT, "test-artifacts/edge-profile-phase4");
const SHOTS = path.join(ROOT, "docs/screenshots/phase4");
fs.mkdirSync(SHOTS, { recursive: true });
fs.rmSync(PROFILE, { recursive: true, force: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const errors = [];
class CDP {
  constructor(ws) { this.ws = ws; this.id = 1; this.pending = new Map(); ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text); else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" ")); }); }
  send(method, params = {}) { const id = this.id++; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })); }); }
}
const evalJs = async (cdp, expression) => { const r = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; };
const wait = async (fn, timeout = 15000) => { const end = Date.now() + timeout; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = String(e); } await sleep(200); } throw new Error("timeout: " + String(last)); };
async function main() {
  if (!(await fetch(`${BASE}/login`, { signal: AbortSignal.timeout(5000) })).ok) throw new Error("preview not ready");
  const edge = spawn(EDGE, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--mute-audio", "--no-proxy-server", "--remote-allow-origins=*", `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, "--window-size=1440,1000", "about:blank"], { stdio: "ignore" });
  try {
    await wait(async () => { try { return (await fetch(`http://127.0.0.1:${PORT}/json/version`, { signal: AbortSignal.timeout(1000) })).ok; } catch { return false; } }, 20000);
    const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.addEventListener("open", resolve, { once: true }); ws.addEventListener("error", reject, { once: true }); });
    const cdp = new CDP(ws);
    await cdp.send("Page.enable"); await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    const go = async (route) => { await cdp.send("Page.navigate", { url: BASE + route }); await sleep(500); await wait(async () => { const t = await evalJs(cdp, "document.body.innerText || ''"); return t.length > 80 && !t.includes("正在整理你的学习空间") && !t.includes("正在确认登录状态"); }); await evalJs(cdp, "document.fonts.ready.then(()=>true)"); await sleep(350); };
    const check = async (name, condition, detail = "") => { if (!condition) throw new Error(`${name} failed ${detail}`); console.log("PASS", name, detail); };

    await go("/login");
    const login = await evalJs(cdp, `(() => { const set=(sel,v)=>{const el=document.querySelector(sel); const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:el instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,v);el.dispatchEvent(new Event(el instanceof HTMLSelectElement?'change':'input',{bubbles:true}));}; set('input[name=identifier]','phasefour'); set('input[name=password]','PhaseFour#2026'); document.querySelector('button[type=submit]').click(); return true; })()`);
    await wait(async () => (await evalJs(cdp, "location.pathname")) === "/app", 15000);
    await sleep(500);
    await check("UI 登录进入真实学习首页", (await evalJs(cdp, "document.body.innerText")).includes("学习首页"));

    const pages = [
      ["/app/subjects", "subjects", ["我的科目", "数学", "计算机专业课程"]],
      ["/app/questions", "questions", ["在线题库", "导入", "单选题"]],
      ["/app/practice", "practice", ["在线刷题", "顺序", "随机"]],
      ["/app/wrong-book", "wrong-book", ["错题本", "掌握"]],
      ["/app/exams", "exams", ["模拟考试", "阶段 04 验收模拟卷", "自动组卷"]],
      ["/app/settings/feedback", "feedback-settings", ["音效", "连击", "震动"]],
    ];
    for (const [route, shot, expects] of pages) {
      await go(route);
      const text = await evalJs(cdp, "document.body.innerText");
      for (const word of expects) await check(`${route} 渲染 ${word}`, text.includes(word), text.slice(0, 120).replace(/\n/g, " | "));
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
      await sleep(250);
      const png = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true });
      fs.writeFileSync(path.join(SHOTS, `${shot}.png`), Buffer.from(png.data, "base64"));
      console.log("SHOT", shot);
    }
    // mobile home + practice builder
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await go("/app/practice");
    await check("移动端刷题入口无横向溢出", await evalJs(cdp, "document.documentElement.scrollWidth <= window.innerWidth + 1"), String(await evalJs(cdp, "document.documentElement.scrollWidth + '/' + window.innerWidth")));
    const mobilePng = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true });
    fs.writeFileSync(path.join(SHOTS, "practice-mobile.png"), Buffer.from(mobilePng.data, "base64"));
    await check("浏览器没有未捕获 JS 异常或 console.error", errors.length === 0, errors.join("\n").slice(0, 1000));
    ws.close();
  } finally { edge.kill(); }
  fs.mkdirSync(path.join(ROOT, "test-artifacts"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "test-artifacts/phase4-ui-smoke.json"), JSON.stringify({ passed: true, routes: 6, screenshots: fs.readdirSync(SHOTS), errors }, null, 2));
}
main().catch((error) => { console.error("SMOKE FAILED", error.stack || error); fs.writeFileSync(path.join(ROOT, "test-artifacts/phase4-ui-smoke.json"), JSON.stringify({ passed: false, error: String(error), errors }, null, 2)); process.exitCode = 1; });
