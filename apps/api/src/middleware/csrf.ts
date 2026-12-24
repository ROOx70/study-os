import type { NextFunction, Request, Response } from "express";
import { config, CSRF_COOKIE_NAME } from "../config";
import { createOpaqueToken, safeEqualStrings } from "../lib/crypto";
import { AppError } from "../lib/errors";

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);
const tokenPattern = /^[A-Za-z0-9_-]{24,128}$/;

export function issueCsrfToken(req: Request, res: Response) {
  const existing = req.cookies?.[CSRF_COOKIE_NAME];
  const token = typeof existing === "string" && tokenPattern.test(existing) ? existing : createOpaqueToken(24);

  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    sameSite: "lax",
    secure: config.COOKIE_SECURE,
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  res.json({ csrfToken: token });
}

function isAllowedOrigin(origin: string): boolean {
  try {
    return config.appOrigins.includes(new URL(origin).origin);
  } catch {
    return false;
  }
}

export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (safeMethods.has(req.method.toUpperCase())) {
    next();
    return;
  }

  if (req.get("sec-fetch-site") === "cross-site") {
    next(new AppError(403, "CSRF_FAILED", "安全校验失败，请刷新页面后再试。"));
    return;
  }

  const origin = req.get("origin");
  const referer = req.get("referer");
  const source = origin ?? (referer ? safeOrigin(referer) : null);
  if (source && !isAllowedOrigin(source)) {
    next(new AppError(403, "CSRF_ORIGIN", "请求来源未获允许，请刷新页面后再试。"));
    return;
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.get("x-csrf-token");
  if (
    typeof cookieToken !== "string" ||
    typeof headerToken !== "string" ||
    !tokenPattern.test(cookieToken) ||
    !safeEqualStrings(cookieToken, headerToken)
  ) {
    next(new AppError(403, "CSRF_FAILED", "安全校验失败，请刷新页面后再试。"));
    return;
  }

  next();
}

function safeOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}
