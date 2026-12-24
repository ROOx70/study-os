import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

// Local UI regression for browser-local AI provider settings and a real mocked chat.
// Requires test API (3100), built preview (4173), mock provider (3310), study_os_test.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BASE = process.env.STUDY_OS_TEST_WEB_ORIGIN ?? "http://127.0.0.1:4173";
const API = process.env.STUDY_OS_TEST_API_URL ?? "http://127.0.0.1:3100";
const MOCK = process.env.STUDY_OS_MOCK_AI_URL ?? "http://127.0.0.1:3310";
const ORIGIN = BASE;
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PORT = 9348;
const PROFILE = path.join(ROOT, "test-artifacts/edge-profile-ai-client");
const ART = path.join(ROOT, "test-artifacts");
fs.mkdirSync(ART, { recursive: true });
fs.rmSync(PROFILE, { recursive: true, force: true });
const env = fs.readFileSync(path.join(ROOT, "apps/api/.env"), "utf8").split(/\r?\n/);
const testUrl = env.find((line) => line.startsWith("TEST_DATABASE_URL="))?.slice("TEST_DATABASE_URL=".length);
if (!testUrl) throw new Error("TEST_DATABASE_URL missing");
const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const errors = [];
const checks = [];
let passed = 0;
let userId = null;
function check(name, condition, detail = "") {
  if (!condition) throw new Error(`FAIL ${name}${detail ? ` :: ${detail}` : ""}`);
  passed += 1; checks.push({ name, pass: true }); console.log("PASS", name);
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
  await prisma.securityRateLimit.deleteMany({});
  const api = new ApiClient();
  const suffix = `${Date.now().toString(36).slice(-5)}${crypto.randomBytes(3).toString("hex")}`;
  const username = `aiq_${suffix}`;
  const password = "AiUiClient#2026";
  const provider = { label: "我的模拟模型", type: "openai-compatible", baseUrl: "http://127.0.0.1:3310/v1", apiKey: "ui-client-secret-24680", model: "client-ui-test", modelLabel: "界面测试模型" };
  const registered = await api.request("POST", "/auth/register", { username, email: `${username}@example.test`, password, confirmPassword: password });
  if (registered.status !== 201) throw new Error(`register failed: ${JSON.stringify(registered.data)}`);
  userId = registered.data.account.user.id;
  if (!(await fetch(`${BASE}/login`)).ok) throw new Error("preview not ready");
  const edge = spawn(EDGE, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--mute-audio", "--no-proxy-server", "--remote-allow-origins=*", `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, "--window-size=1440,1100", "about:blank"], { stdio: "ignore" });
  let ws;
  try {
    await wait(async () => { try { return (await fetch(`http://127.0.0.1:${PORT}/json/version`, { signal: AbortSignal.timeout(1000) })).ok; } catch { return false; } }, 20000);
    const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.addEventListener("open", resolve, { once: true }); ws.addEventListener("error", reject, { once: true }); });
    const cdp = new CDP(ws);
    await cdp.send("Page.enable"); await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    const go = async (route) => {
      await cdp.send("Page.navigate", { url: BASE + route }); await sleep(500);
      await wait(async () => { const t = await evalJs(cdp, "document.body.innerText || ''"); return t.length > 80 && !t.includes("正在整理你的学习空间") && !t.includes("正在确认登录状态"); });
      await evalJs(cdp, "document.fonts.ready.then(()=>true)"); await sleep(400);
    };
    const bodyText = () => evalJs(cdp, "document.body.innerText || ''");
    const clickButton = (label) => evalJs(cdp, `(() => { const b=[...document.querySelectorAll('button')].find((x)=>x.innerText.trim()===${JSON.stringify(label)} && !x.disabled); if(!b) return false; b.click(); return true; })()`);
    const dialogText = () => evalJs(cdp, "(document.querySelector('dialog[open]')?.innerText || '')");
    const clickDialogButton = (label) => evalJs(cdp, `(() => { const d=document.querySelector('dialog[open]'); if(!d) return false; const b=[...d.querySelectorAll('button')].find((x)=>x.innerText.trim()===${JSON.stringify(label)} && !x.disabled); if(!b) return false; b.click(); return true; })()`);
    const shot = async (name) => { const png = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true }); fs.writeFileSync(path.join(ART, name), Buffer.from(png.data, "base64")); };
    const setInput = (id, value) => evalJs(cdp, `(() => { const el=document.getElementById(${JSON.stringify(id)}); if(!el) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
    const setSelect = (id, value) => evalJs(cdp, `(() => { const el=document.getElementById(${JSON.stringify(id)}); if(!el) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);

    await go("/login");
    await evalJs(cdp, `(() => { const set=(name,v)=>{const el=document.querySelector('input[name='+name+']'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v); el.dispatchEvent(new Event('input',{bubbles:true}));}; set('identifier',${JSON.stringify(username)}); set('password',${JSON.stringify(password)}); document.querySelector('button[type=submit]').click(); return true; })()`);
    await wait(async () => (await evalJs(cdp, "location.pathname")) === "/app", 15000);
    await sleep(600);

    await go("/app/ai");
    await wait(async () => (await bodyText()).includes("尚未配置 AI 模型") && (await bodyText()).includes("配置我的模型 API"));
    check("未配置时 AI 页提供客户端配置入口", (await bodyText()).includes("配置我的模型 API") && !(await bodyText()).includes("请管理员在服务端配置"));
    const linkClicked = await evalJs(cdp, `(() => { const a=[...document.querySelectorAll('a')].find((x)=>x.innerText.includes('配置我的模型 API')); if(!a) return false; a.click(); return true; })()`);
    await wait(async () => (await evalJs(cdp, "location.pathname")) === "/app/settings/ai" && (await bodyText()).includes("用你自己的 AI 模型"));
    check("点击入口进入设置页", linkClicked && (await bodyText()).includes("只保存在当前浏览器"));
    check("设置页已替换旧的服务端环境占位文案", !(await bodyText()).includes("这里不提供密钥表单") && !(await bodyText()).includes("服务端环境配置"));
    await shot("ui-ai-settings-empty.png");

    check("未填写 API Key 时本地校验提示且不保存", (await clickButton("保存到当前浏览器")) && Boolean(await wait(async () => (await bodyText()).includes("请填写 API Key。"))));
    check("校验失败时 localStorage 没有保存任何密钥", await evalJs(cdp, "window.localStorage.getItem('study-os:ai-provider:v1') === null"));

    check("选择自定义服务商预设", await setSelect("ai-settings-preset", "custom"));
    await sleep(250);
    await setInput("ai-settings-name", provider.label);
    await setInput("ai-settings-base-url", provider.baseUrl);
    await setInput("ai-settings-api-key", provider.apiKey);
    await setInput("ai-settings-model", provider.model);
    await setInput("ai-settings-model-label", provider.modelLabel);
    await sleep(250);
    check("点击保存到当前浏览器", await clickButton("保存到当前浏览器"));
    await wait(async () => (await bodyText()).includes("当前浏览器已保存模型配置") && (await bodyText()).includes("已保存到当前浏览器"));
    const stored = await evalJs(cdp, "JSON.parse(window.localStorage.getItem('study-os:ai-provider:v1') || 'null')");
    check("API Key、接口地址和模型保存在浏览器 localStorage", stored?.apiKey === provider.apiKey && stored?.baseUrl === provider.baseUrl && stored?.model === provider.model && stored?.modelLabel === provider.modelLabel, JSON.stringify({ ...stored, apiKey: "***" }));
    check("保存后的页面只显示模型信息不展示 API Key", !(await bodyText()).includes(provider.apiKey) && (await bodyText()).includes(provider.modelLabel) && (await bodyText()).includes(provider.baseUrl));
    await shot("ui-ai-settings-saved.png");

    await go("/app/ai");
    await wait(async () => (await bodyText()).includes("AI 对话可用") && (await bodyText()).includes("含浏览器本地模型"));
    const modelInfo = await evalJs(cdp, `(() => { const s=document.querySelector('[data-testid=ai-model-select]'); return {value:s?.value, options:[...s?.options||[]].map((o)=>({value:o.value,text:o.textContent}))}; })()`);
    check("AI 工作空间识别浏览器本地模型并标记为本地配置", modelInfo?.value === `client:${provider.model}` && modelInfo.options.some((o) => o.text.includes("本地配置") && o.text.includes(provider.modelLabel)), JSON.stringify(modelInfo));
    await evalJs(cdp, `(() => { const el=document.querySelector('[data-testid=ai-chat-input]'); if(!el) return false; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'请回答客户端配置测试'); el.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
    await sleep(250);
    check("发送消息按钮可点击", await evalJs(cdp, "(() => { const b=document.querySelector('[data-testid=ai-send-button]'); if(!b || b.disabled) return false; b.click(); return true; })()"));
    await wait(async () => (await bodyText()).includes("模拟回答：请回答客户端配置测试"), 20000);
    const stats = await (await fetch(`${MOCK}/mock/stats`)).json();
    check("消息经客户端自带密钥调用模型并显示回答", stats.lastChat?.model === provider.model && stats.lastChat?.authorization === `Bearer ${provider.apiKey}` && (await bodyText()).includes("模拟回答：请回答客户端配置测试"), JSON.stringify({ model: stats.lastChat?.model, hasBearer: Boolean(stats.lastChat?.authorization) }));
    await wait(async () => (await prisma.aiConversation.findFirst({ where: { userId }, include: { messages: true } }))?.messages.length >= 2, 10000);
    const savedConversation = await prisma.aiConversation.findFirst({ where: { userId }, include: { messages: true } });
    check("对话记录保存了模型 key 但不保存任何密钥", savedConversation?.modelKey === `client:${provider.model}` && savedConversation.messages.length >= 2 && !JSON.stringify(savedConversation).includes(provider.apiKey), JSON.stringify({ modelKey: savedConversation?.modelKey, messages: savedConversation?.messages.length }));
    check("浏览器和接口响应中未出现密钥回显", !(await bodyText()).includes(provider.apiKey));
    await shot("ui-ai-client-chat.png");

    // A second message exercises streaming Markdown: GFM table, emphasis, links,
    // lists, fenced code and raw HTML-like text that must remain inert.
    await evalJs(cdp, `(() => { const el=document.querySelector('[data-testid=ai-chat-input]'); if(!el) return false; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'【Markdown回归】请用表格、列表和代码展示网络协议对比'); el.dispatchEvent(new Event('input',{bubbles:true})); return true; })()`);
    await sleep(250);
    check("发送 Markdown 回归消息", await evalJs(cdp, "(() => { const b=document.querySelector('[data-testid=ai-send-button]'); if(!b || b.disabled) return false; b.click(); return true; })()"));
    await wait(async () => (await evalJs(cdp, "document.querySelectorAll('[data-testid=ai-assistant-message]').length")) >= 2 && !(await evalJs(cdp, "Boolean(document.querySelector('[data-testid=ai-streaming-message]'))")), 25000);
    const markdown = await evalJs(cdp, `(() => {
      const messages=[...document.querySelectorAll('[data-testid="ai-assistant-message"]')];
      const message=messages[messages.length-1];
      const md=message.querySelector('[data-testid="ai-markdown"]');
      return {
        text: message.innerText,
        tableCount: md.querySelectorAll('[data-testid="ai-markdown-table"]').length,
        rows: [...md.querySelectorAll('table tr')].map((tr)=>[...tr.children].map((cell)=>cell.innerText.trim())),
        strong: [...md.querySelectorAll('strong')].map((node)=>node.innerText),
        em: [...md.querySelectorAll('em')].map((node)=>node.innerText),
        del: [...md.querySelectorAll('del')].map((node)=>node.innerText),
        inlineCode: [...md.querySelectorAll('code')].map((node)=>node.innerText),
        pre: md.querySelector('pre')?.innerText || '',
        headings: [...md.querySelectorAll('[role="heading"]')].map((node)=>({level:node.getAttribute('aria-level'), text:node.innerText})),
        blockquote: md.querySelector('blockquote')?.innerText || '',
        listItems: md.querySelectorAll('li').length,
        hr: md.querySelectorAll('hr').length,
        links: [...md.querySelectorAll('a')].map((a)=>({text:a.innerText, href:a.href, target:a.target, rel:a.rel})),
        scripts: md.querySelectorAll('script').length,
      };
    })()`);
    check("AI 回答中的 Markdown 表格渲染为真实表格", markdown.tableCount === 1 && markdown.rows.length === 4 && markdown.rows[0].join("|") === "层级|代表协议|主要作用" && markdown.rows[1].join("|") === "应用层|HTTP / DNS|提供网页与域名解析" && markdown.rows[3].join("|") === "网络层|IP|寻址与路由", JSON.stringify(markdown.rows));
    check("加粗、斜体、删除线与行内代码样式生效且星号不再裸露", markdown.strong.includes("重点对比") && markdown.strong.includes("HTTP / DNS") && markdown.em.includes("斜体") && markdown.del.includes("删除线") && markdown.inlineCode.includes("inline code") && !markdown.text.includes("**") && !markdown.text.includes("~~"), JSON.stringify({ strong: markdown.strong, em: markdown.em, del: markdown.del }));
    check("标题、引用、嵌套列表、分隔线与围栏代码块正确渲染", markdown.headings.some((h) => h.level === "2" && h.text === "计算机网络基础速览") && markdown.headings.some((h) => h.level === "3" && h.text === "协议对比") && markdown.blockquote.includes("重点对比") && markdown.listItems === 4 && markdown.hr === 1 && markdown.pre.includes("const ok = 1 < 2;") && markdown.inlineCode.includes("TCP"));
    check("Markdown 链接安全地打开外部文档", markdown.links.some((link) => link.text === "MDN 文档" && link.href === "https://developer.mozilla.org/" && link.target === "_blank" && link.rel.includes("noopener")));
    check("模型输出中的 HTML 只作为文本显示不会执行", markdown.scripts === 0 && markdown.text.includes("<script>alert(1)</script>"));
    check("Markdown 原始管道符、分隔行和代码围栏不出现在渲染文本中", !markdown.text.includes("| :---") && !markdown.text.includes("| 层级") && !markdown.text.includes("\`\`\`"));
    await shot("ui-ai-markdown.png");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await go("/app/ai");
    await wait(async () => (await evalJs(cdp, "document.querySelectorAll('[data-testid=\"ai-markdown-table\"]').length")) >= 1 && (await bodyText()).includes("计算机网络基础速览"));
    const mobileMarkdown = await evalJs(cdp, `(() => { const table=document.querySelector('[data-testid="ai-markdown-table"]'); const wrap=table?.parentElement; return { docWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, wrapperScroll: wrap?.scrollWidth || 0, wrapperClient: wrap?.clientWidth || 0 }; })()`);
    check("移动端 Markdown 表格在气泡内横向滚动且页面不溢出", mobileMarkdown.docWidth <= mobileMarkdown.innerWidth + 1 && mobileMarkdown.wrapperScroll >= mobileMarkdown.wrapperClient, JSON.stringify(mobileMarkdown));
    await shot("ui-ai-markdown-mobile.png");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });

    await go("/app/settings/ai");
    await wait(async () => (await bodyText()).includes("当前浏览器已保存模型配置"));
    check("刷新后本地配置仍可读取并可清除", await clickButton("清除配置"));
    await wait(async () => (await dialogText()).includes("清除浏览器中的模型配置？"));
    check("清除确认弹窗点击确认清除", await clickDialogButton("确认清除"));
    await wait(async () => !(await bodyText()).includes("当前浏览器已保存模型配置") && (await bodyText()).includes("已清除当前浏览器中的模型 API 配置"));
    check("清除后 localStorage 已移除", await evalJs(cdp, "window.localStorage.getItem('study-os:ai-provider:v1') === null"));

    await go("/app/ai");
    await wait(async () => (await bodyText()).includes("尚未配置 AI 模型") && (await bodyText()).includes("配置我的模型 API"));
    check("清除后 AI 页恢复如实显示不可用", !(await bodyText()).includes("含浏览器本地模型") && (await bodyText()).includes("配置我的模型 API"));

    check("浏览器没有未捕获 JS 异常或 console.error", errors.length === 0, errors.join("\n").slice(0, 1000));
    fs.writeFileSync(path.join(ART, "ai-client-settings-ui-smoke.json"), JSON.stringify({ passed, checks, errors, screenshots: ["ui-ai-settings-empty.png", "ui-ai-settings-saved.png", "ui-ai-client-chat.png", "ui-ai-markdown.png", "ui-ai-markdown-mobile.png"] }, null, 2));
  } finally {
    try { ws?.close(); } catch {}
    edge.kill();
    if (userId) await prisma.user.deleteMany({ where: { id: userId } }).catch(() => {});
    await prisma.securityRateLimit.deleteMany({}).catch(() => {});
    await prisma.$disconnect();
  }
}
main().catch((error) => { console.error("SMOKE FAILED", error.stack || error); fs.writeFileSync(path.join(ART, "ai-client-settings-ui-smoke.json"), JSON.stringify({ passed, passedChecks: passed, checks, error: String(error), errors }, null, 2)); process.exitCode = 1; });
