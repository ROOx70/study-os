import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WEB = path.join(ROOT, "apps", "web");
const BASE = process.env.STUDY_OS_BASE_URL || "http://127.0.0.1:4173";
const EDGE =
  process.env.STUDY_OS_BROWSER ||
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const DEBUG_PORT = Number(process.env.STUDY_OS_DEBUG_PORT || 9334);
const PROFILE_DIR = path.join(ROOT, "test-artifacts", "edge-profile-phase2");
const ARTIFACTS = path.join(ROOT, "test-artifacts", "phase2");
const SHOTS = path.join(ROOT, "docs", "screenshots", "phase2");
const AVATAR_FIXTURE = path.join(ROOT, "test-artifacts", "avatar-fixture.png");
const INVALID_AVATAR_FIXTURE = path.join(ROOT, "test-artifacts", "not-an-image.txt");
const STORAGE_KEY = "study-os.preview.v1";

fs.mkdirSync(PROFILE_DIR, { recursive: true });
fs.mkdirSync(ARTIFACTS, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });
fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
fs.mkdirSync(PROFILE_DIR, { recursive: true });

for (const required of [AVATAR_FIXTURE]) {
  if (!fs.existsSync(required)) throw new Error(`Missing QA fixture: ${required}`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
let failed = 0;
let cdp;
let currentPath = "about:blank";
const consoleErrors = [];
const consoleWarnings = [];
const screenshots = [];
const metrics = {};

function check(name, condition, detail = "") {
  const pass = Boolean(condition);
  if (!pass) failed += 1;
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` :: ${detail}` : ""}`);
  return pass;
}

function serialize(value) {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

async function waitForServer(url, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return true;
    } catch {
      // Keep waiting for the local preview server.
    }
    await sleep(250);
  }
  return false;
}

let localPreview = null;
async function ensurePreviewServer() {
  if (await waitForServer(`${BASE}/login`, 1500)) return;
  if (!fs.existsSync(path.join(WEB, "dist", "index.html"))) {
    throw new Error("dist/index.html is missing. Run `pnpm --filter @study-os/web build` first.");
  }
  localPreview = spawn(
    process.execPath,
    [path.join(WEB, "node_modules", "vite", "bin", "vite.js"), "preview", "--host", "127.0.0.1", "--port", "4173", "--strictPort"],
    { cwd: WEB, stdio: "ignore" },
  );
  if (!(await waitForServer(`${BASE}/login`, 25000))) {
    throw new Error("The local preview server did not become ready.");
  }
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const entry = this.pending.get(message.id);
        if (!entry) return;
        this.pending.delete(message.id);
        if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
        else entry.resolve(message.result);
        return;
      }
      if (message.method === "Runtime.exceptionThrown") {
        const details = message.params.exceptionDetails;
        consoleErrors.push({
          path: currentPath,
          type: "exception",
          text: details?.exception?.description || details?.text || "unknown exception",
        });
      }
      if (message.method === "Runtime.consoleAPICalled") {
        const text = message.params.args.map((arg) => arg.value ?? arg.description ?? "").join(" ");
        if (message.params.type === "error") {
          consoleErrors.push({ path: currentPath, type: "console.error", text });
        } else if (message.params.type === "warning") {
          consoleWarnings.push({ path: currentPath, type: "console.warn", text });
        }
      }
      if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
        consoleErrors.push({
          path: currentPath,
          type: "log.error",
          text: `${message.params.entry.text} ${message.params.entry.url || ""}`.trim(),
        });
      }
      const handlers = this.listeners.get(message.method);
      if (handlers) handlers.forEach((handler) => handler(message.params));
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  waitFor(method, timeout = 20000) {
    return new Promise((resolve, reject) => {
      const handlers = this.listeners.get(method) || new Set();
      const timer = setTimeout(() => {
        handlers.delete(handler);
        reject(new Error(`Timed out waiting for CDP event ${method}`));
      }, timeout);
      const handler = (params) => {
        clearTimeout(timer);
        handlers.delete(handler);
        resolve(params);
      };
      handlers.add(handler);
      this.listeners.set(method, handlers);
    });
  }
}

async function waitForDebugger() {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return true;
    } catch {
      // Edge is still starting.
    }
    await sleep(200);
  }
  return false;
}

async function evaluate(expression) {
  const response = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (response.exceptionDetails) {
    throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text || "Evaluation failed");
  }
  return response.result?.value;
}

async function waitUntil(expression, { timeout = 12000, label = expression } = {}) {
  const deadline = Date.now() + timeout;
  let lastValue;
  while (Date.now() < deadline) {
    try {
      lastValue = await evaluate(expression);
      if (lastValue) return lastValue;
    } catch (error) {
      lastValue = error instanceof Error ? error.message : String(error);
    }
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${label}; last=${serialize(lastValue)}`);
}

async function goto(route) {
  currentPath = route;
  const loaded = cdp.waitFor("Page.loadEventFired", 20000).catch(() => null);
  await cdp.send("Page.navigate", { url: `${BASE}${route}` });
  await loaded;
  await sleep(250);
  await evaluate("document.fonts.ready.then(() => true)");
  await waitUntil(
    `(() => {
      const root = document.querySelector("#root");
      if (!root || root.innerText.trim().length < 15) return false;
      const text = document.body.innerText;
      return !text.includes("正在翻到这一页") && !text.includes("正在打开入口") && !text.includes("正在整理你的学习空间");
    })()`,
    { label: `page ${route}` },
  );
  await sleep(350);
  await evaluate("window.scrollTo(0,0); true");
}

async function setViewport(width, height, mobile = false) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile,
  });
  await sleep(300);
}

async function screenshot(name, { directory = SHOTS, fullPage = false } = {}) {
  await sleep(350);
  const params = { format: "png", fromSurface: true, captureBeyondViewport: fullPage };
  if (fullPage) {
    const { cssContentSize } = await cdp.send("Page.getLayoutMetrics");
    params.clip = {
      x: 0,
      y: 0,
      width: Math.ceil(cssContentSize.width),
      height: Math.ceil(cssContentSize.height),
      scale: 1,
    };
  }
  const shot = await cdp.send("Page.captureScreenshot", params);
  const filename = name.endsWith(".png") ? name : `${name}.png`;
  const dest = path.join(directory, filename);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(dest, Buffer.from(shot.data, "base64"));
  screenshots.push(path.relative(ROOT, dest).replaceAll("\\", "/"));
  return dest;
}

async function screenshotFitted(name, { width = 1440, mobile = false } = {}) {
  if (mobile) {
    await screenshot(name, { fullPage: false });
    return;
  }
  const height = Math.max(1000, Math.ceil(await evaluate("document.documentElement.scrollHeight")));
  await setViewport(width, height, false);
  await sleep(300);
  await screenshot(name, { fullPage: false });
  await setViewport(width, 1000, false);
}

async function setInput(selector, value) {
  const changed = await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    const proto = el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (!setter) return false;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
    return true;
  })()`);
  if (!changed) throw new Error(`Input not found: ${selector}`);
  await sleep(90);
}

async function click(selector) {
  const clicked = await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.click();
    return true;
  })()`);
  if (!clicked) throw new Error(`Click target not found: ${selector}`);
  await sleep(220);
}

async function clickVisible(selector) {
  const clicked = await evaluate(`(() => {
    const els = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const el = els.find((item) => item.getClientRects().length > 0 && getComputedStyle(item).visibility !== "hidden");
    if (!el) return false;
    el.click();
    return true;
  })()`);
  if (!clicked) throw new Error(`Visible click target not found: ${selector}`);
  await sleep(220);
}

async function clickButtonByText(text) {
  const clicked = await evaluate(`(() => {
    const normalize = (value) => value.replace(/\\s+/g, " ").trim();
    const el = [...document.querySelectorAll("button")].find(
      (item) => item.getClientRects().length > 0 && normalize(item.textContent || "").includes(${JSON.stringify(text)}),
    );
    if (!el) return false;
    el.click();
    return true;
  })()`);
  if (!clicked) throw new Error(`Button not found by text: ${text}`);
  await sleep(220);
}

async function setFileInput(selector, filePath) {
  const documentNode = await cdp.send("DOM.getDocument", { depth: 0 });
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: documentNode.root.nodeId,
    selector,
  });
  if (!nodeId) throw new Error(`File input not found: ${selector}`);
  await cdp.send("DOM.setFileInputFiles", { nodeId, files: [filePath] });
  await sleep(200);
}

async function readStoredState() {
  return evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY)}) || "null")`);
}

async function overflowInfo() {
  return evaluate(`({
    innerWidth: window.innerWidth,
    docWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
    overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1
  })`);
}

async function primaryLinkContrast() {
  return evaluate(`(() => {
    const link = document.querySelector('main a[href="/app/practice"]');
    if (!link) return { found: false };
    const parse = (value) => value.match(/\\d+(?:\\.\\d+)?/g).slice(0, 3).map(Number);
    const luminance = (value) => {
      const [r, g, b] = parse(value).map((channel) => {
        const v = channel / 255;
        return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const style = getComputedStyle(link);
    const a = luminance(style.color);
    const b = luminance(style.backgroundColor);
    return {
      found: true,
      color: style.color,
      background: style.backgroundColor,
      ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100
    };
  })()`);
}

async function main() {
  await ensurePreviewServer();

  if (!fs.existsSync(EDGE)) throw new Error(`Edge not found at ${EDGE}`);

  const edge = spawn(
    EDGE,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--no-first-run",
      "--disable-extensions",
      "--disable-background-networking",
      "--disable-sync",
      "--no-proxy-server",
      "--mute-audio",
      `--remote-debugging-port=${DEBUG_PORT}`,
      "--remote-allow-origins=*",
      `--user-data-dir=${PROFILE_DIR}`,
      "--window-size=1440,1000",
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  try {
    if (!(await waitForDebugger())) throw new Error("Edge debugging port did not become ready.");
    const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
    const target = targets.find((item) => item.type === "page");
    if (!target) throw new Error("No browser page target was found.");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    cdp = new CDP(ws);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("DOM.enable");
    await cdp.send("Log.enable");

    await setViewport(1440, 1000, false);
    await goto("/login");
    await evaluate("localStorage.clear(); sessionStorage.clear(); true");
    await goto("/login");

    // ---------------------------------------------------------------- Auth UI
    const loginInfo = await evaluate(`({
      title: document.title,
      hasForm: Boolean(document.querySelector("form")),
      brandCount: document.querySelectorAll("svg[viewBox='0 0 64 64']").length,
      fields: document.querySelectorAll("form input").length,
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1
    })`);
    check("登录页标题与表单已渲染", loginInfo.title.includes("登录") && loginInfo.hasForm && loginInfo.fields >= 3, serialize(loginInfo));
    check("登录页显示品牌标识", loginInfo.brandCount >= 2, `brandMarks=${loginInfo.brandCount}`);
    check("登录页桌面端无横向溢出", loginInfo.overflow === false);
    await screenshotFitted("01-login-desktop.png");

    await clickButtonByText("登录学习空间");
    let alerts = await evaluate(`[...document.querySelectorAll("form [role='alert']")].map((el) => el.textContent)`);
    check("登录空提交显示两个字段错误", alerts.length === 2 && alerts.some((text) => text.includes("用户名或邮箱")) && alerts.some((text) => text.includes("密码")), serialize(alerts));
    await setInput("#login-identifier", "preview@example.com");
    await setInput("#login-password", "Preview#2026");
    await clickButtonByText("登录学习空间");
    const loginNotice = await evaluate(`document.querySelector('[data-testid="auth-notice"]')?.textContent || ""`);
    check("登录不会伪装成功或发请求", loginNotice.includes("没有登录") && (await evaluate("location.pathname")) === "/login", loginNotice.slice(0, 60));

    await goto("/register");
    const registerInfo = await evaluate(`({
      title: document.title,
      fields: document.querySelectorAll("form input").length,
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1
    })`);
    check("注册页标题、字段与布局", registerInfo.title.includes("创建账户") && registerInfo.fields >= 4 && !registerInfo.overflow, serialize(registerInfo));
    await screenshotFitted("02-register-desktop.png");

    await setInput("#register-username", "预览用户");
    await setInput("#register-email", "not-an-email");
    await setInput("#register-password", "short");
    await setInput("#register-confirm", "different");
    await clickButtonByText("创建我的学习空间");
    alerts = await evaluate(`[...document.querySelectorAll("form [role='alert']")].map((el) => el.textContent)`);
    check(
      "注册表单校验邮箱、密码强度与一致性",
      alerts.some((text) => text.includes("有效的邮箱")) && alerts.some((text) => text.includes("至少 10 位")) && alerts.some((text) => text.includes("不一致")),
      serialize(alerts),
    );
    await setInput("#register-email", "preview@example.com");
    await setInput("#register-password", "StudyOS#2026");
    await setInput("#register-confirm", "StudyOS#2026");
    await clickButtonByText("创建我的学习空间");
    const registerNotice = await evaluate(`document.querySelector('[data-testid="auth-notice"]')?.textContent || ""`);
    check("注册不会伪装创建账户", registerNotice.includes("没有创建账户"), registerNotice.slice(0, 60));

    await goto("/forgot-password");
    const forgotText = await evaluate("document.body.innerText");
    check("找回密码在无 SMTP 时不伪装发信", forgotText.includes("邮件服务尚未接入") && forgotText.includes("不会伪造"), "");

    // ---------------------------------------------------------------- Home
    await goto("/app");
    const homeInfo = await evaluate(`({
      title: document.title,
      navItems: document.querySelectorAll('nav[aria-label="功能导航"] a').length,
      sidebarVisible: (() => { const el = document.querySelector('aside[aria-label="主导航"]'); return Boolean(el && el.getBoundingClientRect().width > 0); })(),
      mobileNavVisible: (() => { const el = document.querySelector('nav[aria-label="移动端主导航"]'); return Boolean(el && el.getClientRects().length > 0); })(),
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1,
      emptyCopy: document.body.innerText.includes("今天还没有安排"),
      honestCopy: document.body.innerText.includes("当前没有虚构的任务"),
      countdownUnset: document.body.innerText.includes("还没有设定考试日期")
    })`);
    check("学习首页在桌面端渲染完整导航", homeInfo.title.includes("学习首页") && homeInfo.navItems === 12 && homeInfo.sidebarVisible, serialize(homeInfo));
    check("学习首页空状态诚实且无横向溢出", homeInfo.emptyCopy && homeInfo.honestCopy && homeInfo.countdownUnset && homeInfo.overflow === false, serialize(homeInfo));
    metrics.homeDesktop = homeInfo;
    const lightLinkContrast = await primaryLinkContrast();
    check(
      "浅色首页主要入口链接文字对比度达到 AA",
      lightLinkContrast.found && lightLinkContrast.background !== "rgba(0, 0, 0, 0)" && lightLinkContrast.ratio >= 4.5,
      serialize(lightLinkContrast),
    );
    await screenshotFitted("03-home-empty-desktop.png");

    await clickVisible('button[aria-label="通知"]');
    const notificationPanel = await evaluate(`document.querySelector('[role="dialog"][aria-label="通知"]')?.innerText || ""`);
    check("通知入口打开真实空状态", notificationPanel.includes("暂时没有通知") && notificationPanel.includes("0 条"), notificationPanel.slice(0, 80));
    await evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); true`);
    await sleep(150);
    check("Esc 可关闭通知面板", !(await evaluate(`Boolean(document.querySelector('[role="dialog"][aria-label="通知"]'))`)));

    await clickVisible('button[aria-label="打开用户菜单"]');
    const userMenu = await evaluate(`document.querySelector('[role="dialog"][aria-label="用户菜单"]')?.innerText || ""`);
    check("用户菜单展示预览状态与真实入口", userMenu.includes("离开界面预览") && userMenu.includes("没有登录"), userMenu.slice(0, 80));
    await evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); true`);
    await sleep(150);

    await clickVisible('button[aria-label="搜索或跳转"]');
    await waitUntil(`Boolean(document.querySelector('dialog[open] input[aria-label="搜索页面"]'))`, { label: "command palette open" });
    await setInput('dialog[open] input[aria-label="搜索页面"]', "题库");
    await waitUntil(`[...document.querySelectorAll('dialog[open] [role="option"]')].some((el) => el.textContent.includes("在线题库"))`, { label: "command search result" });
    const paletteResult = await evaluate(`[...document.querySelectorAll('dialog[open] [role="option"]')].map((el) => el.innerText.trim()).join(" | ")`);
    check("Ctrl K 搜索弹层可按功能筛选", paletteResult.includes("在线题库"), paletteResult.slice(0, 120));
    await evaluate(`[...document.querySelectorAll('dialog[open] [role="option"]')].find((el) => el.textContent.includes("在线题库")).click(); true`);
    await waitUntil(`location.pathname === "/app/questions"`, { label: "navigate to questions placeholder" });
    await waitUntil(`document.body.innerText.includes("第四阶段接入")`, { label: "questions placeholder rendered" });
    check("搜索弹层跳转至题库阶段说明页", (await evaluate("location.pathname")) === "/app/questions", await evaluate("document.title"));
    await screenshot("placeholder-questions", { directory: ARTIFACTS });

    await goto("/app");
    await click('button[aria-label="收起侧边导航"]');
    await sleep(400);
    const collapsed = await evaluate(`({ width: document.querySelector('aside[aria-label="主导航"]').getBoundingClientRect().width, stored: localStorage.getItem("study-os.sidebar.v1") })`);
    check("侧栏可折叠并记住状态", collapsed.width < 100 && collapsed.stored === "collapsed", serialize(collapsed));
    await goto("/app");
    const widthAfterReload = await evaluate(`document.querySelector('aside[aria-label="主导航"]').getBoundingClientRect().width`);
    check("刷新后保持侧栏折叠状态", widthAfterReload < 100, `width=${widthAfterReload}`);
    await click('button[aria-label="展开侧边导航"]');
    await sleep(400);

    // ---------------------------------------------------------------- Profile + avatar
    await goto("/app/profile");
    const beforeProfile = await evaluate(`({
      title: document.title,
      saveDisabled: Boolean(document.querySelector('main form button[type="submit"]')?.disabled),
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1
    })`);
    check("个人资料页展示未保存状态且无溢出", beforeProfile.title.includes("个人资料") && beforeProfile.saveDisabled && beforeProfile.overflow === false, serialize(beforeProfile));

    const profileFields = {
      "#profile-nickname": "知夏",
      "#profile-bio": "把每一天的一小步，走成自己的路。",
      "#profile-goal": "每天完成一节数学练习，周末复盘错题。",
      "#profile-exam-name": "2027 年职教高考",
      "#profile-exam-date": "2027-03-15",
      "#profile-timezone": "Asia/Shanghai",
    };
    for (const [selector, value] of Object.entries(profileFields)) await setInput(selector, value);
    const dirtyState = await evaluate(`document.body.innerText.includes("有未保存修改")`);
    check("编辑资料后进入未保存状态", dirtyState === true);
    await clickButtonByText("保存资料预览");
    await sleep(250);
    let stored = await readStoredState();
    check("个人资料真实保存到本机预览存储", stored?.profile?.nickname === "知夏" && stored?.profile?.examDate === "2027-03-15" && stored?.profile?.timezone === "Asia/Shanghai", serialize(stored?.profile));
    check("保存后给出本机保存提示", (await evaluate("document.body.innerText")).includes("已保存到本机预览"));

    await clickButtonByText("更换头像");
    await waitUntil(`Boolean(document.querySelector("dialog[open]"))`, { label: "avatar dialog open" });
    await setFileInput('dialog[open] input[type="file"]', AVATAR_FIXTURE);
    await waitUntil(`Boolean(document.querySelector("dialog[open] #avatar-zoom"))`, { timeout: 15000, label: "avatar cropper ready" });
    await waitUntil(`(() => { const b = [...document.querySelectorAll("dialog[open] button")].find((el) => el.textContent.includes("保存头像预览")); return Boolean(b && !b.disabled); })()`, { timeout: 15000, label: "avatar crop computed" });
    await screenshot("avatar-crop-dialog", { directory: ARTIFACTS, fullPage: false });
    await clickButtonByText("保存头像预览");
    await sleep(650);
    stored = await readStoredState();
    check("头像可在浏览器中裁剪并保存为本机预览", typeof stored?.profile?.avatarDataUrl === "string" && stored.profile.avatarDataUrl.startsWith("data:image/") && !(await evaluate(`Boolean(document.querySelector("dialog[open]"))`)), (stored?.profile?.avatarDataUrl || "").slice(0, 32));

    await clickButtonByText("更换头像");
    await waitUntil(`Boolean(document.querySelector("dialog[open]"))`, { label: "avatar dialog reopen" });
    await setFileInput('dialog[open] input[type="file"]', INVALID_AVATAR_FIXTURE);
    await sleep(250);
    const invalidAvatarText = await evaluate(`document.querySelector("dialog[open]")?.innerText || ""`);
    check("头像选择器拒绝非图片文件并说明原因", invalidAvatarText.includes("仅支持 JPG、PNG 或 WebP 图片"), invalidAvatarText.slice(0, 90));
    await click('dialog[open] button[aria-label="关闭弹窗"]');
    await sleep(200);
    const closeToast = await evaluate(`(() => {
      const button = [...document.querySelectorAll("button[aria-label='关闭提示']")].find((item) => item.getClientRects().length > 0);
      if (!button) return false;
      button.click();
      return true;
    })()`);
    if (closeToast) await sleep(200);
    await screenshotFitted("04-profile-desktop.png");

    await goto("/app");
    const homeWithProfile = await evaluate(`({
      hasName: document.body.innerText.includes("知夏"),
      hasExam: document.body.innerText.includes("2027 年职教高考"),
      countdown: document.querySelector("#countdown-heading")?.textContent?.trim() || "",
      dayLabel: [...document.querySelectorAll("section[aria-labelledby='countdown-heading'] span")].map((el) => el.textContent.trim()).find((text) => /^\\d+$/.test(text)) || ""
    })`);
    check("资料修改同步到首页与真实倒计时", homeWithProfile.hasName && homeWithProfile.hasExam && Number(homeWithProfile.dayLabel) > 0, serialize(homeWithProfile));
    await screenshot("home-with-profile-preview", { directory: ARTIFACTS });

    // ---------------------------------------------------------------- Appearance
    await goto("/app/settings/appearance");
    check("外观设置默认是浅色标准舒适", (await evaluate(`document.documentElement.dataset.theme + "/" + document.documentElement.dataset.fontSize + "/" + document.documentElement.dataset.density`)) === "light/md/comfortable");
    await screenshotFitted("05-appearance-light-desktop.png");

    await click('[data-testid="theme-option-dark"]');
    await sleep(250);
    check("切换深色主题立即生效", (await evaluate("document.documentElement.dataset.theme")) === "dark");
    await goto("/app/settings/appearance");
    check("刷新后深色主题仍保持", (await evaluate("document.documentElement.dataset.theme")) === "dark");
    await screenshotFitted("06-appearance-dark-desktop.png");
    await goto("/app");
    const darkLinkContrast = await primaryLinkContrast();
    check(
      "深色首页主要入口链接文字对比度达到 AA",
      darkLinkContrast.found && darkLinkContrast.background !== "rgba(0, 0, 0, 0)" && darkLinkContrast.ratio >= 4.5,
      serialize(darkLinkContrast),
    );
    await screenshotFitted("07-home-dark-desktop.png");
    await goto("/app/settings/appearance");

    await click('[data-testid="font-option-xl"]');
    await click('[data-testid="density-option-compact"]');
    await sleep(250);
    const xlCompact = await evaluate(`({ font: document.documentElement.dataset.fontSize, density: document.documentElement.dataset.density, overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1 })`);
    check("字号与密度偏好立即生效且不溢出", xlCompact.font === "xl" && xlCompact.density === "compact" && xlCompact.overflow === false, serialize(xlCompact));
    await goto("/app/settings/appearance");
    check("刷新后字号与密度保持", (await evaluate(`document.documentElement.dataset.fontSize + "/" + document.documentElement.dataset.density`)) === "xl/compact");

    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
    await sleep(200);
    await click('[data-testid="theme-option-system"]');
    await sleep(300);
    const systemDark = await evaluate("document.documentElement.dataset.theme");
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
    await sleep(400);
    const systemLight = await evaluate("document.documentElement.dataset.theme");
    check("跟随系统会响应设备外观切换", systemDark === "dark" && systemLight === "light", `dark=${systemDark}, light=${systemLight}`);
    await cdp.send("Emulation.setEmulatedMedia", { features: [] });
    await sleep(200);

    await clickButtonByText("恢复默认外观");
    await sleep(350);
    const resetAppearance = await evaluate(`({ theme: document.documentElement.dataset.theme, font: document.documentElement.dataset.fontSize, density: document.documentElement.dataset.density })`);
    check("恢复默认外观恢复浅色标准舒适", resetAppearance.theme === "light" && resetAppearance.font === "md" && resetAppearance.density === "comfortable", serialize(resetAppearance));

    await goto("/app/settings/learning");
    await setInput("#learning-default-subject", "math");
    await clickButtonByText("60 分钟");
    await clickButtonByText("保存学习偏好");
    await sleep(250);
    stored = await readStoredState();
    check("学习偏好保存到本机预览", stored?.preferences?.learning?.defaultSubject === "math" && stored?.preferences?.learning?.dailyGoalMinutes === 60, serialize(stored?.preferences?.learning));
    await goto("/app/settings/learning");
    const learningReload = await evaluate(`({ subject: document.querySelector("#learning-default-subject")?.value, goal: document.querySelector("#learning-daily-goal")?.value })`);
    check("学习偏好在刷新后保持", learningReload.subject === "math" && learningReload.goal === "60", serialize(learningReload));
    await screenshot("learning-settings-desktop", { directory: ARTIFACTS });

    await goto("/app/settings/feedback");
    const feedbackUpcoming = await evaluate("document.body.innerText");
    check("反馈设置未接入时显示阶段说明而非假控件", feedbackUpcoming.includes("第四阶段接入") && feedbackUpcoming.includes("没有可操作的表单"), "");
    const feedbackHasControls = await evaluate(`Boolean(document.querySelector('[data-testid="settings-upcoming"] input, [data-testid="settings-upcoming"] button[type="submit"]'))`);
    check("未接入设置没有伪开关或伪保存按钮", feedbackHasControls === false);

    // ---------------------------------------------------------------- Mobile + responsive
    await setViewport(390, 844, true);
    await goto("/login");
    const mobileLogin = await evaluate(`({
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1,
      posterVisible: [...document.querySelectorAll("aside")].some((el) => el.getClientRects().length > 0),
      title: document.title
    })`);
    check("移动端登录页双栏改为单栏且不溢出", mobileLogin.title.includes("登录") && mobileLogin.posterVisible === false && mobileLogin.overflow === false, serialize(mobileLogin));
    await screenshot("08-login-mobile.png", { fullPage: false });

    await goto("/app");
    const mobileHome = await evaluate(`(() => {
      const aside = document.querySelector('aside[aria-label="主导航"]');
      const bottom = document.querySelector('nav[aria-label="移动端主导航"]');
      return {
        asideHidden: !aside || aside.getClientRects().length === 0 || getComputedStyle(aside).display === "none",
        bottomVisible: Boolean(bottom && bottom.getClientRects().length > 0),
        bottomItems: bottom ? bottom.querySelectorAll("li").length : 0,
        overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1,
        text: document.body.innerText
      };
    })()`);
    check("移动端使用底部导航而非压缩侧栏", mobileHome.asideHidden && mobileHome.bottomVisible && mobileHome.bottomItems === 5, serialize({ ...mobileHome, text: undefined }));
    check("移动端首页无横向溢出并保留空状态", mobileHome.overflow === false && mobileHome.text.includes("今天还没有安排"), `overflow=${mobileHome.overflow}`);
    metrics.homeMobile = { ...mobileHome, text: undefined };
    await screenshot("09-home-mobile.png", { fullPage: false });

    await click('nav[aria-label="移动端主导航"] button');
    await waitUntil(`Boolean(document.querySelector("dialog[open] h2")?.textContent.includes("全部功能"))`, { label: "mobile more sheet open" });
    const moreText = await evaluate(`document.querySelector("dialog[open]")?.innerText || ""`);
    check("移动端更多面板包含全部导航入口", moreText.includes("我的科目") && moreText.includes("财经分析") && moreText.includes("系统设置"), moreText.slice(0, 100));
    await screenshot("10-more-mobile.png", { fullPage: false });
    await click('dialog[open] button[aria-label="关闭弹窗"]');
    await sleep(250);
    check("移动端更多面板可关闭", !(await evaluate(`Boolean(document.querySelector("dialog[open]"))`)));

    await goto("/app/profile");
    const mobileProfileOverflow = await overflowInfo();
    check("移动端个人资料页无横向溢出", mobileProfileOverflow.overflow === false, serialize(mobileProfileOverflow));
    await screenshot("11-profile-mobile.png", { fullPage: false });
    await screenshot("profile-mobile-full", { directory: ARTIFACTS, fullPage: true });

    await goto("/app/settings/appearance");
    const mobileAppearanceOverflow = await overflowInfo();
    check("移动端外观设置页无横向溢出", mobileAppearanceOverflow.overflow === false, serialize(mobileAppearanceOverflow));
    await screenshot("12-appearance-mobile.png", { fullPage: false });

    await click('[data-testid="font-option-xl"]');
    await click('[data-testid="density-option-compact"]');
    await sleep(250);
    const mobileXlOverflow = await overflowInfo();
    check("移动端特大字号与紧凑密度仍无溢出", mobileXlOverflow.overflow === false, serialize(mobileXlOverflow));
    await screenshot("mobile-appearance-xl-compact", { directory: ARTIFACTS, fullPage: false });
    await clickButtonByText("恢复默认外观");
    await sleep(300);

    await goto("/app/questions");
    const mobilePlaceholderOverflow = await overflowInfo();
    check("移动端阶段说明页无横向溢出", mobilePlaceholderOverflow.overflow === false, serialize(mobilePlaceholderOverflow));

    await setViewport(360, 800, true);
    await goto("/app");
    const narrowOverflow = await overflowInfo();
    check("360px 窄屏首页仍无横向溢出", narrowOverflow.overflow === false, serialize(narrowOverflow));

    await setViewport(768, 1024, true);
    await goto("/app");
    const tabletOverflow = await overflowInfo();
    check("768px 平板视口无横向溢出", tabletOverflow.overflow === false, serialize(tabletOverflow));

    await setViewport(1280, 900, false);
    await goto("/app");
    const laptopOverflow = await overflowInfo();
    check("1280px 桌面视口无横向溢出", laptopOverflow.overflow === false, serialize(laptopOverflow));

    await setViewport(1440, 1000, false);
    await goto("/app");

    check("浏览器运行期间无控制台错误或未捕获异常", consoleErrors.length === 0, serialize(consoleErrors).slice(0, 1200));
  } finally {
    try {
      if (cdp) await cdp.send("Browser.close");
    } catch {
      // The browser may already be closing.
    }
    edge.kill();
    if (localPreview) localPreview.kill();
  }
}

const startedAt = new Date().toISOString();
let fatalError = null;
try {
  await main();
} catch (error) {
  fatalError = error instanceof Error ? error.stack || error.message : String(error);
  check("测试主流程执行完成", false, fatalError.split("\n")[0]);
  console.error("\nFATAL", fatalError);
} finally {
  const report = {
    startedAt,
    finishedAt: new Date().toISOString(),
    baseUrl: BASE,
    summary: { passed: results.filter((item) => item.pass).length, failed, consoleErrors: consoleErrors.length, consoleWarnings: consoleWarnings.length },
    checks: results,
    consoleErrors,
    consoleWarnings,
    metrics,
    screenshots,
    fatalError,
  };
  fs.writeFileSync(path.join(ROOT, "test-artifacts", "phase2-results.json"), JSON.stringify(report, null, 2));
  console.log(`\n${results.filter((item) => item.pass).length} passed, ${failed} failed, ${consoleErrors.length} console errors.`);
  if (consoleErrors.length) console.log("Console errors:", JSON.stringify(consoleErrors, null, 2));
  if (consoleWarnings.length) console.log("Console warnings:", JSON.stringify(consoleWarnings.slice(0, 10), null, 2));
  process.exitCode = failed > 0 || consoleErrors.length > 0 ? 1 : 0;
}
