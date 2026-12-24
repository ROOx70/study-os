import type { ExamAnswerValue } from "../../../lib/exams-api";

/**
 * Durable offline queue for exam answers.
 *
 * Everything lives under one localStorage key, shaped as:
 *   { "<sessionId>": { "<itemId>": { selectedAnswer, markedForReview, updatedAt, revision } } }
 * Writes are per-item read-modify-write so another session's pending answers are never overwritten.
 */
export const EXAM_PENDING_STORAGE_KEY = "study-os.exam-pending.v1";

export type PendingAnswerEntry = {
  selectedAnswer: ExamAnswerValue;
  markedForReview: boolean;
  updatedAt: number;
  revision: string;
};

export type PendingAnswerMap = Record<string, PendingAnswerEntry>;

type PendingStore = Record<string, PendingAnswerMap>;

function getStorage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAnswerValue(value: unknown): value is ExamAnswerValue {
  if (value === null || typeof value === "string") return true;
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function parseEntry(value: unknown): PendingAnswerEntry | null {
  if (!isRecord(value)) return null;
  if (!isAnswerValue(value.selectedAnswer)) return null;
  if (typeof value.markedForReview !== "boolean") return null;
  const updatedAt =
    typeof value.updatedAt === "number" && Number.isFinite(value.updatedAt) ? value.updatedAt : 0;
  const revision =
    typeof value.revision === "string" && value.revision.length > 0 ? value.revision : String(updatedAt);
  return {
    selectedAnswer: value.selectedAnswer,
    markedForReview: value.markedForReview,
    updatedAt,
    revision,
  };
}

function readStore(): PendingStore {
  const storage = getStorage();
  if (!storage) return {};
  let raw: string | null = null;
  try {
    raw = storage.getItem(EXAM_PENDING_STORAGE_KEY);
  } catch {
    return {};
  }
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const store: PendingStore = {};
    for (const [sessionId, rawMap] of Object.entries(parsed)) {
      if (!isRecord(rawMap)) continue;
      const clean: PendingAnswerMap = {};
      for (const [itemId, rawEntry] of Object.entries(rawMap)) {
        const entry = parseEntry(rawEntry);
        if (entry) clean[itemId] = entry;
      }
      if (Object.keys(clean).length > 0) store[sessionId] = clean;
    }
    return store;
  } catch {
    return {};
  }
}

function writeStore(store: PendingStore): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    if (Object.keys(store).length === 0) storage.removeItem(EXAM_PENDING_STORAGE_KEY);
    else storage.setItem(EXAM_PENDING_STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

export function newPendingRevision(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Pending answers for one exam session. Safe to call when storage is empty or corrupted. */
export function readPendingAnswers(sessionId: string): PendingAnswerMap {
  const map = readStore()[sessionId];
  return map ? { ...map } : {};
}

/** Store one changed answer without touching other items, sessions, or tabs' entries. */
export function writePendingAnswer(sessionId: string, itemId: string, entry: PendingAnswerEntry): boolean {
  const store = readStore();
  store[sessionId] = { ...(store[sessionId] ?? {}), [itemId]: entry };
  return writeStore(store);
}

/**
 * Remove a pending answer after it has been accepted by the server. When `revision`
 * is supplied the entry is only removed if no newer edit replaced it in the meantime.
 */
export function removePendingAnswer(sessionId: string, itemId: string, revision?: string): boolean {
  const store = readStore();
  const session = store[sessionId];
  if (!session) return true;
  const existing = session[itemId];
  if (!existing) return true;
  if (revision !== undefined && existing.revision !== revision) return true;
  delete session[itemId];
  if (Object.keys(session).length === 0) delete store[sessionId];
  return writeStore(store);
}

/** Drop every pending answer for a session (after submit, expiry, or a confirmed end). */
export function clearPendingAnswers(sessionId: string): boolean {
  const store = readStore();
  if (!(sessionId in store)) return true;
  delete store[sessionId];
  return writeStore(store);
}
