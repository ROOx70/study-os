import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { Prisma, type FeedbackSettings } from "@prisma/client";
import { config } from "../../config";
import { prisma } from "../../db";
import { AppError } from "../../lib/errors";
import { parseOrThrow } from "../../lib/validation";
import { requireAuth } from "../../middleware/auth";

export const FEEDBACK_EVENTS = ["correct", "wrong", "combo", "exam_start", "exam_end", "task_complete"] as const;
type FeedbackEvent = (typeof FEEDBACK_EVENTS)[number];

function serialize(settings: FeedbackSettings) {
  return {
    soundEnabled: settings.soundEnabled,
    correctSoundEnabled: settings.correctSoundEnabled,
    wrongSoundEnabled: settings.wrongSoundEnabled,
    volume: settings.volume,
    fireworksEnabled: settings.fireworksEnabled,
    emojiEnabled: settings.emojiEnabled,
    animationIntensity: settings.animationIntensity.toLowerCase(),
    animationFrequency: settings.animationFrequency.toLowerCase(),
    hapticsEnabled: settings.hapticsEnabled,
    hapticStrength: settings.hapticStrength.toLowerCase(),
    visualShakeFallback: settings.visualShakeFallback,
    comboRewardsEnabled: settings.comboRewardsEnabled,
    comboSmallThreshold: settings.comboSmallThreshold,
    comboMediumThreshold: settings.comboMediumThreshold,
    comboLargeThreshold: settings.comboLargeThreshold,
  };
}

async function getSettings(userId: string) {
  const row = await prisma.feedbackSettings.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
  return { row, view: serialize(row) };
}

async function soundViews(userId: string) {
  const rows = await prisma.userFeedbackSound.findMany({ where: { userId }, include: { file: true } });
  return rows.map((row) => ({
    eventKey: row.eventKey,
    originalName: row.file.originalName,
    mimeType: row.file.mimeType,
    sizeBytes: row.file.sizeBytes,
    url: `/api/v1/me/feedback/sounds/${row.eventKey}/audio`,
  }));
}

const patchSchema = z.object({
  soundEnabled: z.boolean().optional(),
  correctSoundEnabled: z.boolean().optional(),
  wrongSoundEnabled: z.boolean().optional(),
  volume: z.number().min(0).max(1).optional(),
  fireworksEnabled: z.boolean().optional(),
  emojiEnabled: z.boolean().optional(),
  animationIntensity: z.enum(["subtle", "balanced", "energetic"]).optional(),
  animationFrequency: z.enum(["low", "normal", "high"]).optional(),
  hapticsEnabled: z.boolean().optional(),
  hapticStrength: z.enum(["light", "medium"]).optional(),
  visualShakeFallback: z.boolean().optional(),
  comboRewardsEnabled: z.boolean().optional(),
  comboSmallThreshold: z.number().int().min(1).max(50).optional(),
  comboMediumThreshold: z.number().int().min(1).max(50).optional(),
  comboLargeThreshold: z.number().int().min(1).max(99).optional(),
});

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0 } });

function detectSound(buffer: Buffer): { extension: string; mimeType: string } | null {
  if (buffer.length < 12) return null;
  if (buffer.toString("ascii", 0, 4) === "OggS") return { extension: "ogg", mimeType: "audio/ogg" };
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WAVE") return { extension: "wav", mimeType: "audio/wav" };
  if (buffer.toString("ascii", 0, 3) === "ID3" || (buffer[0] === 0xff && (buffer[1]! & 0xe0) === 0xe0)) return { extension: "mp3", mimeType: "audio/mpeg" };
  return null;
}

function eventKey(value: string | string[] | undefined): FeedbackEvent {
  const key = Array.isArray(value) ? value[0] : value;
  if (!key || !FEEDBACK_EVENTS.includes(key as FeedbackEvent)) throw new AppError(400, "INVALID_FEEDBACK_EVENT", "反馈音效类型无效。");
  return key as FeedbackEvent;
}

export const feedbackRouter = Router();
feedbackRouter.use(requireAuth);

feedbackRouter.get("/", async (req, res) => {
  const { view } = await getSettings(req.auth!.userId);
  res.json({ settings: view, sounds: await soundViews(req.auth!.userId) });
});

feedbackRouter.patch("/", async (req, res) => {
  const userId = req.auth!.userId;
  const input = parseOrThrow(patchSchema, req.body);
  const { row } = await getSettings(userId);
  const { animationIntensity, animationFrequency, hapticStrength, ...rest } = input;
  const small = rest.comboSmallThreshold ?? row.comboSmallThreshold;
  const medium = rest.comboMediumThreshold ?? row.comboMediumThreshold;
  const large = rest.comboLargeThreshold ?? row.comboLargeThreshold;
  if (!(small < medium && medium < large)) {
    throw new AppError(400, "INVALID_COMBO_THRESHOLDS", "连击阈值需要满足：小 < 中 < 大。");
  }
  const data: Prisma.FeedbackSettingsUpdateInput = {
    ...rest,
    ...(animationIntensity ? { animationIntensity: animationIntensity.toUpperCase() as "SUBTLE" | "BALANCED" | "ENERGETIC" } : {}),
    ...(animationFrequency ? { animationFrequency: animationFrequency.toUpperCase() as "LOW" | "NORMAL" | "HIGH" } : {}),
    ...(hapticStrength ? { hapticStrength: hapticStrength.toUpperCase() as "LIGHT" | "MEDIUM" } : {}),
  };
  const updated = await prisma.feedbackSettings.update({
    where: { userId },
    data,
  });
  res.json({ settings: serialize(updated), sounds: await soundViews(userId) });
});

feedbackRouter.post("/sounds/:eventKey", upload.single("sound"), async (req, res) => {
  const userId = req.auth!.userId;
  const key = eventKey(req.params.eventKey);
  if (!req.file) throw new AppError(400, "SOUND_REQUIRED", "请选择一个音效文件。");
  const detected = detectSound(req.file.buffer);
  if (!detected) throw new AppError(400, "INVALID_SOUND_FILE", "仅支持真实的 MP3、WAV 或 OGG 音频文件。");
  const storageKey = `sounds/${randomUUID()}.${detected.extension}`;
  const absolutePath = path.join(config.uploadRoot, storageKey);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, req.file.buffer, { flag: "wx" });
  const previous = await prisma.userFeedbackSound.findUnique({ where: { userId_eventKey: { userId, eventKey: key } }, include: { file: true } });
  try {
    const created = await prisma.$transaction(async (tx) => {
      const file = await tx.uploadedFile.create({
        data: {
          userId, purpose: "SOUND", originalName: req.file!.originalname.slice(0, 180), mimeType: detected.mimeType,
          sizeBytes: req.file!.size, width: null, height: null, sha256: createHash("sha256").update(req.file!.buffer).digest("hex"), storageKey,
        },
      });
      await tx.userFeedbackSound.upsert({
        where: { userId_eventKey: { userId, eventKey: key } },
        create: { userId, eventKey: key, fileId: file.id },
        update: { fileId: file.id },
      });
      if (previous) await tx.uploadedFile.delete({ where: { id: previous.fileId } });
      return file;
    });
    if (previous) await fs.unlink(path.join(config.uploadRoot, previous.file.storageKey)).catch(() => undefined);
    res.status(201).json({ sound: { eventKey: key, originalName: created.originalName, mimeType: created.mimeType, sizeBytes: created.sizeBytes, url: `/api/v1/me/feedback/sounds/${key}/audio` }, sounds: await soundViews(userId) });
  } catch (error) {
    await fs.unlink(absolutePath).catch(() => undefined);
    throw error;
  }
});

feedbackRouter.delete("/sounds/:eventKey", async (req, res) => {
  const userId = req.auth!.userId;
  const key = eventKey(req.params.eventKey);
  const previous = await prisma.userFeedbackSound.findUnique({ where: { userId_eventKey: { userId, eventKey: key } }, include: { file: true } });
  if (!previous) { res.json({ sounds: [] }); return; }
  await prisma.$transaction(async (tx) => {
    await tx.userFeedbackSound.delete({ where: { id: previous.id } });
    await tx.uploadedFile.delete({ where: { id: previous.fileId } });
  });
  await fs.unlink(path.join(config.uploadRoot, previous.file.storageKey)).catch(() => undefined);
  res.json({ sounds: await soundViews(userId) });
});

feedbackRouter.get("/sounds/:eventKey/audio", async (req, res, next) => {
  const userId = req.auth!.userId;
  const key = eventKey(req.params.eventKey);
  const sound = await prisma.userFeedbackSound.findUnique({ where: { userId_eventKey: { userId, eventKey: key } }, include: { file: true } });
  if (!sound) throw new AppError(404, "SOUND_NOT_FOUND", "这个反馈事件使用默认合成音效。");
  res.setHeader("Content-Type", sound.file.mimeType);
  res.setHeader("Cache-Control", "private, max-age=300");
  res.setHeader("ETag", `"${sound.file.sha256}"`);
  res.sendFile(path.join(config.uploadRoot, sound.file.storageKey), (error) => { if (error) next(error); });
});
