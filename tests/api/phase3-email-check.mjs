import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const API = process.env.STUDY_OS_SMTP_API_URL || "http://127.0.0.1:3200";
const REQUIRED_API = process.env.STUDY_OS_REQUIRED_EMAIL_API_URL || "http://127.0.0.1:3201";
const ORIGIN = "http://127.0.0.1:4173";
const CAPTURE_FILE = process.env.SMTP_CAPTURE_FILE || path.join(ROOT, "test-artifacts", "smtp-captured.jsonl");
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

const results = [];
let failed = 0;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function check(name, condition, detail = "") {
  const pass = Boolean(condition);
  if (!pass) failed += 1;
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` :: ${detail}` : ""}`);
  return pass;
}

function safe(value) {
  return typeof value === "string" ? value : JSON.stringify(value);
}

function readMails() {
  if (!fs.existsSync(CAPTURE_FILE)) return [];
  return fs
    .readFileSync(CAPTURE_FILE, "utf8")
    .split(/\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function decodeQuotedPrintable(raw) {
  return raw
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-Fa-f]{2})/g, (_match, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

async function waitForMail(predicate, { timeout = 15000, label = "captured email" } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const mail = readMails().find((item) => predicate(item, decodeQuotedPrintable(item.raw)));
    if (mail) return mail;
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function extractLinkToken(mail, route, tokenPattern) {
  const text = decodeQuotedPrintable(mail.raw);
  const expression = new RegExp(`https?://[^\\s"'<>]+/${route}#token=([A-Za-z0-9_-]+)`);
  const match = expression.exec(text);
  if (!match) return null;
  if (!tokenPattern.test(match[1])) return null;
  return { link: match[0], token: match[1] };
}

class ApiClient {
  constructor(base, name) {
    this.base = base;
    this.name = name;
    this.cookies = new Map();
    this.csrf = null;
  }

  store(response) {
    for (const cookie of response.headers.getSetCookie?.() || []) {
      const [pair] = cookie.split(";");
      const index = pair.indexOf("=");
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (!value) this.cookies.delete(name);
      else {
        this.cookies.set(name, value);
        if (name === "studyos_csrf") this.csrf = value;
      }
    }
  }

  async ensureCsrf() {
    if (this.csrf) return;
    const response = await fetch(`${this.base}/api/v1/auth/csrf`, { headers: { Origin: ORIGIN } });
    this.store(response);
    this.csrf = (await response.json()).csrfToken;
  }

  async request(method, pathname, json) {
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) await this.ensureCsrf();
    const headers = { Origin: ORIGIN };
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    if (cookie) headers.Cookie = cookie;
    if (this.csrf) headers["X-CSRF-Token"] = this.csrf;
    if (json !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(`${this.base}${pathname}`, {
      method,
      headers,
      body: json !== undefined ? JSON.stringify(json) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    this.store(response);
    let data = null;
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) data = await response.json();
    return { status: response.status, data, response };
  }

  hasSessionCookie() {
    return this.cookies.has("studyos_session");
  }
}

async function resetDatabase() {
  await prisma.authToken.deleteMany();
  await prisma.userSession.deleteMany();
  await prisma.userProfile.deleteMany();
  await prisma.userPreferences.deleteMany();
  await prisma.uploadedFile.deleteMany();
  await prisma.user.deleteMany();
  await prisma.securityRateLimit.deleteMany();
}

async function checkCapabilities(client, label, expectedReset) {
  const response = await client.request("GET", "/api/v1/auth/capabilities");
  check(
    `${label}：配置 SMTP 后能力接口如实报告邮件可用`,
    response.status === 200 &&
      response.data.capabilities.emailDeliveryAvailable === true &&
      response.data.capabilities.passwordResetAvailable === expectedReset,
    safe(response.data),
  );
}

async function main() {
  for (const url of [API, REQUIRED_API]) {
    const health = await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(5000) });
    if (health.status !== 200) throw new Error(`Email test API not ready at ${url}`);
  }

  await resetDatabase();
  fs.writeFileSync(CAPTURE_FILE, "", "utf8");

  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const basePassword = "MailFlow#2026";
  const newPassword = "MailFlow#2027";
  const account = {
    username: `mail_${suffix}`,
    email: `mail.${suffix}@example.test`,
    password: basePassword,
  };

  const client = new ApiClient(API, "mail-client");
  await checkCapabilities(client, "可选邮箱验证", true);

  const register = await client.request("POST", "/api/v1/auth/register", {
    username: account.username,
    email: account.email,
    password: account.password,
    confirmPassword: account.password,
  });
  check(
    "配置 SMTP 时注册会真实发送验证邮件并自动登录",
    register.status === 201 &&
      register.data.verificationEmailSent === true &&
      register.data.requiresEmailVerification === false &&
      register.data.account?.user?.emailVerified === false &&
      client.hasSessionCookie(),
    safe({ status: register.status, verificationEmailSent: register.data?.verificationEmailSent, requiresEmailVerification: register.data?.requiresEmailVerification }),
  );

  const verifyMail = await waitForMail(
    (mail, decoded) => mail.to.some((recipient) => recipient.includes(account.email)) && decoded.includes("/verify-email#token="),
    { label: "verification email" },
  );
  const verifyToken = extractLinkToken(verifyMail, "verify-email", /^[A-Za-z0-9_-]{20,}$/);
  check(
    "验证邮件包含有效的一次性令牌，且令牌只在 URL 片段中而不进入服务器访问日志",
    Boolean(verifyToken?.token) && verifyToken.link.includes("/verify-email#token=") && !verifyToken.link.includes("?token="),
    verifyToken ? `${verifyToken.link.split("#token=")[0]}#token=<redacted>` : "missing",
  );
  check("验证邮件来自配置的发件地址且正文含 24 小时有效期", verifyMail.from.includes("no-reply@study-os.test") && decodeQuotedPrintable(verifyMail.raw).includes("24"), `from=${verifyMail.from}`);

  const verifyResult = await client.request("POST", "/api/v1/auth/verify-email", { token: verifyToken?.token });
  const meVerified = await client.request("GET", "/api/v1/me");
  const verifyReplay = await client.request("POST", "/api/v1/auth/verify-email", { token: verifyToken?.token });
  check(
    "邮件验证令牌可把邮箱标记为已验证且不能重放",
    verifyResult.status === 200 && meVerified.data.account.user.emailVerified === true && verifyReplay.status === 400 && verifyReplay.data.error.code === "EMAIL_TOKEN_INVALID",
    safe({ verify: verifyResult.status, emailVerified: meVerified.data?.account?.user?.emailVerified, replay: verifyReplay.status }),
  );
  const resendVerified = await client.request("POST", "/api/v1/auth/resend-verification");
  check("已验证邮箱不会重复发送验证邮件", resendVerified.status === 400 && resendVerified.data.error.code === "EMAIL_ALREADY_VERIFIED", safe({ status: resendVerified.status, code: resendVerified.data?.error?.code }));

  const mailCountBeforeUnknown = readMails().length;
  const unknown = await client.request("POST", "/api/v1/auth/forgot-password", { email: `missing.${suffix}@example.test` });
  await sleep(500);
  check(
    "找回密码对不存在的邮箱保持统一响应且不发送邮件",
    unknown.status === 202 && unknown.data.accepted === true && readMails().length === mailCountBeforeUnknown,
    safe({ status: unknown.status, accepted: unknown.data?.accepted, newMails: readMails().length - mailCountBeforeUnknown }),
  );

  const forgot = await client.request("POST", "/api/v1/auth/forgot-password", { email: account.email });
  check("已注册邮箱的找回密码请求被接受", forgot.status === 202 && forgot.data.accepted === true, safe({ status: forgot.status, accepted: forgot.data?.accepted }));
  const resetMail = await waitForMail(
    (mail, decoded) => mail.to.some((recipient) => recipient.includes(account.email)) && decoded.includes("/reset-password#token="),
    { label: "password reset email" },
  );
  const resetToken = extractLinkToken(resetMail, "reset-password", /^[A-Za-z0-9_-]{20,}$/);
  const resetText = decodeQuotedPrintable(resetMail.raw);
  check(
    "重置邮件包含限时链接并使用 URL 片段承载令牌",
    Boolean(resetToken?.token) && resetToken.link.includes("/reset-password#token=") && !resetToken.link.includes("?token=") && resetText.includes("30"),
    resetToken ? `${resetToken.link.split("#token=")[0]}#token=<redacted>` : "missing",
  );

  const mismatch = await client.request("POST", "/api/v1/auth/reset-password", {
    token: resetToken?.token,
    newPassword,
    confirmNewPassword: `${newPassword}-different`,
  });
  check("重置密码仍需通过服务端一致性校验", mismatch.status === 400 && Boolean(mismatch.data.error.fieldErrors?.confirmNewPassword), safe({ status: mismatch.status, code: mismatch.data?.error?.code }));

  const reset = await client.request("POST", "/api/v1/auth/reset-password", {
    token: resetToken?.token,
    newPassword,
    confirmNewPassword: newPassword,
  });
  const afterReset = await client.request("GET", "/api/v1/me");
  const replayReset = await client.request("POST", "/api/v1/auth/reset-password", {
    token: resetToken?.token,
    newPassword: "MailFlow#2028",
    confirmNewPassword: "MailFlow#2028",
  });
  check(
    "邮件重置成功后令牌不能重放且旧登录会话全部失效",
    reset.status === 200 && afterReset.status === 401 && replayReset.status === 400 && replayReset.data.error.code === "RESET_TOKEN_INVALID",
    safe({ reset: reset.status, oldSession: afterReset.status, replay: replayReset.status }),
  );

  const oldLogin = await new ApiClient(API, "old-pass").request("POST", "/api/v1/auth/login", {
    identifier: account.email,
    password: account.password,
    rememberMe: false,
  });
  const newLoginClient = new ApiClient(API, "new-pass");
  const newLogin = await newLoginClient.request("POST", "/api/v1/auth/login", {
    identifier: account.username,
    password: newPassword,
    rememberMe: false,
  });
  check("邮件重置后旧密码失效、新密码可登录", oldLogin.status === 401 && newLogin.status === 200 && newLoginClient.hasSessionCookie(), safe({ oldPassword: oldLogin.status, newPassword: newLogin.status }));

  // ---------------------------------------------------- Required verification mode
  const requiredClient = new ApiClient(REQUIRED_API, "required-client");
  const requiredCapabilities = await requiredClient.request("GET", "/api/v1/auth/capabilities");
  check("强制邮箱验证模式下能力接口如实声明", requiredCapabilities.data.capabilities.emailVerificationRequired === true && requiredCapabilities.data.capabilities.emailDeliveryAvailable === true, safe(requiredCapabilities.data));

  const requiredAccount = {
    username: `mailreq_${suffix}`.slice(0, 20),
    email: `mailreq.${suffix}@example.test`,
    password: "MailRequired#2026",
  };
  const requiredRegister = await requiredClient.request("POST", "/api/v1/auth/register", {
    username: requiredAccount.username,
    email: requiredAccount.email,
    password: requiredAccount.password,
    confirmPassword: requiredAccount.password,
  });
  check(
    "强制验证模式下注册先创建未验证账户且不自动登录",
    requiredRegister.status === 201 &&
      requiredRegister.data.account === null &&
      requiredRegister.data.requiresEmailVerification === true &&
      requiredRegister.data.verificationEmailSent === true &&
      !requiredClient.hasSessionCookie(),
    safe({ status: requiredRegister.status, requiresEmailVerification: requiredRegister.data?.requiresEmailVerification, emailSent: requiredRegister.data?.verificationEmailSent }),
  );
  const requiredMail = await waitForMail(
    (mail, decoded) => mail.to.some((recipient) => recipient.includes(requiredAccount.email)) && decoded.includes("/verify-email#token="),
    { label: "required-mode verification email" },
  );
  const requiredToken = extractLinkToken(requiredMail, "verify-email", /^[A-Za-z0-9_-]{20,}$/);
  const blockedLogin = await requiredClient.request("POST", "/api/v1/auth/login", {
    identifier: requiredAccount.email,
    password: requiredAccount.password,
    rememberMe: false,
  });
  check("未验证邮箱在强制模式下不能登录", blockedLogin.status === 403 && blockedLogin.data.error.code === "EMAIL_NOT_VERIFIED" && !requiredClient.hasSessionCookie(), safe({ status: blockedLogin.status, code: blockedLogin.data?.error?.code }));

  const verifiedRequired = await requiredClient.request("POST", "/api/v1/auth/verify-email", { token: requiredToken?.token });
  const loginAfterVerify = await requiredClient.request("POST", "/api/v1/auth/login", {
    identifier: requiredAccount.email,
    password: requiredAccount.password,
    rememberMe: false,
  });
  check("完成邮件验证后可以在强制模式下登录", verifiedRequired.status === 200 && loginAfterVerify.status === 200 && requiredClient.hasSessionCookie(), safe({ verified: verifiedRequired.status, login: loginAfterVerify.status }));
}

const startedAt = new Date().toISOString();
let fatalError = null;
try {
  await main();
} catch (error) {
  fatalError = error instanceof Error ? error.stack || error.message : String(error);
  check("阶段 03 邮件流程测试主流程执行完成", false, (error instanceof Error ? error.message : String(error)).slice(0, 220));
  console.error("\nFATAL", fatalError);
} finally {
  const passed = results.filter((item) => item.pass).length;
  const report = {
    startedAt,
    finishedAt: new Date().toISOString(),
    api: API,
    requiredApi: REQUIRED_API,
    summary: { passed, failed },
    checks: results,
    fatalError,
  };
  fs.writeFileSync(path.join(ROOT, "test-artifacts", "phase3-email-results.json"), JSON.stringify(report, null, 2));
  console.log(`\n${passed} passed, ${failed} failed.`);
  await prisma.$disconnect().catch(() => undefined);
  process.exitCode = failed > 0 ? 1 : 0;
}
