import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { hashIdentifier } from "./crypto";
import { AppError } from "./errors";

export async function enforceRateLimit(
  scope: string,
  identifier: string,
  limit: number,
  windowMs: number,
  blockMs: number = windowMs,
): Promise<void> {
  const key = hashIdentifier(`${scope}:${identifier}`);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = await prisma.$transaction(async (transaction) => {
        const now = new Date();
        const nowMs = now.getTime();
        const row = await transaction.securityRateLimit.findUnique({ where: { key } });

        if (!row || row.expiresAt.getTime() <= nowMs) {
          await transaction.securityRateLimit.deleteMany({
            where: { key: { not: key }, expiresAt: { lt: now } },
          });
          await transaction.securityRateLimit.upsert({
            where: { key },
            create: {
              key,
              count: 1,
              windowStartedAt: now,
              expiresAt: new Date(nowMs + windowMs),
            },
            update: {
              count: 1,
              windowStartedAt: now,
              expiresAt: new Date(nowMs + windowMs),
              blockedUntil: null,
            },
          });
          return { allowed: true as const, seconds: 0 };
        }

        if (row.blockedUntil && row.blockedUntil.getTime() > nowMs) {
          return {
            allowed: false as const,
            seconds: Math.max(1, Math.ceil((row.blockedUntil.getTime() - nowMs) / 1000)),
          };
        }

        if (row.count >= limit) {
          const blockedUntil = new Date(nowMs + blockMs);
          await transaction.securityRateLimit.update({
            where: { key },
            data: { blockedUntil, expiresAt: blockedUntil },
          });
          return {
            allowed: false as const,
            seconds: Math.max(1, Math.ceil(blockMs / 1000)),
          };
        }

        await transaction.securityRateLimit.update({
          where: { key },
          data: { count: { increment: 1 } },
        });
        return { allowed: true as const, seconds: 0 };
      });

      if (!result.allowed) {
        const minutes = Math.max(1, Math.ceil(result.seconds / 60));
        throw new AppError(429, "RATE_LIMITED", `尝试次数过多，请在约 ${minutes} 分钟后重试。`, {
          retryAfterSeconds: result.seconds,
        });
      }
      return;
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && attempt === 0) {
        continue;
      }
      throw error;
    }
  }
}
