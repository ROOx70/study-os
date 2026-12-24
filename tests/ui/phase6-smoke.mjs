import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BASE = "http://127.0.0.1:4173";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PORT = 9342;
const PROFILE = path.join(ROOT, "test-artifacts/edge-profile-phase6");
const SHOTS = path.join(ROOT, "docs/screenshots/phase6");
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
    const go = async (route) => { await cdp.send("Page.navigate", { url: BASE + route }); await sleep(500); await wait(async () => { const t = await evalJs(cdp, "document.body.innerText || ''"); return t.length > 80 && !t.includes("正在整理你的学习空间") && !t.includes("正在确认登录状态"); }); await evalJs(cdp, "document.fonts.ready.then(()=>true)"); await sleep(350); };
    const text = () => evalJs(cdp, "document.body.innerText");
    const setInput = async (selector, value) => { const ok = await evalJs(cdp, `(() => { const el=document.querySelector(${JSON.stringify(selector)}); if(!el) return false; const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`); check(`找到输入框 ${selector}`, ok); await sleep(120); };
    const click = async (selector) => { const ok = await evalJs(cdp, `(() => { const el=document.querySelector(${JSON.stringify(selector)}); if(!el) return false; el.click(); return true; })()`); check(`点击 ${selector}`, ok); await sleep(150); };
    const shot = async (name) => { const png = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true }); fs.writeFileSync(path.join(SHOTS, name), Buffer.from(png.data, "base64")); };
    await go("/login");
    await evalJs(cdp, `(() => { const set=(sel,v)=>{const el=document.querySelector(sel); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true}));}; set('input[name=identifier]','phasefour'); set('input[name=password]','PhaseFour#2026'); document.querySelector('button[type=submit]').click(); return true; })()`);
    await wait(async () => (await evalJs(cdp, "location.pathname")) === "/app", 15000);
    await sleep(500);
    await go("/app/ai");
    await wait(async () => await evalJs(cdp, `(() => { const s=document.querySelector('[data-testid="ai-model-select"]'); return Boolean(s && s.options.length >= 2); })()`), 12000);
    let body = await text();
    check("AI 工作空间加载真实能力与两个标签", body.includes("AI 对话") && body.includes("学习分析") && body.includes("AI 对话可用") && !(await evalJs(cdp, `Boolean(document.querySelector('[data-testid="ai-unavailable"]'))`)));
    const options = await evalJs(cdp, `Array.from(document.querySelector('[data-testid="ai-model-select"]').options).map(o=>o.textContent.trim())`);
    check("模型选择列出两个 OpenAI 兼容与 Anthropic 模拟模型", options.length === 3 && options.some((o) => o.includes("本地模拟模型")) && options.some((o) => o.includes("模拟 Anthropic")) && options.some((o) => o.includes("Study")), options.join(" | "));
    await setInput('[data-testid="ai-chat-input"]', "请用一句话解释学习反馈。");
    await click('[data-testid="ai-send-button"]');
    await wait(async () => await evalJs(cdp, `document.querySelectorAll('[data-testid="ai-assistant-message"]').length >= 1 && !document.querySelector('[data-testid="ai-streaming-message"]')`), 20000);
    body = await text();
    check("真实 UI 发送消息并经 SSE 流式显示助手回答", body.includes("模拟回答：请用一句话解释学习反馈。") && body.includes("请用一句话解释学习反馈。"));
    await click('[data-testid="ai-search-toggle"]');
    const checked = await evalJs(cdp, `document.querySelector('[data-testid="ai-search-toggle"]').checked`);
    check("联网搜索开关可用并可勾选", checked === true);
    await setInput('[data-testid="ai-chat-input"]', "请联网搜索新能源知识。");
    await click('[data-testid="ai-send-button"]');
    await wait(async () => await evalJs(cdp, `document.querySelectorAll('[data-testid="ai-assistant-message"]').length >= 2 && !document.querySelector('[data-testid="ai-streaming-message"]') && document.querySelectorAll('[data-testid="ai-citations"]').length >= 1`), 20000);
    body = await text();
    check("搜索回答显示可点击来源引用", body.includes("模拟搜索来源一") && body.includes("模拟搜索来源二") && body.includes("[1]"));
    const citations = await evalJs(cdp, `Array.from(document.querySelectorAll('[data-testid="ai-citations"] a')).map(a=>({text:a.textContent.trim(),href:a.href,target:a.target,rel:a.rel}))`);
    check("引用链接安全使用新窗口打开", citations.length >= 2 && citations.every((c) => c.target === "_blank" && c.rel.includes("noopener") && c.href.startsWith("https://example.test/")), JSON.stringify(citations));
    await sleep(400); await shot("ai-chat.png");
    await click('[data-testid="ai-tab-analysis"]');
    await wait(async () => await evalJs(cdp, `Boolean(document.querySelector('[data-testid="ai-learning-analysis"]'))`), 12000);
    body = await text();
    check("学习分析展示真实规则分析、优势、需要关注与学习习惯", body.includes("规则分析，基于真实记录") && body.includes("优势") && body.includes("需要关注") && body.includes("学习习惯") && body.includes("累计"));
    await sleep(300); await shot("ai-analysis.png");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await go("/app/ai");
    await wait(async () => await evalJs(cdp, `Boolean(document.querySelector('[data-testid="ai-page"]'))`), 12000);
    check("390px 移动端 AI 工作空间无横向溢出", await evalJs(cdp, "document.documentElement.scrollWidth <= window.innerWidth + 1"), String(await evalJs(cdp, "document.documentElement.scrollWidth + '/' + window.innerWidth")));
    await shot("ai-mobile.png");
    check("浏览器没有未捕获 JS 异常或 console.error", errors.length === 0, errors.join("\n").slice(0, 1000));
    fs.writeFileSync(path.join(ROOT, "test-artifacts/phase6-ui-smoke.json"), JSON.stringify({ passed, checks: passed, routes: ["/app/ai"], screenshots: ["ai-chat.png", "ai-analysis.png", "ai-mobile.png"], errors }, null, 2));
    ws.close();
  } finally { edge.kill(); }
}
main().catch((error) => { console.error("SMOKE FAILED", error.stack || error); fs.writeFileSync(path.join(ROOT, "test-artifacts/phase6-ui-smoke.json"), JSON.stringify({ passed: false, passedChecks: passed, error: String(error), errors }, null, 2)); process.exitCode = 1; });
