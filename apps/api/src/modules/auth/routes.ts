import { Router, type Request } from "express";
import { config } from "../../config";
import { clearSessionCookie, setSessionCookie } from "../../lib/cookies";
import { AppError } from "../../lib/errors";
import { enforceRateLimit } from "../../lib/rate-limit";
import { getCapabilities } from "../../lib/serializers";
import { parseOrThrow } from "../../lib/validation";
import { issueCsrfToken } from "../../middleware/csrf";
import { requireAuth } from "../../middleware/auth";
import {
  changePassword,
  listSessions,
  loginAccount,
  logoutAllSessions,
  logoutSession,
  registerAccount,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  revokeSession,
  verifyEmail,
} from "./service";
import {
  changePasswordSchema,
  emailTokenSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  sessionIdSchema,
} from "./schemas";

const router = Router();

function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function userAgent(req: Request): string {
  return req.get("user-agent") || "";
}

router.get("/csrf", issueCsrfToken);

router.get("/capabilities", (_req, res) => {
  res.json({ capabilities: getCapabilities() });
});

router.post("/register", async (req, res) => {
  const input = parseOrThrow(registerSchema, req.body);
  await enforceRateLimit("register:ip", clientIp(req), 10, 60 * 60 * 1000);
  const result = await registerAccount(input, { userAgent: userAgent(req) });

  if (result.session) {
    setSessionCookie(res, result.session.token, result.session.expiresAt);
  }

  res.status(201).json({
    account: result.account,
    requiresEmailVerification: result.requiresEmailVerification,
    verificationEmailSent: result.verificationEmailSent,
  });
});

router.post(["/login", "/admin-login"], async (req, res) => {
  const admin = req.path === "/admin-login";
  const input = parseOrThrow(loginSchema, req.body);
  await enforceRateLimit("login:ip", clientIp(req), 40, 15 * 60 * 1000);
  await enforceRateLimit("login:account", input.identifier.trim().toLowerCase(), 10, 15 * 60 * 1000);
  const result = await loginAccount(input, { userAgent: userAgent(req) }, admin);
  setSessionCookie(res, result.session.token, result.session.expiresAt);
  res.json({ account: result.account });
});

router.post("/logout", requireAuth, async (req, res) => {
  await logoutSession(req.auth!.userId, req.auth!.sessionId);
  clearSessionCookie(res);
  res.status(204).end();
});

router.post("/logout-all", requireAuth, async (req, res) => {
  await logoutAllSessions(req.auth!.userId);
  clearSessionCookie(res);
  res.status(204).end();
});

router.get("/sessions", requireAuth, async (req, res) => {
  const sessions = await listSessions(req.auth!.userId, req.auth!.sessionId);
  res.json({ sessions });
});

router.delete("/sessions/:sessionId", requireAuth, async (req, res) => {
  const sessionId = parseOrThrow(sessionIdSchema, req.params.sessionId);
  const result = await revokeSession(req.auth!.userId, req.auth!.sessionId, sessionId);
  if (result.revokedCurrent) clearSessionCookie(res);
  res.json(result);
});

router.post("/change-password", requireAuth, async (req, res) => {
  const input = parseOrThrow(changePasswordSchema, req.body);
  await enforceRateLimit("change-password:user", req.auth!.userId, 6, 15 * 60 * 1000);
  const result = await changePassword(req.auth!.userId, req.auth!.sessionId, input);
  res.json(result);
});

router.post("/verify-email", async (req, res) => {
  const input = parseOrThrow(emailTokenSchema, req.body);
  await enforceRateLimit("verify-email:ip", clientIp(req), 30, 30 * 60 * 1000);
  const result = await verifyEmail(input.token);
  res.json(result);
});

router.post("/resend-verification", requireAuth, async (req, res) => {
  await enforceRateLimit("resend-verification:user", req.auth!.userId, 3, 60 * 60 * 1000);
  const result = await resendVerification(req.auth!.userId);
  res.json(result);
});

router.post("/forgot-password", async (req, res) => {
  const input = parseOrThrow(forgotPasswordSchema, req.body);
  if (!config.smtpConfigured) {
    throw new AppError(503, "EMAIL_NOT_CONFIGURED", "邮件服务尚未配置，暂时无法通过邮箱重置密码。");
  }
  await enforceRateLimit("forgot-password:ip", clientIp(req), 10, 30 * 60 * 1000);
  await enforceRateLimit("forgot-password:email", input.email, 3, 30 * 60 * 1000);
  const result = await requestPasswordReset(input.email);
  res.status(202).json(result);
});

router.post("/reset-password", async (req, res) => {
  const input = parseOrThrow(resetPasswordSchema, req.body);
  await enforceRateLimit("reset-password:ip", clientIp(req), 20, 30 * 60 * 1000);
  const result = await resetPassword(input);
  res.json(result);
});

export const authRouter = router;
