import { Router } from "express";
import multer from "multer";
import { AppError } from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";
import { deleteAvatar, getAvatarFile, saveAvatar } from "./avatar-service";

const ALLOWED_UPLOAD_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 },
  fileFilter: (_req, file, callback) => {
    if (file.fieldname !== "avatar") {
      callback(new AppError(400, "INVALID_UPLOAD_FIELD", "请使用 avatar 字段上传一张头像图片。"));
      return;
    }
    if (!ALLOWED_UPLOAD_TYPES.has(file.mimetype)) {
      callback(new AppError(400, "UNSUPPORTED_IMAGE_TYPE", "仅支持 JPG、PNG 或 WebP 图片。"));
      return;
    }
    callback(null, true);
  },
});

export const avatarRouter = Router();

avatarRouter.post("/", requireAuth, upload.single("avatar"), async (req, res) => {
  if (!req.file) {
    throw new AppError(400, "IMAGE_REQUIRED", "请选择一张头像图片。");
  }
  const account = await saveAvatar(req.auth!.userId, req.file);
  res.json({ account });
});

avatarRouter.delete("/", requireAuth, async (req, res) => {
  const account = await deleteAvatar(req.auth!.userId);
  res.json({ account });
});

export const filesRouter = Router();

filesRouter.get("/:fileId", requireAuth, async (req, res, next) => {
  const rawFileId = req.params.fileId;
  const fileId = Array.isArray(rawFileId) ? rawFileId[0] : rawFileId;
  if (!fileId || !/^[0-9a-f-]{36}$/i.test(fileId)) {
    throw new AppError(404, "FILE_NOT_FOUND", "没有找到这个文件。");
  }
  const variant = req.query.variant === "thumb" ? "thumb" : "avatar";
  const file = await getAvatarFile(req.auth!.userId, fileId, variant);

  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Cache-Control", "private, max-age=300");
  res.setHeader("ETag", `"${file.sha256}"`);

  if (req.get("if-none-match") === `"${file.sha256}"`) {
    res.status(304).end();
    return;
  }

  res.sendFile(file.absolutePath, (error) => {
    if (error) next(error);
  });
});
