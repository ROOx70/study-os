import type { NextFunction, Request, Response } from "express";
import { SESSION_COOKIE_NAME } from "../config";
import { prisma } from "../db";
import { clearSessionCookie } from "../lib/cookies";
import { hashToken } from "../lib/crypto";
import { AppError } from "../lib/errors";

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken !== "string" || rawToken.length < 20) {
      next(new AppError(401, "AUTH_REQUIRED", "请先登录后再继续。"));
      return;
    }

    const session = await prisma.userSession.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      select: {
        id: true,
        userId: true,
        revokedAt: true,
        expiresAt: true,
        lastSeenAt: true,
        user: { select: { disabledAt: true } },
      },
    });

    const now = new Date();

    if (!session) {
      clearSessionCookie(res);
      next(new AppError(401, "AUTH_INVALID", "登录状态已失效，请重新登录。"));
      return;
    }

    if (session.user.disabledAt || session.revokedAt || session.expiresAt.getTime() <= now.getTime()) {
      if (!session.revokedAt) {
        await prisma.userSession
          .update({ where: { id: session.id }, data: { revokedAt: now } })
          .catch(() => undefined);
      }
      clearSessionCookie(res);
      next(new AppError(401, "SESSION_EXPIRED", "登录已过期，请重新登录。"));
      return;
    }

    if (now.getTime() - session.lastSeenAt.getTime() > 60_000) {
      await prisma.userSession
        .update({ where: { id: session.id }, data: { lastSeenAt: now } })
        .catch(() => undefined);
    }

    req.auth = { userId: session.userId, sessionId: session.id };
    next();
  } catch (error) {
    next(error);
  }
}
