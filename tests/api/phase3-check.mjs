import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const API = process.env.STUDY_OS_API_URL || "http://127.0.0.1:3100";
const ORIGIN = "http://127.0.0.1:4173";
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
const TEST_UPLOAD_DIR = path.join(ROOT, "var", "uploads-test");
const AVATAR_FIXTURE = path.join(ROOT, "test-artifacts", "avatar-fixture.png");
const INVALID_FIXTURE = path.join(ROOT, "test-artifacts", "not-an-image.txt");

if (!TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL is missing");
if (!env.TOKEN_PEPPER) throw new Error("TOKEN_PEPPER is missing from apps/api/.env");

const prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
const results = [];
let failed = 0;
const unexpectedServerErrors = [];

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

function errorSummary(result) {
  return {
    status: result.status,
    code: result.data?.error?.code,
    message: result.data?.error?.message,
    fields: result.data?.error?.fieldErrors ? Object.keys(result.data.error.fieldErrors) : undefined,
  };
}

function hashResetToken(rawToken) {
  return crypto.createHmac("sha256", env.TOKEN_PEPPER).update(rawToken, "utf8").digest("hex");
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
}

class ApiClient {
  constructor(name) {
    this.name = name;
    this.cookies = new Map();
    this.csrf = null;
    this.last = null;
    this.lastSetCookies = [];
  }

  cookieHeader() {
    return [...this.cookies.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
  }

  storeCookies(response) {
    for (const cookie of response.headers.getSetCookie?.() || []) {
      const [pair, ...attributes] = cookie.split(";");
      const index = pair.indexOf("=");
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      const expired = attributes.some((attribute) => /^\s*max-age=0\s*$/i.test(attribute));
      if (!value || expired) this.cookies.delete(name);
      else {
        this.cookies.set(name, value);
        if (name === "studyos_csrf") this.csrf = value;
      }
    }
  }

  async ensureCsrf() {
    if (this.csrf) return;
    const response = await fetch(`${API}/api/v1/auth/csrf`, {
      headers: { Origin: ORIGIN },
      signal: AbortSignal.timeout(10_000),
    });
    this.storeCookies(response);
    const data = await response.json();
    if (!response.ok || typeof data.csrfToken !== "string") throw new Error("Could not obtain CSRF token");
    this.csrf = data.csrfToken;
  }

  async request(method, pathname, { json, form, csrf = true, origin = ORIGIN } = {}) {
    if (csrf && !["GET", "HEAD", "OPTIONS"].includes(method)) await this.ensureCsrf();
    const headers = {};
    if (origin !== null) headers.Origin = origin;
    const cookie = this.cookieHeader();
    if (cookie) headers.Cookie = cookie;
    if (csrf && this.csrf) headers["X-CSRF-Token"] = this.csrf;
    let body;
    if (json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(json);
    } else if (form !== undefined) {
      body = form;
    }

    const response = await fetch(`${API}${pathname}`, {
      method,
      headers,
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
    });
    this.last = response;
    this.lastSetCookies = response.headers.getSetCookie?.() || [];
    this.storeCookies(response);
    const contentType = response.headers.get("content-type") || "";
    let data = null;
    if (contentType.includes("application/json")) data = await response.json();
    else if (response.status !== 304) data = Buffer.from(await response.arrayBuffer());
    if (response.status >= 500 && data?.error?.code !== "EMAIL_NOT_CONFIGURED") {
      unexpectedServerErrors.push({ method, path: pathname, status: response.status, code: data?.error?.code });
    }
    return { status: response.status, data, response };
  }

  async ensureLoggedIn(identifier, password) {
    const me = await this.request("GET", "/api/v1/me");
    if (me.status === 200) return me.data.account;
    const login = await this.request("POST", "/api/v1/auth/login", { json: { identifier, password, rememberMe: false } });
    if (login.status !== 200) throw new Error(`${this.name} login failed: ${safe(errorSummary(login))}`);
    return login.data.account;
  }
}

async function main() {
  if (!fs.existsSync(AVATAR_FIXTURE) || !fs.existsSync(INVALID_FIXTURE)) {
    throw new Error("Missing avatar fixtures under test-artifacts/");
  }

  const health = await fetch(`${API}/healthz`, { signal: AbortSignal.timeout(5000) });
  const healthData = await health.json();
  check("测试 API 与隔离测试库已就绪", health.status === 200 && healthData.status === "ok", safe(healthData));

  await resetTestState();

  const suffix = Date.now().toString(36) + crypto.randomBytes(2).toString("hex");
  const accountA = { username: `Phase3A_${suffix}`, email: `phase3.a.${suffix}@example.test`, password: "StudyOS#2026" };
  const accountB = { username: `Phase3B_${suffix}`, email: `phase3.b.${suffix}@example.test`, password: "StudyOS#2026" };
  const newPasswordA = "StudyOS#2027";
  const newPasswordB = "StudyOS#2028";

  // ------------------------------------------------------------ CSRF and validation
  const rawClient = new ApiClient("raw");
  const capabilities = await rawClient.request("GET", "/api/v1/auth/capabilities");
  check(
    "未配置 SMTP 时能力接口如实报告不可用",
    capabilities.status === 200 &&
      capabilities.data.capabilities.emailDeliveryAvailable === false &&
      capabilities.data.capabilities.passwordResetAvailable === false &&
      capabilities.data.capabilities.emailVerificationRequired === false,
    safe(capabilities.data),
  );
  const csrfResponse = await rawClient.request("GET", "/api/v1/auth/csrf");
  check("CSRF 接口签发令牌与同站 Cookie", csrfResponse.status === 200 && typeof csrfResponse.data.csrfToken === "string" && rawClient.cookies.has("studyos_csrf"), `tokenLength=${csrfResponse.data?.csrfToken?.length || 0}`);
  check("CSRF Cookie 非 HttpOnly 且 SameSite=Lax", rawClient.lastSetCookies.some((cookie) => cookie.startsWith("studyos_csrf=") && /SameSite=Lax/i.test(cookie) && !/HttpOnly/i.test(cookie)), "");

  const unauth = await rawClient.request("GET", "/api/v1/me");
  check("未登录无法访问私人账户接口", unauth.status === 401 && unauth.data.error.code === "AUTH_REQUIRED", safe(errorSummary(unauth)));

  const noCsrf = await new ApiClient("no-csrf").request("POST", "/api/v1/auth/login", {
    json: { identifier: accountA.email, password: accountA.password },
    csrf: false,
  });
  check("缺少 CSRF 令牌的写请求被拒绝", noCsrf.status === 403 && noCsrf.data.error.code === "CSRF_FAILED", safe(errorSummary(noCsrf)));

  const evilOriginClient = new ApiClient("evil-origin");
  await evilOriginClient.ensureCsrf();
  const evilOrigin = await evilOriginClient.request("POST", "/api/v1/auth/login", {
    json: { identifier: accountA.email, password: accountA.password },
    origin: "https://evil.example",
  });
  check("非允许来源的写请求被拒绝", evilOrigin.status === 403 && evilOrigin.data.error.code === "CSRF_ORIGIN", safe(errorSummary(evilOrigin)));

  const validationClient = new ApiClient("validation");
  const missingFields = await validationClient.request("POST", "/api/v1/auth/register", { json: {} });
  check(
    "注册接口在服务端校验所有必填字段",
    missingFields.status === 400 &&
      missingFields.data.error.code === "VALIDATION_ERROR" &&
      ["username", "email", "password", "confirmPassword"].every((field) => field in missingFields.data.error.fieldErrors),
    safe(errorSummary(missingFields)),
  );

  const weak = await validationClient.request("POST", "/api/v1/auth/register", {
    json: { username: "valid_user", email: "valid@example.test", password: "short", confirmPassword: "different" },
  });
  check(
    "注册接口独立校验密码强度和两次密码一致性",
    weak.status === 400 &&
      weak.data.error.fieldErrors?.password?.includes("至少") &&
      weak.data.error.fieldErrors?.confirmPassword?.includes("不一致"),
    safe(errorSummary(weak)),
  );

  // ------------------------------------------------------------ Registration
  const clientA = new ApiClient("A");
  const registerA = await clientA.request("POST", "/api/v1/auth/register", {
    json: { ...accountA, confirmPassword: accountA.password },
  });
  check(
    "真实注册成功并自动建立会话",
    registerA.status === 201 &&
      registerA.data.account?.user?.username === accountA.username &&
      registerA.data.account?.user?.email === accountA.email &&
      registerA.data.verificationEmailSent === false &&
      clientA.cookies.has("studyos_session"),
    safe({ status: registerA.status, user: registerA.data?.account?.user, emailSent: registerA.data?.verificationEmailSent }),
  );
  const idA = registerA.data.account?.user?.id;
  check("注册响应不泄露密码哈希或会话令牌", !JSON.stringify(registerA.data).includes("passwordHash") && !JSON.stringify(registerA.data).includes("tokenHash") && !JSON.stringify(registerA.data).includes(clientA.cookies.get("studyos_session") || "never-match"), "");

  const sessionCookieA = clientA.lastSetCookies.find((cookie) => cookie.startsWith("studyos_session=")) || "";
  check("会话 Cookie 使用 HttpOnly、SameSite=Lax 与 Path=/", /HttpOnly/i.test(sessionCookieA) && /SameSite=Lax/i.test(sessionCookieA) && /Path=\//i.test(sessionCookieA), "");
  check("安全响应头生效且隐藏 X-Powered-By", registerA.response.headers.get("x-content-type-options") === "nosniff" && registerA.response.headers.get("referrer-policy") !== null && !registerA.response.headers.has("x-powered-by"), "");

  const passwordRecordA = await prisma.user.findUnique({ where: { id: idA }, select: { passwordHash: true } });
  check("数据库只保存 Argon2id 密码哈希", passwordRecordA?.passwordHash?.startsWith("$argon2id$") === true && passwordRecordA.passwordHash !== accountA.password, passwordRecordA?.passwordHash?.slice(0, 12));

  const duplicateUsername = await new ApiClient("dup-name").request("POST", "/api/v1/auth/register", {
    json: { username: accountA.username.toLowerCase(), email: `other.${suffix}@example.test`, password: "OtherPass#2026", confirmPassword: "OtherPass#2026" },
  });
  check("用户名按大小写不敏感保持唯一并返回字段提示", duplicateUsername.status === 409 && duplicateUsername.data.error.fieldErrors?.username && !duplicateUsername.data.error.fieldErrors?.email, safe(errorSummary(duplicateUsername)));
  const duplicateEmail = await new ApiClient("dup-email").request("POST", "/api/v1/auth/register", {
    json: { username: `Other_${suffix}`, email: accountA.email.toUpperCase(), password: "OtherPass#2026", confirmPassword: "OtherPass#2026" },
  });
  check("邮箱按大小写不敏感保持唯一并返回字段提示", duplicateEmail.status === 409 && duplicateEmail.data.error.fieldErrors?.email, safe(errorSummary(duplicateEmail)));

  const meA = await clientA.request("GET", "/api/v1/me");
  check(
    "注册自动建立资料与默认偏好，且 /me 返回真实账户",
    meA.status === 200 &&
      meA.data.account.user.username === accountA.username &&
      meA.data.account.profile.timezone === "Asia/Shanghai" &&
      meA.data.account.preferences.theme === "light" &&
      meA.data.account.preferences.learning.dailyGoalMinutes === 0 &&
      meA.data.account.profile.avatarUrl === null,
    safe(meA.data?.account),
  );

  // ------------------------------------------------------------ Login / logout
  const logoutA = await clientA.request("POST", "/api/v1/auth/logout");
  check("退出登录撤销当前会话并清除 Cookie", logoutA.status === 204 && !clientA.cookies.has("studyos_session") && (await clientA.request("GET", "/api/v1/me")).status === 401, `status=${logoutA.status}`);

  const loginUserA = await clientA.request("POST", "/api/v1/auth/login", {
    json: { identifier: accountA.username, password: accountA.password, rememberMe: false },
  });
  check("用户名登录成功并建立默认 12 小时会话", loginUserA.status === 200 && clientA.cookies.has("studyos_session") && loginUserA.data.account.user.username === accountA.username, `status=${loginUserA.status}`);
  const expA1 = new Date(clientA.lastSetCookies.find((cookie) => cookie.startsWith("studyos_session="))?.match(/Expires=([^;]+)/i)?.[1] || 0).getTime();
  check("非记住登录的过期时间约为 12 小时", expA1 - Date.now() > 10 * 60 * 60 * 1000 && expA1 - Date.now() < 13 * 60 * 60 * 1000, `hours=${((expA1 - Date.now()) / 3_600_000).toFixed(2)}`);

  await clientA.request("POST", "/api/v1/auth/logout");
  const loginEmailA = await clientA.request("POST", "/api/v1/auth/login", {
    json: { identifier: accountA.email.toUpperCase(), password: accountA.password, rememberMe: true },
  });
  const expA2 = new Date(clientA.lastSetCookies.find((cookie) => cookie.startsWith("studyos_session="))?.match(/Expires=([^;]+)/i)?.[1] || 0).getTime();
  check("邮箱登录（大小写不敏感）与记住登录 30 天生效", loginEmailA.status === 200 && expA2 - Date.now() > 28 * 24 * 60 * 60 * 1000, `status=${loginEmailA.status}, days=${((expA2 - Date.now()) / 86_400_000).toFixed(1)}`);

  const wrongPassword = await new ApiClient("wrong-password").request("POST", "/api/v1/auth/login", {
    json: { identifier: accountA.username, password: "DefinitelyWrong#1", rememberMe: false },
  });
  check("错误密码返回统一且不泄露账户状态的提示", wrongPassword.status === 401 && wrongPassword.data.error.code === "INVALID_CREDENTIALS" && !wrongPassword.data.error.message.includes("用户不存在"), safe(errorSummary(wrongPassword)));

  const injectedLogin = await new ApiClient("injection").request("POST", "/api/v1/auth/login", {
    json: { identifier: "' OR 1=1 -- ", password: "randomPassword#1", rememberMe: false },
  });
  check("登录输入不会造成 SQL 注入或异常泄漏", injectedLogin.status === 401 && injectedLogin.data.error.code === "INVALID_CREDENTIALS", safe(errorSummary(injectedLogin)));

  // ------------------------------------------------------------ Sessions and isolation
  const clientA2 = new ApiClient("A-session-2");
  const loginA2 = await clientA2.request("POST", "/api/v1/auth/login", {
    json: { identifier: accountA.email, password: accountA.password, rememberMe: false },
  });
  check("第二台设备可独立登录", loginA2.status === 200 && clientA2.cookies.has("studyos_session"), `status=${loginA2.status}`);

  const sessionsA = await clientA.request("GET", "/api/v1/auth/sessions");
  const otherSession = sessionsA.data.sessions?.find((session) => !session.current);
  check(
    "可查看当前账户的全部登录会话并识别当前会话",
    sessionsA.status === 200 && sessionsA.data.sessions.length === 2 && sessionsA.data.sessions.filter((session) => session.current).length === 1 && Boolean(otherSession),
    safe(sessionsA.data.sessions?.map((session) => ({ current: session.current, device: session.device, rememberMe: session.rememberMe }))),
  );

  const clientB = new ApiClient("B");
  const registerB = await clientB.request("POST", "/api/v1/auth/register", {
    json: { ...accountB, confirmPassword: accountB.password },
  });
  const idB = registerB.data.account?.user?.id;
  check("第二个独立账户注册成功并获得独立 userId", registerB.status === 201 && Boolean(idB) && idB !== idA, `status=${registerB.status}`);

  const crossRevoke = await clientB.request("DELETE", `/api/v1/auth/sessions/${otherSession?.id}`);
  check("其他账户无法撤销不属于自己的会话", crossRevoke.status === 404 && crossRevoke.data.error.code === "SESSION_NOT_FOUND" && (await clientA2.request("GET", "/api/v1/me")).status === 200, safe(errorSummary(crossRevoke)));

  const revokeA2 = await clientA.request("DELETE", `/api/v1/auth/sessions/${otherSession?.id}`);
  const a2AfterRevoke = await clientA2.request("GET", "/api/v1/me");
  check(
    "所有者可撤销指定会话且该设备立即失效",
    revokeA2.status === 200 && revokeA2.data.revokedCurrent === false && a2AfterRevoke.status === 401 && a2AfterRevoke.data.error.code === "SESSION_EXPIRED",
    safe({ revoke: errorSummary(revokeA2), after: errorSummary(a2AfterRevoke) }),
  );

  // ------------------------------------------------------------ Profile & preferences
  const profileA = {
    nickname: "知夏",
    bio: "把每一天的一小步，走成自己的路。",
    goal: "每天完成一节数学练习，周末复盘错题。",
    examName: "2027 年职教高考",
    examDate: "2027-03-15",
    timezone: "Asia/Shanghai",
  };
  const updateProfileA = await clientA.request("PATCH", "/api/v1/me/profile", { json: profileA });
  check(
    "个人资料真实持久化到数据库",
    updateProfileA.status === 200 &&
      updateProfileA.data.account.profile.nickname === profileA.nickname &&
      updateProfileA.data.account.profile.examDate === profileA.examDate &&
      updateProfileA.data.account.profile.goal === profileA.goal,
    safe(updateProfileA.data.account?.profile),
  );
  const invalidProfile = await clientA.request("PATCH", "/api/v1/me/profile", { json: { timezone: "Mars/Olympus", examDate: "2027-02-31" } });
  check("资料接口拒绝非法时区与不存在的日期", invalidProfile.status === 400 && invalidProfile.data.error.fieldErrors?.timezone && invalidProfile.data.error.fieldErrors?.examDate, safe(errorSummary(invalidProfile)));
  const profileAfterReload = await clientA.request("GET", "/api/v1/me");
  check("刷新/重新请求后资料仍然存在", profileAfterReload.data.account.profile.nickname === "知夏" && profileAfterReload.data.account.profile.examDate === "2027-03-15", "");

  const updateProfileB = await clientB.request("PATCH", "/api/v1/me/profile", { json: { nickname: "账户B", bio: "B 的简介", examDate: "" } });
  const aAfterBProfile = await clientA.request("GET", "/api/v1/me");
  check("修改 B 资料不会影响 A 的资料", updateProfileB.status === 200 && updateProfileB.data.account.profile.nickname === "账户B" && updateProfileB.data.account.profile.examDate === null && aAfterBProfile.data.account.profile.nickname === "知夏", "");

  const updatePrefsA = await clientA.request("PATCH", "/api/v1/me/preferences", {
    json: { theme: "dark", fontSize: "xl", density: "compact", learning: { defaultSubject: "math", dailyGoalMinutes: 60 } },
  });
  check(
    "外观与学习偏好真实保存到账户",
    updatePrefsA.status === 200 &&
      updatePrefsA.data.account.preferences.theme === "dark" &&
      updatePrefsA.data.account.preferences.fontSize === "xl" &&
      updatePrefsA.data.account.preferences.density === "compact" &&
      updatePrefsA.data.account.preferences.learning.defaultSubject === "math" &&
      updatePrefsA.data.account.preferences.learning.dailyGoalMinutes === 60,
    safe(updatePrefsA.data.account?.preferences),
  );
  const invalidPrefs = await clientA.request("PATCH", "/api/v1/me/preferences", { json: { theme: "neon", learning: { dailyGoalMinutes: 999 } } });
  check(
    "偏好接口拒绝非法主题与超范围目标",
    invalidPrefs.status === 400 &&
      Boolean(invalidPrefs.data.error.fieldErrors?.theme) &&
      Boolean(invalidPrefs.data.error.fieldErrors?.["learning.dailyGoalMinutes"]),
    safe(invalidPrefs.data.error.fieldErrors),
  );
  const aAfterBPrefs = await clientA.request("GET", "/api/v1/me");
  const prefsB = await clientB.request("GET", "/api/v1/me");
  check("A 的偏好变化不影响 B 的默认偏好", aAfterBPrefs.data.account.preferences.theme === "dark" && prefsB.data.account.preferences.theme === "light", "");

  // ------------------------------------------------------------ Avatar
  const formA = new FormData();
  formA.append("avatar", new Blob([fs.readFileSync(AVATAR_FIXTURE)], { type: "image/png" }), "avatar-fixture.png");
  const uploadA = await clientA.request("POST", "/api/v1/me/avatar", { form: formA });
  const avatarUrl = uploadA.data.account?.profile?.avatarUrl;
  const fileId = avatarUrl?.match(/\/api\/v1\/files\/([0-9a-f-]+)\?variant=avatar/i)?.[1];
  check("头像上传由服务端校验、重编码并写入账户", uploadA.status === 200 && typeof avatarUrl === "string" && avatarUrl.startsWith("/api/v1/files/") && Boolean(fileId), `status=${uploadA.status}`);

  const avatarGetA = await clientA.request("GET", avatarUrl);
  const avatarBytes = Buffer.isBuffer(avatarGetA.data) ? avatarGetA.data : Buffer.alloc(0);
  check(
    "头像通过鉴权接口读取为 WebP，原始文件未公开",
    avatarGetA.status === 200 &&
      avatarGetA.response.headers.get("content-type") === "image/webp" &&
      avatarBytes.subarray(0, 4).toString() === "RIFF" &&
      avatarBytes.subarray(8, 12).toString() === "WEBP" &&
      /private/i.test(avatarGetA.response.headers.get("cache-control") || "") &&
      avatarGetA.response.headers.get("x-content-type-options") === "nosniff",
    `status=${avatarGetA.status}, type=${avatarGetA.response.headers.get("content-type")}, bytes=${avatarBytes.length}`,
  );
  const thumbGetA = await clientA.request("GET", `${avatarUrl.split("?")[0]}?variant=thumb`);
  check("头像生成较小缩略图", thumbGetA.status === 200 && Buffer.isBuffer(thumbGetA.data) && thumbGetA.data.length < avatarBytes.length, `thumbBytes=${Buffer.isBuffer(thumbGetA.data) ? thumbGetA.data.length : 0}`);
  const cached = await fetch(`${API}${avatarUrl}`, {
    headers: { Cookie: clientA.cookieHeader(), Origin: ORIGIN, "If-None-Match": avatarGetA.response.headers.get("etag") || "" },
  });
  check("头像支持 ETag 条件缓存", cached.status === 304, `status=${cached.status}`);
  const crossAvatar = await clientB.request("GET", avatarUrl);
  check("其他账户无法读取 A 的头像文件", crossAvatar.status === 404 && crossAvatar.data.error.code === "FILE_NOT_FOUND", safe(errorSummary(crossAvatar)));
  const unauthAvatar = await new ApiClient("avatar-unauth").request("GET", avatarUrl);
  check("未登录无法读取私人头像文件", unauthAvatar.status === 401, safe(errorSummary(unauthAvatar)));

  const invalidImageForm = new FormData();
  invalidImageForm.append("avatar", new Blob([fs.readFileSync(INVALID_FIXTURE)], { type: "image/png" }), "fake.png");
  const invalidImage = await clientA.request("POST", "/api/v1/me/avatar", { form: invalidImageForm });
  check("伪装成 PNG 的非图片文件被真实内容校验拒绝", invalidImage.status === 400 && invalidImage.data.error.code === "INVALID_IMAGE", safe(errorSummary(invalidImage)));

  const svgForm = new FormData();
  svgForm.append("avatar", new Blob(["<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"], { type: "image/svg+xml" }), "evil.svg");
  const svgAttempt = await clientA.request("POST", "/api/v1/me/avatar", { form: svgForm });
  check("SVG 头像上传被拒绝", svgAttempt.status === 400 && svgAttempt.data.error.code === "UNSUPPORTED_IMAGE_TYPE", safe(errorSummary(svgAttempt)));

  const noFileForm = new FormData();
  noFileForm.append("note", "no image");
  const noFile = await clientA.request("POST", "/api/v1/me/avatar", { form: noFileForm });
  check("未提供图片字段时返回明确错误", noFile.status === 400, safe(errorSummary(noFile)));

  const hugeForm = new FormData();
  hugeForm.append("avatar", new Blob([Buffer.alloc(5 * 1024 * 1024 + 128, 1)], { type: "image/png" }), "huge.png");
  const huge = await clientA.request("POST", "/api/v1/me/avatar", { form: hugeForm });
  check("超过 5 MB 的头像在上传阶段被拒绝", huge.status === 413 && huge.data.error.code === "FILE_TOO_LARGE", safe(errorSummary(huge)));

  const formA2 = new FormData();
  formA2.append("avatar", new Blob([fs.readFileSync(AVATAR_FIXTURE)], { type: "image/png" }), "second.png");
  const uploadA2 = await clientA.request("POST", "/api/v1/me/avatar", { form: formA2 });
  const avatarUrl2 = uploadA2.data.account?.profile?.avatarUrl;
  const oldAvatarAfterReplace = await clientA.request("GET", avatarUrl);
  const avatarFiles = fs.existsSync(path.join(TEST_UPLOAD_DIR, "avatars")) ? fs.readdirSync(path.join(TEST_UPLOAD_DIR, "avatars")) : [];
  check(
    "更换头像会替换账户记录并清理旧文件",
    uploadA2.status === 200 &&
      typeof avatarUrl2 === "string" &&
      avatarUrl2 !== avatarUrl &&
      oldAvatarAfterReplace.status === 404 &&
      avatarFiles.length === 2 &&
      avatarFiles.every((name) => name.endsWith(".webp")),
    `files=${safe(avatarFiles)}`,
  );

  const deleteAvatarA = await clientA.request("DELETE", "/api/v1/me/avatar");
  const filesAfterDelete = fs.existsSync(path.join(TEST_UPLOAD_DIR, "avatars")) ? fs.readdirSync(path.join(TEST_UPLOAD_DIR, "avatars")) : [];
  const avatarAfterDelete = await clientA.request("GET", avatarUrl2);
  check(
    "删除头像恢复默认并清理存储文件",
    deleteAvatarA.status === 200 && deleteAvatarA.data.account.profile.avatarUrl === null && filesAfterDelete.length === 0 && avatarAfterDelete.status === 404,
    `status=${deleteAvatarA.status}, files=${safe(filesAfterDelete)}`,
  );
  const deleteAgain = await clientA.request("DELETE", "/api/v1/me/avatar");
  check("重复删除默认头像保持幂等", deleteAgain.status === 200 && deleteAgain.data.account.profile.avatarUrl === null, "");

  // ------------------------------------------------------------ Email tokens without SMTP
  const verifyTokenRaw = crypto.randomBytes(32).toString("base64url");
  await prisma.authToken.create({
    data: {
      userId: idB,
      type: "EMAIL_VERIFICATION",
      tokenHash: hashResetToken(verifyTokenRaw),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });
  const verifyB = await clientB.request("POST", "/api/v1/auth/verify-email", { json: { token: verifyTokenRaw } });
  const meBVerified = await clientB.request("GET", "/api/v1/me");
  const verifyReplay = await clientB.request("POST", "/api/v1/auth/verify-email", { json: { token: verifyTokenRaw } });
  check("邮箱验证令牌为一次性且可正确标记验证状态", verifyB.status === 200 && meBVerified.data.account.user.emailVerified === true && verifyReplay.status === 400 && verifyReplay.data.error.code === "EMAIL_TOKEN_INVALID", `first=${verifyB.status}, replay=${verifyReplay.status}`);

  const resetTokenRaw = crypto.randomBytes(32).toString("base64url");
  await prisma.authToken.create({
    data: {
      userId: idB,
      type: "PASSWORD_RESET",
      tokenHash: hashResetToken(resetTokenRaw),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  });
  const resetB = await clientB.request("POST", "/api/v1/auth/reset-password", {
    json: { token: resetTokenRaw, newPassword: newPasswordB, confirmNewPassword: newPasswordB },
  });
  const bAfterReset = await clientB.request("GET", "/api/v1/me");
  const replayReset = await clientB.request("POST", "/api/v1/auth/reset-password", {
    json: { token: resetTokenRaw, newPassword: "AnotherPass#2029", confirmNewPassword: "AnotherPass#2029" },
  });
  const oldBLogin = await new ApiClient("B-old-pass").request("POST", "/api/v1/auth/login", { json: { identifier: accountB.email, password: accountB.password, rememberMe: false } });
  const newBLogin = await new ApiClient("B-new-pass").request("POST", "/api/v1/auth/login", { json: { identifier: accountB.email, password: newPasswordB, rememberMe: false } });
  check(
    "重置密码令牌一次性有效、撤销旧会话并更新登录密码",
    resetB.status === 200 &&
      bAfterReset.status === 401 &&
      replayReset.status === 400 &&
      oldBLogin.status === 401 &&
      newBLogin.status === 200,
    safe({ reset: resetB.status, sessionAfter: bAfterReset.status, replay: replayReset.status, oldLogin: oldBLogin.status, newLogin: newBLogin.status }),
  );

  const forgotDisabled = await new ApiClient("forgot-disabled").request("POST", "/api/v1/auth/forgot-password", { json: { email: accountA.email } });
  check("未配置 SMTP 时找回密码明确返回不可用，不伪造已发送", forgotDisabled.status === 503 && forgotDisabled.data.error.code === "EMAIL_NOT_CONFIGURED", safe(errorSummary(forgotDisabled)));

  // Use B's new session to test expired sessions.
  const clientB2 = new ApiClient("B-new");
  await clientB2.request("POST", "/api/v1/auth/login", { json: { identifier: accountB.username, password: newPasswordB, rememberMe: false } });
  await prisma.userSession.updateMany({ where: { userId: idB, revokedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });
  const expiredB = await clientB2.request("GET", "/api/v1/me");
  check("服务端拒绝过期会话并要求重新登录", expiredB.status === 401 && expiredB.data.error.code === "SESSION_EXPIRED" && !clientB2.cookies.has("studyos_session"), safe(errorSummary(expiredB)));

  // Re-establish a B session for the remaining cross-account checks.
  const clientB3 = new ApiClient("B-client-3");
  const b3 = await clientB3.request("POST", "/api/v1/auth/login", { json: { identifier: accountB.email, password: newPasswordB, rememberMe: false } });
  if (b3.status !== 200) throw new Error(`Could not restore B session: ${safe(errorSummary(b3))}`);

  // ------------------------------------------------------------ Change password / logout all
  const otherA = new ApiClient("A-other-device");
  const otherALogin = await otherA.request("POST", "/api/v1/auth/login", { json: { identifier: accountA.email, password: accountA.password, rememberMe: false } });
  if (otherALogin.status !== 200) throw new Error(`Could not create other A session: ${safe(errorSummary(otherALogin))}`);

  const wrongCurrent = await clientA.request("POST", "/api/v1/auth/change-password", {
    json: { currentPassword: "WrongCurrent#1", newPassword: newPasswordA, confirmNewPassword: newPasswordA },
  });
  check("修改密码需要当前密码正确", wrongCurrent.status === 400 && wrongCurrent.data.error.fieldErrors?.currentPassword, safe(errorSummary(wrongCurrent)));

  const changeA = await clientA.request("POST", "/api/v1/auth/change-password", {
    json: { currentPassword: accountA.password, newPassword: newPasswordA, confirmNewPassword: newPasswordA },
  });
  const otherAStatus = await otherA.request("GET", "/api/v1/me");
  const currentAStatus = await clientA.request("GET", "/api/v1/me");
  check(
    "修改密码后其他设备会话被撤销，当前会话保留",
    changeA.status === 200 && changeA.data.revokedOtherSessions >= 1 && otherAStatus.status === 401 && currentAStatus.status === 200,
    safe({ change: changeA.status, revoked: changeA.data?.revokedOtherSessions, other: otherAStatus.status, current: currentAStatus.status }),
  );
  const oldPassLogin = await new ApiClient("A-old-pass").request("POST", "/api/v1/auth/login", { json: { identifier: accountA.email, password: accountA.password, rememberMe: false } });
  const newPassLoginClient = new ApiClient("A-new-pass");
  const newPassLogin = await newPassLoginClient.request("POST", "/api/v1/auth/login", { json: { identifier: accountA.email, password: newPasswordA, rememberMe: false } });
  check("修改密码后旧密码失效、新密码生效", oldPassLogin.status === 401 && newPassLogin.status === 200, `old=${oldPassLogin.status}, new=${newPassLogin.status}`);

  const logoutAll = await newPassLoginClient.request("POST", "/api/v1/auth/logout-all");
  const afterLogoutAllOwn = await newPassLoginClient.request("GET", "/api/v1/me");
  const afterLogoutAllOld = await clientA.request("GET", "/api/v1/me");
  const otherAccountAfterLogoutAll = await clientB3.request("GET", "/api/v1/me");
  check("退出所有设备会撤销该账户全部会话", logoutAll.status === 204 && afterLogoutAllOwn.status === 401 && afterLogoutAllOld.status === 401, `logout=${logoutAll.status}, own=${afterLogoutAllOwn.status}, other=${afterLogoutAllOld.status}`);
  check("退出 A 的全部设备不会影响账户 B", otherAccountAfterLogoutAll.status === 200, `status=${otherAccountAfterLogoutAll.status}`);

  // ------------------------------------------------------------ Rate limiting
  const rateLimitClient = new ApiClient("rate-limit");
  const unknownIdentifier = `rate.limit.${suffix}@example.test`;
  let limitedResult = null;
  for (let attempt = 0; attempt < 11; attempt += 1) {
    const response = await rateLimitClient.request("POST", "/api/v1/auth/login", {
      json: { identifier: unknownIdentifier, password: "WrongPassword#1", rememberMe: false },
    });
    if (attempt < 10) {
      if (response.status !== 401) {
        check(`登录限流前 ${attempt + 1} 次均正常判定`, false, safe(errorSummary(response)));
        break;
      }
    } else {
      limitedResult = response;
    }
  }
  check(
    "同一账户的连续登录失败会触发 429 限流并给出 Retry-After",
    limitedResult?.status === 429 &&
      limitedResult.data.error.code === "RATE_LIMITED" &&
      Number(limitedResult.response.headers.get("retry-after")) > 0 &&
      limitedResult.data.error.message.includes("尝试次数过多"),
    safe(errorSummary(limitedResult || {})),
  );

  check("测试全程没有未预期的 5xx 响应", unexpectedServerErrors.length === 0, safe(unexpectedServerErrors));
}

const startedAt = new Date().toISOString();
let fatalError = null;
try {
  await main();
} catch (error) {
  fatalError = error instanceof Error ? error.stack || error.message : String(error);
  check("阶段 03 API 测试主流程执行完成", false, (error instanceof Error ? error.message : String(error)).slice(0, 220));
  console.error("\nFATAL", fatalError);
} finally {
  const passed = results.filter((item) => item.pass).length;
  const report = {
    startedAt,
    finishedAt: new Date().toISOString(),
    api: API,
    summary: { passed, failed },
    checks: results,
    fatalError,
  };
  fs.mkdirSync(path.join(ROOT, "test-artifacts"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "test-artifacts", "phase3-api-results.json"), JSON.stringify(report, null, 2));
  console.log(`\n${passed} passed, ${failed} failed.`);
  await prisma.$disconnect().catch(() => undefined);
  process.exitCode = failed > 0 ? 1 : 0;
}
