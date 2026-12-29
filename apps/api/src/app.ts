import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { prisma } from "./db";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { csrfProtection } from "./middleware/csrf";
import { requestContext } from "./middleware/request-context";
import { accountRouter } from "./modules/account/routes";
import { announcementRouter } from "./modules/announcements/routes";
import { adminRouter } from "./modules/admin/routes";
import { authRouter } from "./modules/auth/routes";
import { avatarRouter, filesRouter } from "./modules/files/routes";
import { feedbackRouter } from "./modules/feedback/routes";
import { examsRouter } from "./modules/exams/service";
import { plansRouter, recordsRouter, tasksRouter, timerRouter } from "./modules/planning/plans";
import { statsRouter } from "./modules/planning/stats";
import { aiRouter } from "./modules/ai/routes";
import { contentRouter } from "./modules/learning/content";
import { questionsRouter } from "./modules/learning/questions";
import { practiceRouter } from "./modules/learning/practice";
import { wrongBookRouter } from "./modules/learning/wrong-book";

import { pointsRouter } from "./modules/points/routes";

import { libraryRouter } from "./modules/library/routes";

import { fishRouter } from "./modules/fish/routes";

export const app = express();

app.disable("x-powered-by");
app.set("trust proxy", "loopback");

app.use(requestContext);
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "same-origin" },
  }),
);
app.use(cookieParser());

app.use("/api/v1", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

// CSRF verification runs before body parsing: rejected cross-site requests cannot consume parser work.
app.use("/api/v1", csrfProtection);
app.use("/api/v1/questions/import/commit", express.json({ limit: "4mb" }));
app.use("/api/v1/tasks/batch", express.json({ limit: "2mb" }));
app.use(express.json({ limit: "128kb" }));

app.get("/healthz", async (_req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.setHeader("Cache-Control", "no-store");
    res.json({ status: "ok" });
  } catch (error) {
    next(error);
  }
});

app.use("/api/v1/auth", authRouter);
app.use("/api/v1/admin", adminRouter);
app.use("/api/v1/announcements", announcementRouter);
app.use("/api/v1/me/avatar", avatarRouter);
app.use("/api/v1/me", accountRouter);
app.use("/api/v1/files", filesRouter);
app.use("/api/v1", contentRouter);
app.use("/api/v1/me/feedback", feedbackRouter);
app.use("/api/v1/questions", questionsRouter);
app.use("/api/v1/practice", practiceRouter);
app.use("/api/v1/wrong-book", wrongBookRouter);
app.use("/api/v1/exams", examsRouter);
app.use("/api/v1/plans", plansRouter);
app.use("/api/v1/tasks", tasksRouter);
app.use("/api/v1/timer", timerRouter);
app.use("/api/v1/study-records", recordsRouter);
app.use("/api/v1/stats", statsRouter);
app.use("/api/v1/ai", aiRouter);

app.use("/api/v1/points", pointsRouter);
app.use("/api/v1/library", libraryRouter);
app.use("/api/v1/fish", fishRouter);
app.use(notFoundHandler);
app.use(errorHandler);
