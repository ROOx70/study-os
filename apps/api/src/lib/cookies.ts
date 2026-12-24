import type { Response } from "express";
import { config, SESSION_COOKIE_NAME } from "../config";

const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: config.COOKIE_SECURE,
  path: "/",
};

export function setSessionCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...sessionCookieOptions,
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions);
}
