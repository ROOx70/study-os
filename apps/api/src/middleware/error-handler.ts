import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { AppError } from "../lib/errors";
import { logger } from "../lib/logger";

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction) {
  next(new AppError(404, "NOT_FOUND", "请求的接口不存在。"));
}

export function errorHandler(error: unknown, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AppError) {
    if (error.retryAfterSeconds) res.setHeader("Retry-After", String(error.retryAfterSeconds));
    if (error.statusCode >= 500) {
      logger.error("request_failed", {
        requestId: req.requestId,
        code: error.code,
        status: error.statusCode,
      });
    }
    res.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
        requestId: req.requestId,
      },
    });
    return;
  }

  const candidate = error as { type?: string; status?: number; code?: string; name?: string; message?: string };

  if (candidate?.type === "entity.parse.failed") {
    res.status(400).json({
      error: { code: "INVALID_JSON", message: "请求内容不是有效的 JSON。", requestId: req.requestId },
    });
    return;
  }

  if (candidate?.type === "entity.too.large" || candidate?.status === 413) {
    res.status(413).json({
      error: { code: "PAYLOAD_TOO_LARGE", message: "请求内容过大。", requestId: req.requestId },
    });
    return;
  }

  if (error instanceof multer.MulterError) {
    const [status, code, message] =
      error.code === "LIMIT_FILE_SIZE"
        ? ([413, "FILE_TOO_LARGE", "图片不能超过 5 MB，请压缩后再试。"] as const)
        : error.code === "LIMIT_UNEXPECTED_FILE"
          ? ([400, "INVALID_UPLOAD_FIELD", "上传字段无效，请使用 avatar 字段上传一张图片。"] as const)
          : ([400, "UPLOAD_FAILED", "图片上传失败，请检查后重试。"] as const);
    res.status(status).json({
      error: { code, message, requestId: req.requestId },
    });
    return;
  }

  logger.error("unhandled_request_error", {
    requestId: req.requestId,
    method: req.method,
    path: req.path,
    name: candidate?.name || "UnknownError",
    message: (candidate?.message || "No error message").slice(0, 300),
  });

  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "服务器暂时无法处理这次请求，请稍后再试。",
      requestId: req.requestId,
    },
  });
}
