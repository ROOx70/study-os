import type { Prisma } from "@prisma/client";
import { config } from "../config";
import { formatDateOnly } from "./time";
import { describeUserAgent } from "./user-agent";

export const accountInclude = {
  profile: true,
  preferences: true,
} satisfies Prisma.UserInclude;

export type UserWithAccount = Prisma.UserGetPayload<{ include: typeof accountInclude }>;

export function serializeAccount(user: UserWithAccount) {
  if (!user.profile || !user.preferences) {
    throw new Error("Account is missing its profile or preferences row");
  }

  return {
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role.toLowerCase(),
      emailVerified: Boolean(user.emailVerifiedAt),
      createdAt: user.createdAt.toISOString(),
    },
    profile: {
      nickname: user.profile.nickname,
      bio: user.profile.bio,
      goal: user.profile.learningGoal,
      examName: user.profile.examName,
      examDate: formatDateOnly(user.profile.examDate),
      timezone: user.profile.timezone,
      avatarUrl: user.profile.avatarFileId ? `/api/v1/files/${user.profile.avatarFileId}?variant=avatar` : null,
    },
    preferences: {
      theme: user.preferences.theme.toLowerCase(),
      fontSize: user.preferences.fontSize.toLowerCase(),
      density: user.preferences.density.toLowerCase(),
      learning: {
        defaultSubject: user.preferences.defaultSubject,
        dailyGoalMinutes: user.preferences.dailyGoalMinutes,
      },
    },
  };
}

export function getCapabilities() {
  return {
    emailVerificationRequired: config.EMAIL_VERIFICATION_REQUIRED,
    emailDeliveryAvailable: config.smtpConfigured,
    passwordResetAvailable: config.smtpConfigured,
  };
}

export function serializeSession(
  session: {
    id: string;
    userAgent: string;
    rememberMe: boolean;
    expiresAt: Date;
    lastSeenAt: Date;
    createdAt: Date;
  },
  currentSessionId: string,
) {
  return {
    id: session.id,
    current: session.id === currentSessionId,
    device: describeUserAgent(session.userAgent),
    rememberMe: session.rememberMe,
    createdAt: session.createdAt.toISOString(),
    lastSeenAt: session.lastSeenAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
  };
}
