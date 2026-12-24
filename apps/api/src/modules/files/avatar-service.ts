import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { config } from "../../config";
import { prisma } from "../../db";
import { sha256Hex } from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import { getAccountForUser } from "../auth/service";

const avatarDirectory = path.join(config.uploadRoot, "avatars");
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);
const MAX_DIMENSION = 6000;
const AVATAR_SIZE = 320;
const THUMB_SIZE = 96;

export type UploadedAvatar = {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
};

function avatarFiles(fileId: string) {
  const storageKey = `avatars/${fileId}.webp`;
  return {
    storageKey,
    avatarPath: path.join(avatarDirectory, `${fileId}.webp`),
    thumbPath: path.join(avatarDirectory, `${fileId}-thumb.webp`),
  };
}

function safeOriginalName(value: string): string {
  const cleaned = value
    .replace(/[\\/]/g, "_")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, 180)
    .trim();
  return cleaned || "avatar";
}

async function removeFilesQuietly(paths: string[]) {
  await Promise.all(
    paths.map(async (filePath) => {
      try {
        await fs.unlink(filePath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          // A leftover file is not a reason to fail the user's request; it is never served without a DB record.
        }
      }
    }),
  );
}

async function processImage(buffer: Buffer) {
  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(buffer, { failOn: "error", limitInputPixels: 36_000_000, animated: false }).metadata();
  } catch {
    throw new AppError(400, "INVALID_IMAGE", "无法读取图片，请选择有效的 JPG、PNG 或 WebP 图片。");
  }

  if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
    throw new AppError(400, "UNSUPPORTED_IMAGE_TYPE", "仅支持 JPG、PNG 或 WebP 图片。");
  }
  if (!metadata.width || !metadata.height || metadata.width > MAX_DIMENSION || metadata.height > MAX_DIMENSION) {
    throw new AppError(400, "IMAGE_DIMENSIONS", "图片宽高均需不超过 6000 像素。");
  }

  const avatar = await sharp(buffer, { failOn: "error", limitInputPixels: 36_000_000, animated: false })
    .rotate()
    .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover", position: "centre" })
    .webp({ quality: 86, effort: 4 })
    .toBuffer({ resolveWithObject: true });

  const thumb = await sharp(avatar.data, { failOn: "error" })
    .resize(THUMB_SIZE, THUMB_SIZE, { fit: "cover", position: "centre" })
    .webp({ quality: 80, effort: 4 })
    .toBuffer();

  return {
    avatar: avatar.data,
    thumb,
    width: avatar.info.width,
    height: avatar.info.height,
  };
}

export async function saveAvatar(userId: string, file: UploadedAvatar) {
  const processed = await processImage(file.buffer);
  const fileId = randomUUID();
  const paths = avatarFiles(fileId);

  await fs.mkdir(avatarDirectory, { recursive: true });

  try {
    await fs.writeFile(paths.avatarPath, processed.avatar, { flag: "wx" });
    await fs.writeFile(paths.thumbPath, processed.thumb, { flag: "wx" });
  } catch {
    await removeFilesQuietly([paths.avatarPath, paths.thumbPath]);
    throw new AppError(500, "UPLOAD_STORAGE_FAILED", "头像暂时无法保存，请稍后重试。");
  }

  let oldStorageKey: string | null = null;

  try {
    await prisma.$transaction(async (transaction) => {
      const profile = await transaction.userProfile.findUnique({
        where: { userId },
        select: { avatarFileId: true },
      });
      const oldFile = profile?.avatarFileId
        ? await transaction.uploadedFile.findFirst({
            where: { id: profile.avatarFileId, userId },
            select: { id: true, storageKey: true },
          })
        : null;
      oldStorageKey = oldFile?.storageKey ?? null;

      await transaction.uploadedFile.create({
        data: {
          id: fileId,
          userId,
          purpose: "AVATAR",
          originalName: safeOriginalName(file.originalname),
          mimeType: "image/webp",
          sizeBytes: processed.avatar.byteLength,
          width: processed.width,
          height: processed.height,
          sha256: sha256Hex(processed.avatar),
          storageKey: paths.storageKey,
        },
      });
      await transaction.userProfile.update({
        where: { userId },
        data: { avatarFileId: fileId },
      });
      if (oldFile) {
        await transaction.uploadedFile.deleteMany({
          where: { id: oldFile.id, userId },
        });
      }
    });
  } catch (error) {
    await removeFilesQuietly([paths.avatarPath, paths.thumbPath]);
    throw error;
  }

  if (oldStorageKey) {
    const oldId = path.basename(oldStorageKey, ".webp");
    const oldPaths = avatarFiles(oldId);
    await removeFilesQuietly([oldPaths.avatarPath, oldPaths.thumbPath]);
  }

  return getAccountForUser(userId);
}

export async function deleteAvatar(userId: string) {
  let oldStorageKey: string | null = null;

  await prisma.$transaction(async (transaction) => {
    const profile = await transaction.userProfile.findUnique({
      where: { userId },
      select: { avatarFileId: true },
    });

    if (!profile?.avatarFileId) return;

    const oldFile = await transaction.uploadedFile.findFirst({
      where: { id: profile.avatarFileId, userId },
      select: { id: true, storageKey: true },
    });
    oldStorageKey = oldFile?.storageKey ?? null;

    await transaction.userProfile.update({
      where: { userId },
      data: { avatarFileId: null },
    });
    await transaction.uploadedFile.deleteMany({
      where: { id: profile.avatarFileId, userId },
    });
  });

  if (oldStorageKey) {
    const oldId = path.basename(oldStorageKey, ".webp");
    const oldPaths = avatarFiles(oldId);
    await removeFilesQuietly([oldPaths.avatarPath, oldPaths.thumbPath]);
  }

  return getAccountForUser(userId);
}

export async function getAvatarFile(userId: string, fileId: string, variant: "avatar" | "thumb") {
  const file = await prisma.uploadedFile.findFirst({
    where: { id: fileId, userId, purpose: "AVATAR" },
    select: { id: true, storageKey: true, sha256: true, mimeType: true },
  });
  if (!file) throw new AppError(404, "FILE_NOT_FOUND", "没有找到这个文件。");

  const paths = avatarFiles(file.id);
  const absolutePath = variant === "thumb" ? paths.thumbPath : paths.avatarPath;

  try {
    await fs.access(absolutePath);
  } catch {
    throw new AppError(404, "FILE_NOT_FOUND", "没有找到这个文件。");
  }

  return {
    absolutePath,
    mimeType: "image/webp",
    sha256: file.sha256,
  };
}
