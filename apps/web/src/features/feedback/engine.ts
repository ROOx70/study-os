export const FEEDBACK_EVENTS = ["correct", "wrong", "combo", "exam_start", "exam_end", "task_complete"] as const;

export type FeedbackEvent = (typeof FEEDBACK_EVENTS)[number];

export type FeedbackSound = {
  eventKey: FeedbackEvent;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
};

export const FEEDBACK_EVENT_LABELS: Record<FeedbackEvent, string> = {
  correct: "答对",
  wrong: "答错",
  combo: "连击奖励",
  exam_start: "开始考试",
  exam_end: "结束考试",
  task_complete: "完成任务",
};

export function isFeedbackEvent(value: unknown): value is FeedbackEvent {
  return typeof value === "string" && (FEEDBACK_EVENTS as readonly string[]).includes(value);
}

export type PlaySoundOptions = {
  /** Master volume, 0–1. Defaults to 0.65. */
  volume?: number;
  /** When false the cue is skipped entirely. Defaults to true. */
  enabled?: boolean;
  /** Bypasses the same-event throttle (used by preview). Always cancels the previous voice. */
  force?: boolean;
};

type Voice = {
  bus: GainNode;
  sources: AudioScheduledSourceNode[];
  endsAt: number;
  cleanupTimer: number | null;
};

const DEFAULT_VOLUME = 0.65;
const THROTTLE_MS = 70;
const FETCH_FALLBACK_MS = 1200;
const FAILURE_BACKOFF_MS = 15000;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function withTimeout<T>(promise: Promise<T>, milliseconds: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(fallback);
    }, milliseconds);
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(value);
      },
      () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/**
 * Small single-channel feedback sound engine.
 *
 * - The AudioContext is created lazily from the first pointer/key gesture and only while the engine is initialised.
 * - Synthesised sounds are short, soft oscillator cues; a user-uploaded buffer replaces the cue for its event.
 * - Only one voice plays at a time: a new cue fades the previous voice out. Identical cues are throttled briefly.
 * - Fetching/decoding failures silently fall back to the synthesised cue.
 */
export class FeedbackEngine {
  private ctx: AudioContext | null = null;
  private listenersAttached = false;
  private disposed = false;
  private voice: Voice | null = null;
  private playRequestId = 0;
  private lastPlayedAt = new Map<FeedbackEvent, number>();

  private soundByEvent = new Map<FeedbackEvent, FeedbackSound>();
  private soundsSignature = "";
  private buffers = new Map<string, AudioBuffer>();
  private bufferRequests = new Map<string, Promise<AudioBuffer | null>>();
  private bufferFailures = new Map<string, number>();

  init(): void {
    this.disposed = false;
    if (typeof window === "undefined" || this.listenersAttached) return;
    this.listenersAttached = true;
    window.addEventListener("pointerdown", this.handleGesture, { capture: true, passive: true });
    window.addEventListener("keydown", this.handleGesture, { capture: true, passive: true });
  }

  dispose(): void {
    this.disposed = true;
    this.playRequestId += 1;
    if (typeof window !== "undefined" && this.listenersAttached) {
      window.removeEventListener("pointerdown", this.handleGesture, { capture: true });
      window.removeEventListener("keydown", this.handleGesture, { capture: true });
    }
    this.listenersAttached = false;
    this.stopVoice(0.012);
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) {
      try {
        void ctx.close().catch(() => undefined);
      } catch {
        // The context may already be closed or unavailable in this browser.
      }
    }
    this.voice = null;
    this.soundByEvent.clear();
    this.soundsSignature = "";
    this.buffers.clear();
    this.bufferRequests.clear();
    this.bufferFailures.clear();
    this.lastPlayedAt.clear();
  }

  /**
   * Replace the available custom sounds. The list is compared structurally so that ordinary settings saves do not
   * discard decoded buffers; uploads/removals pass `invalidate` to make sure a replaced file is decoded again.
   */
  setSounds(sounds: readonly FeedbackSound[], invalidate = false): void {
    const signature = sounds
      .map((sound) => `${sound.eventKey}|${sound.url}|${sound.originalName}|${sound.sizeBytes}|${sound.mimeType}`)
      .sort()
      .join(";");
    if (!invalidate && signature === this.soundsSignature) return;

    this.soundsSignature = signature;
    this.soundByEvent = new Map(
      sounds.filter((sound) => isFeedbackEvent(sound.eventKey)).map((sound) => [sound.eventKey, sound]),
    );
    this.buffers.clear();
    this.bufferRequests.clear();
    this.bufferFailures.clear();
    if (this.ctx) void this.preload();
  }

  /** Play an event cue. Resolves once the cue has been scheduled (custom sounds may be fetched first). */
  async play(event: FeedbackEvent, options: PlaySoundOptions = {}): Promise<void> {
    if (options.enabled === false) return;
    const requestedVolume = options.volume;
    const volume = clamp(
      typeof requestedVolume === "number" && Number.isFinite(requestedVolume) ? requestedVolume : DEFAULT_VOLUME,
      0,
      1,
    );
    if (volume <= 0) return;

    const ctx = this.ctx;
    if (!ctx || this.disposed) return;

    const now = Date.now();
    const last = this.lastPlayedAt.get(event) ?? 0;
    if (!options.force && now - last < THROTTLE_MS) return;
    this.lastPlayedAt.set(event, now);

    if (ctx.state !== "running") {
      try {
        void ctx.resume().catch(() => undefined);
      } catch {
        // A context that cannot resume simply stays silent.
      }
    }

    const requestId = ++this.playRequestId;
    const inFlight = this.bufferRequests.get(this.soundByEvent.get(event)?.url ?? "");
    const customBuffer = await this.resolveCustomBuffer(event, ctx, Boolean(inFlight));
    if (requestId !== this.playRequestId || this.ctx !== ctx || this.disposed) return;

    const voice = this.createVoice(ctx, volume);
    if (customBuffer && customBuffer.duration > 0) this.playBuffer(voice, ctx, customBuffer);
    else this.synthesize(voice, ctx, event);
    this.scheduleCleanup(voice);
  }

  /** Force-play a cue at the given master volume (ignores enabled flags and throttling, still cancels the old voice). */
  async preview(event: FeedbackEvent, volume = DEFAULT_VOLUME): Promise<void> {
    await this.play(event, { volume, force: true, enabled: true });
  }

  private async resolveCustomBuffer(
    event: FeedbackEvent,
    ctx: AudioContext,
    hasKnownRequest: boolean,
  ): Promise<AudioBuffer | null> {
    const sound = this.soundByEvent.get(event);
    if (!sound) return null;
    const url = sound.url;
    const cached = this.buffers.get(url);
    if (cached) return cached;

    const request = this.loadBuffer(url, ctx);
    // A prefetched request may finish quickly; a cold fetch should not delay feedback for long.
    return withTimeout(request, hasKnownRequest ? FETCH_FALLBACK_MS : 600, null);
  }

  private loadBuffer(url: string, ctx: AudioContext): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(url);
    if (cached) return Promise.resolve(cached);
    const pending = this.bufferRequests.get(url);
    if (pending) return pending;
    const failedAt = this.bufferFailures.get(url);
    if (failedAt !== undefined && Date.now() - failedAt < FAILURE_BACKOFF_MS) return Promise.resolve(null);

    const request = (async (): Promise<AudioBuffer | null> => {
      try {
        const response = await fetch(url, {
          method: "GET",
          credentials: "include",
          cache: "no-store",
          headers: { Accept: "audio/*" },
        });
        if (!response.ok) throw new Error(`Feedback sound request failed with ${response.status}`);
        const data = await response.arrayBuffer();
        if (data.byteLength === 0) throw new Error("Empty feedback sound");
        const buffer = await ctx.decodeAudioData(data);
        if (this.ctx === ctx) this.buffers.set(url, buffer);
        return buffer;
      } catch {
        this.bufferFailures.set(url, Date.now());
        return null;
      } finally {
        this.bufferRequests.delete(url);
      }
    })();
    this.bufferRequests.set(url, request);
    return request;
  }

  private async preload(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    const urls = new Set<string>();
    for (const sound of this.soundByEvent.values()) urls.add(sound.url);
    await Promise.all(Array.from(urls, (url) => this.loadBuffer(url, ctx)));
  }

  private handleGesture = (): void => {
    if (this.disposed || typeof window === "undefined") return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ??
        (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      try {
        this.ctx = new AudioCtor();
      } catch {
        this.ctx = null;
        return;
      }
      try {
        void this.ctx.resume().catch(() => undefined);
      } catch {
        // The cue scheduling below is harmless while the context is suspended.
      }
      void this.preload();
      return;
    }
    if (this.ctx.state !== "running") {
      try {
        void this.ctx.resume().catch(() => undefined);
      } catch {
        // Ignore resume failures; the next gesture may still unlock audio.
      }
    }
  };

  private createVoice(ctx: AudioContext, volume: number): Voice {
    this.stopVoice();
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(volume, ctx.currentTime);
    bus.connect(ctx.destination);
    const voice: Voice = { bus, sources: [], endsAt: ctx.currentTime, cleanupTimer: null };
    this.voice = voice;
    return voice;
  }

  private stopVoice(fadeSeconds = 0.03): void {
    const voice = this.voice;
    if (!voice) return;
    this.voice = null;
    if (voice.cleanupTimer !== null) {
      window.clearTimeout(voice.cleanupTimer);
      voice.cleanupTimer = null;
    }

    const ctx = this.ctx;
    if (ctx) {
      const now = ctx.currentTime;
      try {
        const gain = voice.bus.gain;
        const current = Math.max(0.0001, gain.value);
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(current, now);
        gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds);
      } catch {
        // Best-effort fade only.
      }
      for (const source of voice.sources) {
        try {
          source.stop(now + fadeSeconds + 0.01);
        } catch {
          // The source may already have ended.
        }
      }
    } else {
      for (const source of voice.sources) {
        try {
          source.stop();
        } catch {
          // The context is gone; disconnecting below is enough.
        }
      }
    }
    window.setTimeout(() => this.disconnectVoice(voice), Math.ceil(fadeSeconds * 1000) + 90);
  }

  private disconnectVoice(voice: Voice): void {
    for (const source of voice.sources) {
      try {
        source.onended = null;
        source.disconnect();
      } catch {
        // Already disconnected.
      }
    }
    try {
      voice.bus.disconnect();
    } catch {
      // Already disconnected.
    }
  }

  private scheduleCleanup(voice: Voice): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (voice.cleanupTimer !== null) window.clearTimeout(voice.cleanupTimer);
    const remainingMs = Math.max(0, voice.endsAt - ctx.currentTime) * 1000;
    voice.cleanupTimer = window.setTimeout(() => {
      voice.cleanupTimer = null;
      if (this.voice === voice) this.voice = null;
      this.disconnectVoice(voice);
    }, remainingMs + 350);
  }

  private tone(
    voice: Voice,
    ctx: AudioContext,
    frequency: number,
    offsetSeconds: number,
    durationSeconds: number,
    options: { type?: OscillatorType; level?: number; attack?: number } = {},
  ): void {
    const { type = "sine", level = 0.22, attack = 0.018 } = options;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + 0.02 + offsetSeconds;
    const end = start + durationSeconds;

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), start + Math.min(attack, durationSeconds * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    oscillator.connect(gain);
    gain.connect(voice.bus);
    oscillator.start(start);
    oscillator.stop(end + 0.04);
    oscillator.onended = () => {
      try {
        gain.disconnect();
      } catch {
        // Already disconnected.
      }
    };
    voice.sources.push(oscillator);
    voice.endsAt = Math.max(voice.endsAt, end + 0.06);
  }

  private synthesize(voice: Voice, ctx: AudioContext, event: FeedbackEvent): void {
    switch (event) {
      case "correct":
        // C5 → E5 → G5 with a tiny C6 sparkle: rising, gentle, under a second.
        this.tone(voice, ctx, 523.25, 0, 0.26, { type: "sine", level: 0.25 });
        this.tone(voice, ctx, 659.25, 0.07, 0.28, { type: "sine", level: 0.23 });
        this.tone(voice, ctx, 783.99, 0.14, 0.4, { type: "sine", level: 0.23 });
        this.tone(voice, ctx, 1046.5, 0.22, 0.4, { type: "sine", level: 0.075, attack: 0.03 });
        break;
      case "wrong":
        // Two low, muted notes descending: a hint, not a buzzer.
        this.tone(voice, ctx, 246.94, 0, 0.19, { type: "triangle", level: 0.2 });
        this.tone(voice, ctx, 185.0, 0.125, 0.3, { type: "triangle", level: 0.2 });
        break;
      case "combo": {
        // C major arpeggio climbing into a bright tail.
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
        notes.forEach((frequency, index) => {
          this.tone(voice, ctx, frequency, index * 0.062, index === notes.length - 1 ? 0.44 : 0.28, {
            type: index % 2 === 0 ? "triangle" : "sine",
            level: index === notes.length - 1 ? 0.12 : 0.17,
          });
        });
        break;
      }
      case "exam_start":
        // Soft rising fifth.
        this.tone(voice, ctx, 392.0, 0, 0.5, { type: "sine", level: 0.22 });
        this.tone(voice, ctx, 587.33, 0.17, 0.62, { type: "sine", level: 0.2 });
        break;
      case "exam_end":
        // Slow descending G-major triad.
        this.tone(voice, ctx, 587.33, 0, 0.36, { type: "sine", level: 0.2 });
        this.tone(voice, ctx, 493.88, 0.14, 0.42, { type: "sine", level: 0.19 });
        this.tone(voice, ctx, 392.0, 0.28, 0.72, { type: "sine", level: 0.2 });
        break;
      case "task_complete":
        // Warm C-major chord, lightly strummed.
        this.tone(voice, ctx, 261.63, 0, 0.92, { type: "sine", level: 0.13, attack: 0.03 });
        this.tone(voice, ctx, 329.63, 0.055, 0.9, { type: "sine", level: 0.11, attack: 0.03 });
        this.tone(voice, ctx, 392.0, 0.11, 0.88, { type: "sine", level: 0.11, attack: 0.03 });
        this.tone(voice, ctx, 523.25, 0.165, 0.82, { type: "sine", level: 0.12 });
        this.tone(voice, ctx, 659.25, 0.23, 0.62, { type: "sine", level: 0.065, attack: 0.03 });
        break;
    }
  }

  private playBuffer(voice: Voice, ctx: AudioContext, buffer: AudioBuffer): void {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(voice.bus);
    const start = ctx.currentTime + 0.01;
    source.start(start);
    voice.sources.push(source);
    voice.endsAt = Math.max(voice.endsAt, start + buffer.duration + 0.05);
  }
}
