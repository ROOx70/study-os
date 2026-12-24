/**
 * Pure timer helpers shared by the study timer card and the home page.
 *
 * The server is authoritative. A timer snapshot carries `elapsedSeconds`
 * computed at `serverNow`; while running we add the time observed locally
 * against a server-clock offset. Paused and ended timers stay static.
 */

export type ElapsedTimerLike = {
  status: "running" | "paused" | "ended";
  elapsedSeconds: number;
  serverNow: string;
};

/** Difference between the server clock and the local clock, in milliseconds. */
export function timerOffsetMs(serverNow: string, localNowMs = Date.now()): number {
  const parsed = Date.parse(serverNow);
  if (!Number.isFinite(parsed)) return 0;
  return parsed - localNowMs;
}

/**
 * Elapsed whole seconds for a timer snapshot.
 * Only `running` timers advance; paused/ended timers return `elapsedSeconds`.
 */
export function computeTimerElapsed(timer: ElapsedTimerLike, offsetMs: number, localNowMs: number): number {
  const base = Number.isFinite(timer.elapsedSeconds) ? Math.max(0, Math.floor(timer.elapsedSeconds)) : 0;
  if (timer.status !== "running") return base;
  const serverNowMs = Date.parse(timer.serverNow);
  if (!Number.isFinite(serverNowMs)) return base;
  const estimatedServerNow = localNowMs + offsetMs;
  return base + Math.max(0, Math.floor((estimatedServerNow - serverNowMs) / 1000));
}

/** Formats a duration as HH:MM:SS (hours are not capped at two digits). */
export function formatHms(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
