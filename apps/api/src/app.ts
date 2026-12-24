import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { prisma } from "./db";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { csrfProtection } from "./middleware/csrf";
import { requestContext } from "./middleware/request-context";
import { accountRouter } from "./modules/account/routes";
import { authRouter } from "./modules/auth/routes";
import { avatarRouter, filesRouter } from "./modules/files/routes";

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
app.use("/api/v1/me/avatar", avatarRouter);
app.use("/api/v1/me", accountRouter);
app.use("/api/v1/files", filesRouter);

app.use(notFoundHandler);
app.use(errorHandler);
