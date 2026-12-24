import { app } from "./app";
import { config } from "./config";
import { prisma } from "./db";
import { logger } from "./lib/logger";
import { sweepExpiredExamSessions } from "./modules/exams/service";

const server = app.listen(config.PORT, "127.0.0.1", () => {
  logger.info("api_listening", {
    port: config.PORT,
    environment: config.NODE_ENV,
    smtpConfigured: config.smtpConfigured,
    emailVerificationRequired: config.EMAIL_VERIFICATION_REQUIRED,
  });
});

const examSweep = setInterval(() => { void sweepExpiredExamSessions(); }, 15_000);
examSweep.unref();

let shuttingDown = false;

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(examSweep);
  logger.info("api_shutdown", { signal });

  const forceTimer = setTimeout(() => process.exit(1), 10_000);
  forceTimer.unref();

  server.close(async (error) => {
    await prisma.$disconnect().catch(() => undefined);
    process.exit(error ? 1 : 0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

process.on("unhandledRejection", (reason) => {
  logger.error("unhandled_rejection", {
    name: reason instanceof Error ? reason.name : "Unknown",
    message: reason instanceof Error ? reason.message.slice(0, 300) : String(reason).slice(0, 300),
  });
  void shutdown("unhandledRejection");
});

process.on("uncaughtException", (error) => {
  logger.error("uncaught_exception", {
    name: error.name,
    message: error.message.slice(0, 300),
  });
  process.exit(1);
});
