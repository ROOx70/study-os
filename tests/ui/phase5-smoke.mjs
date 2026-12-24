import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BASE = "http://127.0.0.1:4173";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PORT = 9341;
const PROFILE = path.join(ROOT, "test-artifacts/edge-profile-phase5");
const SHOTS = path.join(ROOT, "docs/screenshots/phase5");
fs.mkdirSync(SHOTS, { recursive: true });
fs.rmSync(PROFILE, { recursive: true, force: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const errors = [];
let passed = 0;
class CDP {
  constructor(ws) { this.ws = ws; this.id = 1; this.pending = new Map(); ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text); else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" ")); }); }
  send(method, params = {}) { const id = this.id++; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })); }); }
}
const evalJs = async (cdp, expression) => { const r = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; };
const wait = async (fn, timeout = 15000) => { const end = Date.now() + timeout; let last; while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = String(e); } await sleep(200); } throw new Error("timeout: " + String(last)); };
const check = (name, condition, detail = "") => { if (!condition) throw new Error(`FAIL ${name} ${detail}`); passed += 1; console.log("PASS", name); };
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
    const go = async (route) => { await cdp.send("Page.navigate", { url: BASE + route }); await sleep(500); await wait(async () => { const t = await evalJs(cdp, "document.body.innerText || ''"); return t.length > 80 && !t.includes("正在整理你的学习空间") && !t.includes("正在确认登录状态"); }); await evalJs(cdp, "document.fonts.ready.then(()=>true)"); await sleep(400); };
    const text = () => evalJs(cdp, "document.body.innerText");
    await go("/login");
    await evalJs(cdp, `(() => { const set=(sel,v)=>{const el=document.querySelector(sel); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true}));}; set('input[name=identifier]','phasefour'); set('input[name=password]','PhaseFour#2026'); document.querySelector('button[type=submit]').click(); return true; })()`);
    await wait(async () => (await evalJs(cdp, "location.pathname")) === "/app", 15000);
    await sleep(600);
    check("登录进入学习首页", (await text()).includes("学习首页"));
    await go("/app/plan");
    let body = await text();
    for (const word of ["学习计划", "阶段 05 验收周计划", "完成阶段 05 计时验收", "最近的学习记录"]) check(`学习计划页渲染真实内容：${word}`, body.includes(word), body.slice(-300));
    await sleep(300);
    let png = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true });
    fs.writeFileSync(path.join(SHOTS, "plan.png"), Buffer.from(png.data, "base64"));
    await go("/app/stats");
    body = await text();
    for (const word of ["学习统计", "复习建议", "累计", "科目"]) check(`统计页渲染真实内容：${word}`, body.includes(word), body.slice(-500));
    await sleep(300);
    png = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true });
    fs.writeFileSync(path.join(SHOTS, "stats.png"), Buffer.from(png.data, "base64"));
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    for (const [route, shot] of [["/app/plan", "plan-mobile"], ["/app/stats", "stats-mobile"]]) {
      await go(route);
      check(`${route} 移动端无横向溢出`, await evalJs(cdp, "document.documentElement.scrollWidth <= window.innerWidth + 1"), String(await evalJs(cdp, "document.documentElement.scrollWidth + '/' + window.innerWidth")));
      const shotData = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true });
      fs.writeFileSync(path.join(SHOTS, `${shot}.png`), Buffer.from(shotData.data, "base64"));
    }
    check("浏览器没有未捕获 JS 异常或 console.error", errors.length === 0, errors.join("\n").slice(0, 1000));
    fs.writeFileSync(path.join(ROOT, "test-artifacts/phase5-ui-smoke.json"), JSON.stringify({ passed, checks: passed, routes: ["/app/plan", "/app/stats"], screenshots: ["plan.png", "stats.png", "plan-mobile.png", "stats-mobile.png"], errors }, null, 2));
    ws.close();
  } finally { edge.kill(); }
}
main().catch((error) => { console.error("SMOKE FAILED", error.stack || error); fs.writeFileSync(path.join(ROOT, "test-artifacts/phase5-ui-smoke.json"), JSON.stringify({ passed: false, passedChecks: passed, error: String(error), errors }, null, 2)); process.exitCode = 1; });
