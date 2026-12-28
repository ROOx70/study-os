import {
  AuthTokenType,
  DensityPreference,
  FontSizePreference,
  Prisma,
  ThemeMode,
} from "@prisma/client";
import {
  config,
  EMAIL_VERIFICATION_TTL_MS,
  PASSWORD_RESET_TTL_MS,
  REMEMBER_SESSION_TTL_SECONDS,
  SESSION_TTL_SECONDS,
} from "../../config";
import { prisma } from "../../db";
import { createOpaqueToken, hashIdentifier, hashToken } from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { sendPasswordResetEmail, sendVerificationEmail } from "../../lib/mailer";
import { hashPassword, verifyPassword, verifyPasswordOrDummy } from "../../lib/password";
import {
  accountInclude,
  serializeAccount,
  serializeSession,
  type UserWithAccount,
} from "../../lib/serializers";
import { parseDateOnly } from "../../lib/time";
import { DEFAULT_SUBJECTS } from "../learning/content";
import type {
  changePasswordSchema,
  loginSchema,
  profileUpdateSchema,
  preferencesUpdateSchema,
  registerSchema,
  resetPasswordSchema,
} from "./schemas";
import type { z } from "zod";

type RegisterInput = z.infer<typeof registerSchema>;
type LoginInput = z.infer<typeof loginSchema>;
type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
type PreferencesUpdateInput = z.infer<typeof preferencesUpdateSchema>;
type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

type RequestMeta = {
  userAgent: string;
};

const themeToDb: Record<string, ThemeMode> = {
  light: ThemeMode.LIGHT,
  dark: ThemeMode.DARK,
  system: ThemeMode.SYSTEM,
};

const fontSizeToDb: Record<string, FontSizePreference> = {
  md: FontSizePreference.MD,
  lg: FontSizePreference.LG,
  xl: FontSizePreference.XL,
};

const densityToDb: Record<string, DensityPreference> = {
  comfortable: DensityPreference.COMFORTABLE,
  compact: DensityPreference.COMPACT,
};

function sanitizeUserAgent(value: string): string {
  return value.replace(/[^\x20-\x7E]/g, "").slice(0, 512);
}

function signLink(pathname: string, token: string): string {
  return `${config.appBaseUrl}${pathname}#token=${encodeURIComponent(token)}`;
}

async function issueAuthToken(userId: string, type: AuthTokenType, ttlMs: number): Promise<string> {
  const rawToken = createOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  await prisma.$transaction([
    prisma.authToken.updateMany({
      where: { userId, type, consumedAt: null },
      data: { consumedAt: now },
    }),
    prisma.authToken.create({
      data: {
        userId,
        type,
        tokenHash,
        expiresAt: new Date(now.getTime() + ttlMs),
      },
    }),
  ]);
  return rawToken;
}

async function createSession(userId: string, rememberMe: boolean, userAgent: string, admin = false) {
  const rawToken = createOpaqueToken(32);
  const expiresAt = new Date(
    Date.now() + (admin ? 3600 : rememberMe ? REMEMBER_SESSION_TTL_SECONDS : SESSION_TTL_SECONDS) * 1000,
  );
  const session = await prisma.userSession.create({
    data: {
      userId,
      adminVerifiedAt: admin ? new Date() : null,
      tokenHash: hashToken(rawToken),
      userAgent: sanitizeUserAgent(userAgent),
      rememberMe,
      expiresAt,
    },
  });
  return {
    id: session.id,
    token: rawToken,
    expiresAt,
    rememberMe,
  };
}

function duplicateAccountError(existing: { usernameNormalized: string; emailNormalized: string }, normalized: { username: string; email: string }) {
  const fieldErrors: Record<string, string> = {};
  if (existing.usernameNormalized === normalized.username) fieldErrors.username = "这个用户名已经被使用，请换一个。";
  if (existing.emailNormalized === normalized.email) fieldErrors.email = "这个邮箱已经注册过，可以直接登录。";
  return new AppError(409, "ACCOUNT_EXISTS", "这些账户信息已经被使用，请检查后重试。", { fieldErrors });
}

async function getAccount(userId: string): Promise<UserWithAccount> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: accountInclude,
  });
  if (!user || !user.profile || !user.preferences) {
    throw new AppError(401, "ACCOUNT_UNAVAILABLE", "账户不存在或已被移除。");
  }
  return user;
}

async function sendVerification(user: { id: string; email: string; username: string }) {
  const rawToken = await issueAuthToken(user.id, AuthTokenType.EMAIL_VERIFICATION, EMAIL_VERIFICATION_TTL_MS);
  await sendVerificationEmail({
    to: user.email,
    username: user.username,
    link: signLink("/verify-email", rawToken),
  });
}

export async function registerAccount(input: RegisterInput, meta: RequestMeta) {
  const normalized = {
    username: input.username.toLowerCase(),
    email: input.email.toLowerCase(),
  };

  const existing = await prisma.user.findFirst({
    where: {
      OR: [{ usernameNormalized: normalized.username }, { emailNormalized: normalized.email }],
    },
    select: { usernameNormalized: true, emailNormalized: true },
  });
  if (existing) throw duplicateAccountError(existing, normalized);

  const passwordHash = await hashPassword(input.password);

  let user: UserWithAccount;
  try {
    user = await prisma.user.create({
      data: {
        username: input.username,
        usernameNormalized: normalized.username,
        email: input.email,
        emailNormalized: normalized.email,
        passwordHash,
        profile: { create: {} },
        preferences: { create: {} },
        subjects: { create: DEFAULT_SUBJECTS.map((subject) => ({ ...subject })) },
      },
      include: accountInclude,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const raced = await prisma.user.findFirst({
        where: {
          OR: [{ usernameNormalized: normalized.username }, { emailNormalized: normalized.email }],
        },
        select: { usernameNormalized: true, emailNormalized: true },
      });
      if (raced) throw duplicateAccountError(raced, normalized);
      throw new AppError(409, "ACCOUNT_EXISTS", "这些账户信息已经被使用，请检查后重试。");
    }
    throw error;
  }

  const requiresEmailVerification = config.EMAIL_VERIFICATION_REQUIRED;
  let session: Awaited<ReturnType<typeof createSession>> | null = null;
  let verificationEmailSent = false;

  if (!requiresEmailVerification) {
    session = await createSession(user.id, false, meta.userAgent);
  }

  if (config.smtpConfigured) {
    try {
      await sendVerification(user);
      verificationEmailSent = true;
    } catch (error) {
      logger.error("auth.verification_mail_failed", {
        userId: user.id,
        errorName: error instanceof Error ? error.name : "unknown",
      });
      if (requiresEmailVerification) {
        await prisma.user.delete({ where: { id: user.id } }).catch(() => undefined);
        throw new AppError(503, "EMAIL_DELIVERY_FAILED", "验证邮件暂时无法发送，请稍后再试。");
      }
    }
  }

  logger.info("auth.register", { userId: user.id });

  return {
    account: session ? serializeAccount(user) : null,
    session,
    requiresEmailVerification,
    verificationEmailSent,
  };
}

export async function loginAccount(input: LoginInput, meta: RequestMeta, admin = false) {
  const normalized = input.identifier.trim().toLowerCase();
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ usernameNormalized: normalized }, { emailNormalized: normalized }],
    },
    include: accountInclude,
  });

  const passwordIsValid = await verifyPasswordOrDummy(user?.passwordHash ?? null, input.password);
  if (!user || !passwordIsValid || (admin && user.role !== "ADMIN")) {
    logger.warn("auth.login_failed", { identifierHash: hashIdentifier(normalized).slice(0, 16) });
    throw new AppError(401, "INVALID_CREDENTIALS", "用户名、邮箱或密码不正确。");
  }

  if (user.disabledAt) throw new AppError(403, "ACCOUNT_DISABLED", "此账号已停用，请联系管理员。");
  if (config.EMAIL_VERIFICATION_REQUIRED && !user.emailVerifiedAt) {
    throw new AppError(403, "EMAIL_NOT_VERIFIED", "请先完成邮箱验证，再登录学习空间。");
  }

  const session = await createSession(user.id, !admin && input.rememberMe, meta.userAgent, admin);
  if (admin) {
    await prisma.adminAction.create({ data: { actorId: user.id, targetId: user.id, action: "login", detail: "管理员登录" } });
  }
  logger.info("auth.login", { userId: user.id, rememberMe: input.rememberMe });

  return { account: serializeAccount(user), session };
}

export async function logoutSession(userId: string, sessionId: string) {
  await prisma.userSession.updateMany({
    where: { id: sessionId, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function logoutAllSessions(userId: string) {
  await prisma.userSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function listSessions(userId: string, currentSessionId: string) {
  const now = new Date();
  const sessions = await prisma.userSession.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: now } },
    orderBy: [{ lastSeenAt: "desc" }, { createdAt: "desc" }],
  });
  return sessions.map((session) => serializeSession(session, currentSessionId));
}

export async function revokeSession(userId: string, currentSessionId: string, targetSessionId: string) {
  const session = await prisma.userSession.findFirst({
    where: { id: targetSessionId, userId },
    select: { id: true, revokedAt: true },
  });
  if (!session) throw new AppError(404, "SESSION_NOT_FOUND", "没有找到这次登录会话。");

  if (!session.revokedAt) {
    await prisma.userSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
  }
  return { revokedCurrent: session.id === currentSessionId };
}

export async function changePassword(userId: string, sessionId: string, input: ChangePasswordInput) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user) throw new AppError(401, "ACCOUNT_UNAVAILABLE", "账户不存在或已被移除。");

  const currentIsValid = await verifyPassword(user.passwordHash, input.currentPassword);
  if (!currentIsValid) {
    throw new AppError(400, "CURRENT_PASSWORD_INVALID", "当前密码不正确。", {
      fieldErrors: { currentPassword: "当前密码不正确。" },
    });
  }

  const sameAsCurrent = await verifyPassword(user.passwordHash, input.newPassword);
  if (sameAsCurrent) {
    throw new AppError(400, "PASSWORD_UNCHANGED", "新密码不能与当前密码相同。", {
      fieldErrors: { newPassword: "新密码不能与当前密码相同。" },
    });
  }

  const newHash = await hashPassword(input.newPassword);
  const now = new Date();
  const [updatedUser, revokedSessions] = await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
      select: { id: true },
    }),
    prisma.userSession.updateMany({
      where: { userId, id: { not: sessionId }, revokedAt: null },
      data: { revokedAt: now },
    }),
    prisma.authToken.updateMany({
      where: { userId, type: AuthTokenType.PASSWORD_RESET, consumedAt: null },
      data: { consumedAt: now },
    }),
  ]);
  logger.info("auth.password_changed", { userId: updatedUser.id, revokedOtherSessions: revokedSessions.count });
  return { revokedOtherSessions: revokedSessions.count };
}

export async function getAccountForUser(userId: string) {
  return serializeAccount(await getAccount(userId));
}

export async function updateProfile(userId: string, input: ProfileUpdateInput) {
  const data: {
    nickname?: string;
    bio?: string;
    learningGoal?: string;
    examName?: string;
    examDate?: Date | null;
    timezone?: string;
  } = {};

  if (input.nickname !== undefined) data.nickname = input.nickname;
  if (input.bio !== undefined) data.bio = input.bio;
  if (input.goal !== undefined) data.learningGoal = input.goal;
  if (input.examName !== undefined) data.examName = input.examName;
  if (input.examDate !== undefined) {
    data.examDate = input.examDate === "" ? null : parseDateOnly(input.examDate);
  }
  if (input.timezone !== undefined) data.timezone = input.timezone;

  await prisma.userProfile.update({ where: { userId }, data });
  return serializeAccount(await getAccount(userId));
}

export async function updatePreferences(userId: string, input: PreferencesUpdateInput) {
  const data: {
    theme?: ThemeMode;
    fontSize?: FontSizePreference;
    density?: DensityPreference;
    defaultSubject?: string;
    dailyGoalMinutes?: number;
  } = {};

  if (input.theme !== undefined) data.theme = themeToDb[input.theme];
  if (input.fontSize !== undefined) data.fontSize = fontSizeToDb[input.fontSize];
  if (input.density !== undefined) data.density = densityToDb[input.density];
  if (input.learning?.defaultSubject !== undefined) data.defaultSubject = input.learning.defaultSubject;
  if (input.learning?.dailyGoalMinutes !== undefined) data.dailyGoalMinutes = input.learning.dailyGoalMinutes;

  await prisma.userPreferences.update({ where: { userId }, data });
  return serializeAccount(await getAccount(userId));
}

export async function verifyEmail(token: string) {
  const record = await prisma.authToken.findUnique({ where: { tokenHash: hashToken(token) } });
  const now = new Date();

  if (
    !record ||
    record.type !== AuthTokenType.EMAIL_VERIFICATION ||
    record.consumedAt ||
    record.expiresAt.getTime() <= now.getTime()
  ) {
    throw new AppError(400, "EMAIL_TOKEN_INVALID", "验证链接无效或已过期，请重新发送验证邮件。");
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: record.userId },
      data: { emailVerifiedAt: now },
    }),
    prisma.authToken.update({
      where: { id: record.id },
      data: { consumedAt: now },
    }),
  ]);
  logger.info("auth.email_verified", { userId: record.userId });
  return { verified: true };
}

export async function resendVerification(userId: string) {
  if (!config.smtpConfigured) {
    throw new AppError(503, "EMAIL_NOT_CONFIGURED", "邮件服务尚未配置，暂时无法发送验证邮件。");
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, username: true, emailVerifiedAt: true },
  });
  if (!user) throw new AppError(401, "ACCOUNT_UNAVAILABLE", "账户不存在或已被移除。");
  if (user.emailVerifiedAt) throw new AppError(400, "EMAIL_ALREADY_VERIFIED", "这个邮箱已经完成验证。");

  await sendVerification(user);
  logger.info("auth.verification_resent", { userId });
  return { sent: true };
}

export async function requestPasswordReset(email: string) {
  if (!config.smtpConfigured) {
    throw new AppError(503, "EMAIL_NOT_CONFIGURED", "邮件服务尚未配置，暂时无法通过邮箱重置密码。");
  }

  const user = await prisma.user.findUnique({
    where: { emailNormalized: email.toLowerCase() },
    select: { id: true, email: true, username: true },
  });
  if (!user) return { accepted: true };

  const rawToken = await issueAuthToken(user.id, AuthTokenType.PASSWORD_RESET, PASSWORD_RESET_TTL_MS);
  try {
    await sendPasswordResetEmail({
      to: user.email,
      username: user.username,
      link: signLink("/reset-password", rawToken),
    });
  } catch (error) {
    logger.error("auth.password_reset_mail_failed", { userId: user.id });
    throw new AppError(503, "EMAIL_DELIVERY_FAILED", "邮件暂时无法发送，请稍后再试。");
  }
  logger.info("auth.password_reset_requested", { userId: user.id });
  return { accepted: true };
}

export async function resetPassword(input: ResetPasswordInput) {
  const record = await prisma.authToken.findUnique({
    where: { tokenHash: hashToken(input.token) },
    include: { user: { select: { id: true, passwordHash: true } } },
  });
  const now = new Date();

  if (
    !record ||
    record.type !== AuthTokenType.PASSWORD_RESET ||
    record.consumedAt ||
    record.expiresAt.getTime() <= now.getTime()
  ) {
    throw new AppError(400, "RESET_TOKEN_INVALID", "重置链接无效或已过期，请重新申请。");
  }

  if (await verifyPassword(record.user.passwordHash, input.newPassword)) {
    throw new AppError(400, "PASSWORD_UNCHANGED", "新密码不能与当前密码相同。", {
      fieldErrors: { newPassword: "新密码不能与当前密码相同。" },
    });
  }

  const newHash = await hashPassword(input.newPassword);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: record.user.id },
      data: { passwordHash: newHash },
    }),
    prisma.authToken.updateMany({
      where: { userId: record.user.id, type: AuthTokenType.PASSWORD_RESET, consumedAt: null },
      data: { consumedAt: now },
    }),
    prisma.userSession.updateMany({
      where: { userId: record.user.id, revokedAt: null },
      data: { revokedAt: now },
    }),
  ]);
  logger.info("auth.password_reset", { userId: record.user.id });
  return { reset: true };
}
