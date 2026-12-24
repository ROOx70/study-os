import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BASE = process.env.STUDY_OS_WEB_URL || "http://127.0.0.1:4173";
const EDGE = process.env.STUDY_OS_BROWSER || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const DEBUG_PORT = Number(process.env.STUDY_OS_DEBUG_PORT || 9335);
const PROFILE_DIR = path.join(ROOT, "test-artifacts", "edge-profile-phase3");
const ARTIFACTS = path.join(ROOT, "test-artifacts", "phase3");
const SHOTS = path.join(ROOT, "docs", "screenshots", "phase3");
const AVATAR_FIXTURE = path.join(ROOT, "test-artifacts", "avatar-fixture.png");
const TEST_UPLOAD_DIR = path.join(ROOT, "var", "uploads-test");
const ENV_FILE = path.join(ROOT, "apps", "api", ".env");

const env = Object.fromEntries(
  fs
    .readFileSync(ENV_FILE, "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index), line.slice(index + 1)];
    }),
);
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || env.TEST_DATABASE_URL;
if (!TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL is missing");

const prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
let failed = 0;
let cdp;
let currentPath = "about:blank";
const consoleErrors = [];
const consoleWarnings = [];
const expectedNetworkNotices = [];
const screenshots = [];
const metrics = {};

function check(name, condition, detail = "") {
  const pass = Boolean(condition);
  if (!pass) failed += 1;
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` :: ${detail}` : ""}`);
  return pass;
}

function safe(value) {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

async function resetTestState() {
  await prisma.authToken.deleteMany();
  await prisma.userSession.deleteMany();
  await prisma.userProfile.deleteMany();
  await prisma.userPreferences.deleteMany();
  await prisma.uploadedFile.deleteMany();
  await prisma.user.deleteMany();
  await prisma.securityRateLimit.deleteMany();
  fs.rmSync(TEST_UPLOAD_DIR, { recursive: true, force: true });
  fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  fs.mkdirSync(SHOTS, { recursive: true });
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
        if (message.params.type === "error") consoleErrors.push({ path: currentPath, type: "console.error", text });
        if (message.params.type === "warning") consoleWarnings.push({ path: currentPath, type: "console.warn", text });
      }
      if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
        const entry = {
          path: currentPath,
          text: `${message.params.entry.text} ${message.params.entry.url || ""}`.trim(),
        };
        if (message.params.entry.source === "network" || entry.text.startsWith("Failed to load resource:")) {
          expectedNetworkNotices.push(entry);
        } else {
          consoleErrors.push({ ...entry, type: "log.error" });
        }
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
  throw new Error(`Timed out waiting for ${label}; last=${safe(lastValue)}`);
}

const loaderPhrases = ["正在翻到这一页", "正在打开入口", "正在确认登录状态", "正在打开你的学习空间", "正在整理你的学习空间"];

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
      return !${JSON.stringify(loaderPhrases)}.some((phrase) => text.includes(phrase));
    })()`,
    { timeout: 15000, label: `page ${route}` },
  );
  await sleep(250);
  await evaluate("window.scrollTo(0,0); true");
}

async function setViewport(width, height, mobile = false) {
  await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  await sleep(300);
}

async function screenshot(name, { directory = SHOTS, fullPage = false } = {}) {
  await sleep(350);
  const params = { format: "png", fromSurface: true, captureBeyondViewport: fullPage };
  if (fullPage) {
    const { cssContentSize } = await cdp.send("Page.getLayoutMetrics");
    params.clip = { x: 0, y: 0, width: Math.ceil(cssContentSize.width), height: Math.ceil(cssContentSize.height), scale: 1 };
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
  await sleep(100);
}

async function click(selector) {
  const clicked = await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.click();
    return true;
  })()`);
  if (!clicked) throw new Error(`Click target not found: ${selector}`);
  await sleep(180);
}

async function clickButtonByText(text, { within = "document" } = {}) {
  const clicked = await evaluate(`(() => {
    const root = ${within === "dialog" ? 'document.querySelector("dialog[open]")' : "document"};
    if (!root) return false;
    const normalize = (value) => value.replace(/\\s+/g, " ").trim();
    const el = [...root.querySelectorAll("button")].find(
      (item) => item.getClientRects().length > 0 && !item.disabled && normalize(item.textContent || "").includes(${JSON.stringify(text)}),
    );
    if (!el) return false;
    el.click();
    return true;
  })()`);
  if (!clicked) throw new Error(`Button not found by text: ${text}`);
  await sleep(200);
}

async function setFileInput(selector, filePath) {
  const documentNode = await cdp.send("DOM.getDocument", { depth: 0 });
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: documentNode.root.nodeId, selector });
  if (!nodeId) throw new Error(`File input not found: ${selector}`);
  await cdp.send("DOM.setFileInputFiles", { nodeId, files: [filePath] });
  await sleep(200);
}

async function pageRequest(pathname) {
  return evaluate(`fetch(${JSON.stringify(pathname)},{credentials:"include"}).then(async r=>({status:r.status,data:await r.json().catch(()=>null)}))`);
}

async function waitForServerPreferences(expected) {
  await waitUntil(
    `fetch("/api/v1/me",{credentials:"include"}).then(r=>r.ok?r.json():null).then(d=>${expected})`,
    { timeout: 12000, label: "server preferences updated" },
  );
}

function cookieJarFromResponse(response, jar) {
  for (const cookie of response.headers.getSetCookie?.() || []) {
    const [pair] = cookie.split(";");
    const index = pair.indexOf("=");
    const name = pair.slice(0, index);
    const value = pair.slice(index + 1);
    if (!value) jar.delete(name);
    else jar.set(name, value);
  }
}

function jarHeader(jar) {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

async function createExternalSession(identifier, password) {
  const jar = new Map();
  let response = await fetch(`${BASE}/api/v1/auth/csrf`, { headers: { Origin: BASE }, signal: AbortSignal.timeout(10_000) });
  cookieJarFromResponse(response, jar);
  const { csrfToken } = await response.json();
  response = await fetch(`${BASE}/api/v1/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: BASE,
      Cookie: jarHeader(jar),
      "X-CSRF-Token": csrfToken,
      "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
    },
    body: JSON.stringify({ identifier, password, rememberMe: false }),
    signal: AbortSignal.timeout(20_000),
  });
  cookieJarFromResponse(response, jar);
  if (response.status !== 200) throw new Error(`Could not create external session: HTTP ${response.status}`);
  return {
    cookieHeader: jarHeader(jar),
    async me() {
      const meResponse = await fetch(`${BASE}/api/v1/me`, { headers: { Cookie: jarHeader(jar) }, signal: AbortSignal.timeout(10_000) });
      return { status: meResponse.status };
    },
  };
}

async function main() {
  if (!fs.existsSync(AVATAR_FIXTURE)) throw new Error("Missing avatar fixture");
  await resetTestState();

  const loginCheck = await fetch(`${BASE}/login`, { signal: AbortSignal.timeout(5000) });
  if (!loginCheck.ok) throw new Error(`Preview server not available at ${BASE}`);
  if (!fs.existsSync(EDGE)) throw new Error(`Edge not found at ${EDGE}`);

  const edge = spawn(
    EDGE,
    [
      "--headless=new",
      "--no-sandbox",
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
    if (!target) throw new Error("No page target found");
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

    const account = {
      username: "zhixia",
      email: "zhixia@example.test",
      password: "StudyOS#2026",
      newPassword: "StudyOS#2027",
    };

    // --------------------------------------------------------- Route guard + register
    await goto("/app");
    await waitUntil(`location.pathname === "/login" && Boolean(document.querySelector("#login-identifier"))`, { label: "anonymous redirected to login" });
    const initialLoginText = await evaluate("document.body.innerText");
    check("未登录访问学习空间会跳转登录页", (await evaluate("location.pathname")) === "/login" && initialLoginText.includes("登录学习空间"), "");
    check("阶段 02 的界面预览文案和预览入口已移除", !initialLoginText.includes("界面预览") && !initialLoginText.includes("先进入界面预览") && !initialLoginText.includes("阶段 02"), "");
    await screenshotFitted("01-login.png");

    await goto("/register");
    await waitUntil(`Boolean(document.querySelector("#register-username"))`, { label: "register form" });
    const registerText = await evaluate("document.body.innerText");
    check("注册页如实说明当前邮件能力，不承诺已验证", registerText.includes("注册后会得到真实的个人学习空间") && registerText.includes("邮箱验证与通过邮箱找回密码暂不可用"), "");

    await clickButtonByText("创建我的学习空间");
    let alerts = await evaluate(`[...document.querySelectorAll("form [role='alert']")].map((el) => el.textContent)`);
    check("注册前端显示完整字段校验", alerts.length >= 4, safe(alerts));

    await setInput("#register-username", account.username);
    await setInput("#register-email", "bad-email");
    await setInput("#register-password", account.password);
    await setInput("#register-confirm", "differs");
    await clickButtonByText("创建我的学习空间");
    alerts = await evaluate(`[...document.querySelectorAll("form [role='alert']")].map((el) => el.textContent)`);
    check("注册校验邮箱格式与密码一致性", alerts.some((text) => text.includes("有效的邮箱")) && alerts.some((text) => text.includes("不一致")), safe(alerts));

    await setInput("#register-email", account.email);
    await setInput("#register-confirm", account.password);
    await clickButtonByText("创建我的学习空间");
    await waitUntil(`location.pathname === "/app" && document.body.innerText.includes("今天要做什么")`, { timeout: 15000, label: "registered and entered app" });
    const afterRegister = await evaluate(`({
      cookies: document.cookie,
      text: document.body.innerText,
      sidebarUser: [...document.querySelectorAll('aside[aria-label="主导航"] a')].map((el) => el.innerText).find((text) => text.includes("${account.username}")) || "",
      hasAvatar: Boolean(document.querySelector('header [role="img"]')),
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1
    })`);
    check("注册成功自动登录并进入真实学习空间", afterRegister.sidebarUser.includes(`@${account.username}`) && afterRegister.hasAvatar && afterRegister.overflow === false, safe({ sidebarUser: afterRegister.sidebarUser, hasAvatar: afterRegister.hasAvatar }));
    check("HttpOnly 会话令牌不出现在 document.cookie", !afterRegister.cookies.includes("studyos_session") && afterRegister.cookies.includes("studyos_csrf"), "");
    check("登录后的页面不再显示本机预览提示", !afterRegister.text.includes("界面预览") && !afterRegister.text.includes("仅本机预览") && !afterRegister.text.includes("阶段 02"), "");
    await evaluate(`(() => { const button = [...document.querySelectorAll('button[aria-label="关闭提示"]')].find((el) => el.getClientRects().length > 0); if (!button) return false; button.click(); return true; })()`);
    await sleep(250);
    await screenshotFitted("02-home-authenticated.png");

    await goto("/app");
    await waitUntil(`location.pathname === "/app" && document.body.innerText.includes("今天要做什么")`, { label: "session survives reload" });
    check("刷新后真实会话保持登录", (await evaluate("location.pathname")) === "/app" && (await evaluate("document.body.innerText")).includes(`@${account.username}`), "");

    // --------------------------------------------------------- Profile + avatar
    await goto("/app/profile");
    await waitUntil(`Boolean(document.querySelector("#profile-nickname"))`, { label: "profile form" });
    const profileInitial = await evaluate(`({ text: document.body.innerText, nickname: document.querySelector("#profile-nickname")?.value ?? null })`);
    check("真实账户资料页展示数据库中的初始资料", profileInitial.nickname === "" && profileInitial.text.includes("已保存至账户") && !profileInitial.text.includes("本机预览"), "");

    const profileFields = {
      "#profile-nickname": "知夏",
      "#profile-bio": "把每一天的一小步，走成自己的路。",
      "#profile-goal": "每天完成一节数学练习，周末复盘错题。",
      "#profile-exam-name": "2027 年职教高考",
      "#profile-exam-date": "2027-03-15",
      "#profile-timezone": "Asia/Shanghai",
    };
    for (const [selector, value] of Object.entries(profileFields)) await setInput(selector, value);
    await clickButtonByText("保存资料");
    await waitUntil(`document.body.innerText.includes("已保存至账户") && !document.body.innerText.includes("有未保存修改")`, { label: "profile saved state" });
    const savedProfile = await pageRequest("/api/v1/me");
    check(
      "个人资料保存到服务端数据库",
      savedProfile.status === 200 &&
        savedProfile.data.account.profile.nickname === "知夏" &&
        savedProfile.data.account.profile.examDate === "2027-03-15",
      safe(savedProfile.data?.account?.profile),
    );

    await clickButtonByText("更换头像");
    await waitUntil(`Boolean(document.querySelector("dialog[open]"))`, { label: "avatar dialog" });
    await setFileInput('dialog[open] input[type="file"]', AVATAR_FIXTURE);
    await waitUntil(`Boolean(document.querySelector("dialog[open] #avatar-zoom"))`, { timeout: 15000, label: "avatar crop ready" });
    await waitUntil(`(() => { const b = [...document.querySelectorAll("dialog[open] button")].find((el) => el.textContent.includes("保存头像")); return Boolean(b && !b.disabled); })()`, { timeout: 15000, label: "avatar crop computed" });
    await screenshot("avatar-crop-dialog", { directory: ARTIFACTS });
    await clickButtonByText("保存头像", { within: "dialog" });
    await waitUntil(`!document.querySelector("dialog[open]") && Boolean(document.querySelector('main img[alt="知夏的头像"]'))`, { timeout: 15000, label: "avatar uploaded and displayed" });
    const avatarAfterUpload = await pageRequest("/api/v1/me");
    check("头像通过真实上传接口保存到服务端", avatarAfterUpload.status === 200 && typeof avatarAfterUpload.data.account.profile.avatarUrl === "string" && avatarAfterUpload.data.account.profile.avatarUrl.startsWith("/api/v1/files/"), safe(avatarAfterUpload.data?.account?.profile?.avatarUrl));
    const avatarSrc = await evaluate(`document.querySelector('main img[alt="知夏的头像"]')?.getAttribute("src") || ""`);
    const avatarResponse = await evaluate(`fetch(${JSON.stringify(avatarSrc)},{credentials:"include"}).then(async r=>({status:r.status,type:r.headers.get("content-type"),bytes:(await r.arrayBuffer()).byteLength}))`);
    check("头像通过同源鉴权接口以 WebP 提供", avatarResponse.status === 200 && avatarResponse.type === "image/webp" && avatarResponse.bytes > 200, safe(avatarResponse));

    await goto("/app/profile");
    await waitUntil(`Boolean(document.querySelector('main img[alt="知夏的头像"]'))`, { label: "avatar after reload" });
    const afterProfileReload = await evaluate(`({ nickname: document.querySelector("#profile-nickname")?.value, examDate: document.querySelector("#profile-exam-date")?.value, text: document.body.innerText })`);
    check("刷新后头像和资料仍然来自账户", afterProfileReload.nickname === "知夏" && afterProfileReload.examDate === "2027-03-15" && afterProfileReload.text.includes("已保存至账户"), safe({ nickname: afterProfileReload.nickname, examDate: afterProfileReload.examDate }));
    await screenshotFitted("03-profile-account.png");

    await clickButtonByText("恢复默认");
    await waitUntil(`!document.querySelector('main img[alt="知夏的头像"]')`, { timeout: 12000, label: "avatar removed" });
    const avatarAfterDelete = await pageRequest("/api/v1/me");
    check("恢复默认头像会真实删除服务端头像记录", avatarAfterDelete.data.account.profile.avatarUrl === null, safe(avatarAfterDelete.data?.account?.profile));

    // --------------------------------------------------------- Preferences
    await goto("/app/settings/appearance");
    await waitUntil(`Boolean(document.querySelector('[data-testid="appearance-page"]'))`, { label: "appearance settings" });
    const appearanceInitial = await evaluate(`({ theme: document.documentElement.dataset.theme, font: document.documentElement.dataset.fontSize, density: document.documentElement.dataset.density })`);
    check("账户默认外观为浅色/标准/舒适", appearanceInitial.theme === "light" && appearanceInitial.font === "md" && appearanceInitial.density === "comfortable", safe(appearanceInitial));

    await click('[data-testid="theme-option-dark"]');
    await waitUntil(`document.documentElement.dataset.theme === "dark"`, { label: "dark mode applied" });
    await click('[data-testid="font-option-xl"]');
    await click('[data-testid="density-option-compact"]');
    await waitForServerPreferences(`d.account.preferences.theme==="dark" && d.account.preferences.fontSize==="xl" && d.account.preferences.density==="compact"`);
    await goto("/app/settings/appearance");
    const appearanceSaved = await evaluate(`({ theme: document.documentElement.dataset.theme, font: document.documentElement.dataset.fontSize, density: document.documentElement.dataset.density, active: [...document.querySelectorAll('[aria-pressed="true"]')].length })`);
    check("外观偏好保存到账户并在刷新后保持", appearanceSaved.theme === "dark" && appearanceSaved.font === "xl" && appearanceSaved.density === "compact", safe(appearanceSaved));
    await screenshotFitted("04-appearance-dark.png");

    await clickButtonByText("恢复默认外观");
    await waitForServerPreferences(`d.account.preferences.theme==="light" && d.account.preferences.fontSize==="md" && d.account.preferences.density==="comfortable"`);
    check("恢复默认外观会同步到账户", (await evaluate("document.documentElement.dataset.theme")) === "light", "");

    await goto("/app/settings/learning");
    await waitUntil(`Boolean(document.querySelector("#learning-default-subject"))`, { label: "learning settings" });
    await setInput("#learning-default-subject", "math");
    await clickButtonByText("60 分钟");
    await clickButtonByText("保存学习偏好");
    await waitForServerPreferences(`d.account.preferences.learning.defaultSubject==="math" && d.account.preferences.learning.dailyGoalMinutes===60`);
    await goto("/app/settings/learning");
    const savedLearning = await evaluate(`({ subject: document.querySelector("#learning-default-subject")?.value, goal: document.querySelector("#learning-daily-goal")?.value })`);
    check("学习偏好保存到账户并在刷新后保持", savedLearning.subject === "math" && savedLearning.goal === "60", safe(savedLearning));

    // --------------------------------------------------------- Sessions, change password, logout
    const external1 = await createExternalSession(account.username, account.password);
    await goto("/app/settings/account");
    await waitUntil(`document.querySelectorAll('[data-testid="session-item"]').length >= 2`, { label: "server sessions shown" });
    const accountPage = await evaluate(`({
      text: document.body.innerText,
      sessionCount: document.querySelectorAll('[data-testid="session-item"]').length,
      currentCount: [...document.querySelectorAll('[data-testid="session-item"]')].filter((el) => el.innerText.includes("当前设备")).length,
      hasResend: [...document.querySelectorAll("button")].some((el) => el.textContent.includes("重新发送验证邮件")),
      overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1
    })`);
    check("账户与安全页展示真实账户信息和登录会话", accountPage.sessionCount === 2 && accountPage.currentCount === 1 && accountPage.text.includes(account.username) && accountPage.text.includes(account.email) && accountPage.overflow === false, safe({ ...accountPage, text: undefined }));
    check("未配置 SMTP 时不显示可发送验证邮件的按钮", accountPage.hasResend === false && accountPage.text.includes("邮件服务尚未配置"), "");
    await screenshotFitted("05-account-security.png");

    const openedRevoke = await evaluate(`(() => {
      const item = [...document.querySelectorAll('[data-testid="session-item"]')].find((el) => !el.innerText.includes("当前设备"));
      const button = item ? [...item.querySelectorAll("button")].find((el) => el.textContent.includes("退出此会话")) : null;
      if (!button) return false;
      button.click();
      return true;
    })()`);
    if (!openedRevoke) throw new Error("Could not open revoke-session confirmation");
    await waitUntil(`Boolean(document.querySelector("dialog[open]")?.textContent.includes("退出这个登录会话"))`, { label: "revoke confirm dialog" });
    await clickButtonByText("确认退出", { within: "dialog" });
    await waitUntil(`!document.querySelector("dialog[open]") && document.querySelectorAll('[data-testid="session-item"]').length === 1`, { timeout: 12000, label: "session revoked in UI" });
    check("在界面确认后其他设备会话被真实撤销", (await external1.me()).status === 401, "");

    const external2 = await createExternalSession(account.username, account.password);
    await setInput("#account-current-password", "WrongCurrent#1");
    await setInput("#account-new-password", account.newPassword);
    await setInput("#account-confirm-password", account.newPassword);
    await clickButtonByText("更新密码");
    await waitUntil(`document.body.innerText.includes("当前密码不正确")`, { label: "wrong current password message" });
    check("修改密码时服务端拒绝错误的当前密码", (await external2.me()).status === 200 && (await evaluate("location.pathname")) === "/app/settings/account", "");

    await setInput("#account-current-password", account.password);
    await clickButtonByText("更新密码");
    await waitUntil(`document.body.innerText.includes("密码已更新")`, { timeout: 15000, label: "password changed" });
    check("界面修改密码成功提示并撤销其他会话", (await external2.me()).status === 401 && (await pageRequest("/api/v1/me")).status === 200, "");
    const afterPasswordChange = await evaluate(`document.body.innerText`);
    check("修改密码成功提示说明已退出其他会话", afterPasswordChange.includes("密码已更新，并已退出其他 1 个登录会话"), "");

    await click('button[aria-label="打开用户菜单"]');
    await clickButtonByText("退出登录");
    await waitUntil(`location.pathname === "/login" && Boolean(document.querySelector("#login-identifier"))`, { timeout: 12000, label: "logged out via menu" });
    check("通过用户菜单退出登录并回到登录页", (await pageRequest("/api/v1/me")).status === 401, "");

    await goto("/app");
    await waitUntil(`location.pathname === "/login" && Boolean(document.querySelector("#login-identifier"))`, { label: "protected route after logout" });
    check("退出后再访问学习空间仍被登录守卫拦截", (await evaluate("location.pathname")) === "/login", "");

    await setInput("#login-identifier", account.email);
    await setInput("#login-password", account.password);
    await clickButtonByText("登录学习空间");
    await waitUntil(`document.body.innerText.includes("用户名、邮箱或密码不正确")`, { label: "old password rejected" });
    check("修改密码后旧密码登录失败且不进入应用", (await evaluate("location.pathname")) === "/login", "");
    await setInput("#login-password", account.newPassword);
    await clickButtonByText("登录学习空间");
    await waitUntil(`location.pathname === "/app" && document.body.innerText.includes("今天要做什么")`, { timeout: 15000, label: "logged in with new password" });
    check("新密码登录成功并恢复真实会话", (await evaluate("document.body.innerText")).includes("知夏"), "");

    // --------------------------------------------------------- Mobile after real login
    await setViewport(390, 844, true);
    await goto("/app");
    const mobileHome = await evaluate(`(() => {
      const aside = document.querySelector('aside[aria-label="主导航"]');
      const bottom = document.querySelector('nav[aria-label="移动端主导航"]');
      return {
        asideHidden: !aside || aside.getClientRects().length === 0 || getComputedStyle(aside).display === "none",
        bottomVisible: Boolean(bottom && bottom.getClientRects().length > 0),
        overflow: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1,
        text: document.body.innerText
      };
    })()`);
    check("真实登录后的移动端首页布局正常且不溢出", mobileHome.asideHidden && mobileHome.bottomVisible && mobileHome.overflow === false && mobileHome.text.includes("知夏") && mobileHome.text.includes("2027 年职教高考"), safe({ ...mobileHome, text: undefined }));
    await screenshot("06-home-mobile.png");

    await goto("/app/settings/account");
    await waitUntil(`document.querySelectorAll('[data-testid="session-item"]').length >= 1`, { label: "mobile account sessions" });
    const mobileAccountOverflow = await evaluate(`Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) > window.innerWidth + 1`);
    check("移动端账户与安全页无横向溢出", mobileAccountOverflow === false, "");
    await screenshot("07-account-security-mobile.png");
    await setViewport(1440, 1000, false);

    await goto("/app/settings/account");
    await waitUntil(`document.querySelectorAll('[data-testid="session-item"]').length >= 1`, { label: "desktop account sessions before logout all" });
    const external3 = await createExternalSession(account.username, account.newPassword);
    await click('[data-testid="logout-all-button"]');
    await waitUntil(`Boolean(document.querySelector("dialog[open]")?.textContent.includes("退出所有设备"))`, { label: "logout-all dialog" });
    await clickButtonByText("确认退出所有设备", { within: "dialog" });
    await waitUntil(`location.pathname === "/login" && Boolean(document.querySelector("#login-identifier"))`, { timeout: 15000, label: "logout all redirected to login" });
    check("退出所有设备撤销当前与其他设备的全部会话", (await external3.me()).status === 401 && (await pageRequest("/api/v1/me")).status === 401, "");

    await goto("/app");
    await waitUntil(`location.pathname === "/login" && Boolean(document.querySelector("#login-identifier"))`, { label: "logged out after logout all" });
    check("退出所有设备后访问 /app 会回到登录页", (await evaluate("location.pathname")) === "/login", "");

    // --------------------------------------------------------- Honest unavailable flows
    await goto("/forgot-password");
    const forgot = await evaluate(`({ text: document.body.innerText, submitButtons: document.querySelectorAll("form button[type=submit]").length })`);
    check("未配置 SMTP 时忘记密码页明确不可用且没有假发送按钮", forgot.text.includes("邮件重置暂未启用") && forgot.text.includes("不会提供一个看似可用却发送不了邮件的按钮") && forgot.submitButtons === 0, safe({ submitButtons: forgot.submitButtons }));

    await goto("/reset-password");
    check("缺少令牌的重置密码页说明链接不完整", (await evaluate("document.body.innerText")).includes("重置链接不完整") && (await evaluate(`document.querySelectorAll("form button[type=submit]").length`)) === 0, "");
    await goto("/verify-email");
    await waitUntil(`document.body.innerText.includes("验证链接不完整")`, { label: "missing verify token message" });
    check("缺少令牌的邮箱验证页说明链接不完整且不会伪装成功", !(await evaluate("document.body.innerText")).includes("邮箱已验证"), "");

    await goto("/login");
    check("浏览器没有未捕获 JavaScript 异常或脚本 console.error", consoleErrors.length === 0, safe(consoleErrors).slice(0, 1400));
    check(
      "仅出现预期登录校验产生的 400/401 网络日志",
      expectedNetworkNotices.every((entry) => /\(Bad Request\)|\(Unauthorized\)/.test(entry.text)),
      `count=${expectedNetworkNotices.length}`,
    );
  } finally {
    try {
      if (cdp) await cdp.send("Browser.close");
    } catch {
      // Browser may already be closing.
    }
    edge.kill();
  }
}

const startedAt = new Date().toISOString();
let fatalError = null;
try {
  await main();
} catch (error) {
  fatalError = error instanceof Error ? error.stack || error.message : String(error);
  check("阶段 03 UI 验收主流程执行完成", false, (error instanceof Error ? error.message : String(error)).slice(0, 220));
  console.error("\nFATAL", fatalError);
} finally {
  const passed = results.filter((item) => item.pass).length;
  const report = {
    startedAt,
    finishedAt: new Date().toISOString(),
    baseUrl: BASE,
    summary: {
      passed,
      failed,
      consoleErrors: consoleErrors.length,
      consoleWarnings: consoleWarnings.length,
      expectedNetworkNotices: expectedNetworkNotices.length,
    },
    checks: results,
    consoleErrors,
    consoleWarnings,
    expectedNetworkNotices,
    metrics,
    screenshots,
    fatalError,
  };
  fs.writeFileSync(path.join(ROOT, "test-artifacts", "phase3-ui-results.json"), JSON.stringify(report, null, 2));
  console.log(`\n${passed} passed, ${failed} failed, ${consoleErrors.length} console errors, ${expectedNetworkNotices.length} expected network notices.`);
  if (consoleErrors.length) console.log("Console errors:", safe(consoleErrors).slice(0, 2000));
  if (consoleWarnings.length) console.log("Console warnings:", safe(consoleWarnings.slice(0, 6)));
  await prisma.$disconnect().catch(() => undefined);
  process.exitCode = failed > 0 || consoleErrors.length > 0 ? 1 : 0;
}
