import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAccount } from "../../app/AccountProvider";
import { ApiError, apiRequest } from "../../lib/api";
import {
  FeedbackLayer,
  type BurstEffect,
  type CelebrationLevel,
  type FeedbackEffect,
  type WrongEffect,
} from "./FeedbackLayer";
import {
  FeedbackEngine,
  isFeedbackEvent,
  type FeedbackEvent,
  type FeedbackSound,
} from "./engine";

export { FEEDBACK_EVENT_LABELS, FEEDBACK_EVENTS, isFeedbackEvent } from "./engine";
export type { FeedbackEvent, FeedbackSound } from "./engine";

export type AnimationIntensity = "subtle" | "balanced" | "energetic";
export type AnimationFrequency = "low" | "normal" | "high";
export type HapticStrength = "light" | "medium";

export type FeedbackSettings = {
  soundEnabled: boolean;
  correctSoundEnabled: boolean;
  wrongSoundEnabled: boolean;
  volume: number;
  fireworksEnabled: boolean;
  emojiEnabled: boolean;
  animationIntensity: AnimationIntensity;
  animationFrequency: AnimationFrequency;
  hapticsEnabled: boolean;
  hapticStrength: HapticStrength;
  visualShakeFallback: boolean;
  comboRewardsEnabled: boolean;
  comboSmallThreshold: number;
  comboMediumThreshold: number;
  comboLargeThreshold: number;
};

export type FeedbackPatch = Partial<FeedbackSettings>;

export const DEFAULT_FEEDBACK_SETTINGS: FeedbackSettings = {
  soundEnabled: true,
  correctSoundEnabled: true,
  wrongSoundEnabled: true,
  volume: 0.65,
  fireworksEnabled: true,
  emojiEnabled: true,
  animationIntensity: "balanced",
  animationFrequency: "normal",
  hapticsEnabled: true,
  hapticStrength: "light",
  visualShakeFallback: true,
  comboRewardsEnabled: true,
  comboSmallThreshold: 3,
  comboMediumThreshold: 5,
  comboLargeThreshold: 10,
};

type FeedbackResponse = { settings: FeedbackSettings; sounds: FeedbackSound[] };
type SoundUploadResponse = { sound: FeedbackSound; sounds: FeedbackSound[] };
type SoundDeleteResponse = { sounds: FeedbackSound[] };

export function feedbackErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.fieldErrors) {
      const fieldMessage = Object.values(error.fieldErrors).find((message) => Boolean(message));
      if (fieldMessage) return fieldMessage;
    }
    return error.message || "反馈设置请求失败，请稍后再试。";
  }
  if (error instanceof Error && error.message) return error.message;
  return "反馈设置暂时无法保存，请稍后再试。";
}

export type FeedbackContextValue = {
  settings: FeedbackSettings;
  sounds: FeedbackSound[];
  loaded: boolean;
  loading: boolean;
  loadError: string | null;
  /** Optimistically applies the patch, then persists it. Reverts to the last server state when the PATCH fails. */
  update: (patch: FeedbackPatch) => Promise<FeedbackSettings>;
  uploadSound: (event: FeedbackEvent, file: File) => Promise<FeedbackSound>;
  removeSound: (event: FeedbackEvent) => Promise<void>;
  /** Plays the cue (respecting master volume) plus a visual preview for correct / wrong / combo. Never vibrates. */
  preview: (event: FeedbackEvent) => Promise<void>;
  /** Full answer feedback: sound + celebration/wrong visuals + haptics or shake fallback. */
  playAnswer: (correct: boolean, combo?: number) => void;
  /** Plays only the audio cue for any event (no visuals, no haptics). */
  playEvent: (event: FeedbackEvent) => void;
  reload: () => Promise<void>;
};

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

const MAX_EFFECTS = 5;
const BURST_RANGES: Record<CelebrationLevel, readonly [number, number]> = {
  small: [6, 12],
  medium: [20, 40],
  large: [50, 90],
};
const BURST_BASE: Record<CelebrationLevel, number> = { small: 9, medium: 28, large: 64 };
const BURST_DURATION: Record<CelebrationLevel, number> = { small: 1150, medium: 1400, large: 1750 };
const INTENSITY_SCALE: Record<CelebrationLevel, Record<AnimationIntensity, number>> = {
  small: { subtle: 0.7, balanced: 1, energetic: 1.3 },
  medium: { subtle: 0.72, balanced: 1, energetic: 1.35 },
  large: { subtle: 0.82, balanced: 1, energetic: 1.3 },
};
const FREQUENCY_SCALE: Record<AnimationFrequency, number> = { low: 0.85, normal: 1, high: 1.35 };

function burstCounts(level: CelebrationLevel, settings: FeedbackSettings): { particleCount: number; emojiCount: number } {
  const [min, max] = BURST_RANGES[level];
  const raw =
    BURST_BASE[level] * INTENSITY_SCALE[level][settings.animationIntensity] * FREQUENCY_SCALE[settings.animationFrequency];
  const particleCount = settings.fireworksEnabled
    ? Math.min(max, Math.max(min, Math.round(raw)))
    : 0;

  let emojiCount = 0;
  if (settings.emojiEnabled) {
    const baseEmojis = settings.fireworksEnabled
      ? level === "small"
        ? 2
        : level === "medium"
          ? 4
          : 8
      : level === "small"
        ? 3
        : level === "medium"
          ? 6
          : 11;
    const intensityScale = settings.animationIntensity === "subtle" ? 0.8 : settings.animationIntensity === "energetic" ? 1.25 : 1;
    const frequencyScale = settings.animationFrequency === "high" ? 1.25 : 1;
    emojiCount = Math.min(14, Math.max(1, Math.round(baseEmojis * intensityScale * frequencyScale)));
  }

  return { particleCount, emojiCount };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function createSeed(): number {
  return ((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

function hapticPattern(
  kind: "correct" | "wrong",
  level: CelebrationLevel,
  strength: HapticStrength,
  combo: number,
): number[] {
  const strengthScale = strength === "medium" ? 1.6 : 1;
  if (kind === "wrong") return [Math.round(22 * strengthScale)];

  const levelScale = level === "large" ? 1.3 : level === "medium" ? 1.15 : 1;
  const comboBoost = Math.min(1.3, 1 + Math.max(0, combo) * 0.015);
  const pulse = Math.max(8, Math.round(10 * strengthScale * levelScale * comboBoost));
  if (level === "large") return [pulse, 36, pulse, 36, Math.round(pulse * 1.25)];
  if (level === "medium") return [pulse, 30, Math.round(pulse * 1.1)];
  return [pulse];
}

type FeedbackCustomEventDetail = { event?: unknown; combo?: unknown };

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const { status, account } = useAccount();
  const userId = account?.user.id ?? null;

  const [settings, setSettings] = useState<FeedbackSettings>(DEFAULT_FEEDBACK_SETTINGS);
  const [sounds, setSounds] = useState<FeedbackSound[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [effects, setEffects] = useState<FeedbackEffect[]>([]);

  const statusRef = useRef(status);
  statusRef.current = status;
  const settingsRef = useRef(settings);
  const serverSettingsRef = useRef<FeedbackSettings>(DEFAULT_FEEDBACK_SETTINGS);
  const soundsRef = useRef<FeedbackSound[]>([]);
  const engineRef = useRef<FeedbackEngine | null>(null);

  const authEpochRef = useRef(0);
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const pendingUpdatesRef = useRef(0);

  const effectIdRef = useRef(0);
  const effectTimersRef = useRef(new Map<number, number>());

  const applySettings = useCallback((next: FeedbackSettings) => {
    settingsRef.current = next;
    setSettings(next);
  }, []);

  const applySounds = useCallback((next: FeedbackSound[]) => {
    soundsRef.current = next;
    setSounds(next);
  }, []);

  const ensureEngine = useCallback((): FeedbackEngine => {
    if (!engineRef.current) engineRef.current = new FeedbackEngine();
    engineRef.current.init();
    return engineRef.current;
  }, []);

  const clearEffects = useCallback(() => {
    for (const timer of effectTimersRef.current.values()) window.clearTimeout(timer);
    effectTimersRef.current.clear();
    setEffects([]);
  }, []);

  const pushEffect = useCallback((effect: FeedbackEffect) => {
    setEffects((previous) => [...previous, effect].slice(-MAX_EFFECTS));
    const timer = window.setTimeout(() => {
      effectTimersRef.current.delete(effect.id);
      setEffects((previous) => previous.filter((item) => item.id !== effect.id));
    }, effect.durationMs);
    effectTimersRef.current.set(effect.id, timer);
  }, []);

  const enqueueBurst = useCallback(
    (level: CelebrationLevel, combo: number, options: { ignoreFrequency?: boolean } = {}) => {
      const current = settingsRef.current;
      if (!current.fireworksEnabled && !current.emojiEnabled) return;
      if (!options.ignoreFrequency && current.animationFrequency === "low" && level !== "large") return;
      if (prefersReducedMotion()) return;

      const counts = burstCounts(level, current);
      effectIdRef.current += 1;
      const effect: BurstEffect = {
        id: effectIdRef.current,
        kind: "burst",
        level,
        combo: current.comboRewardsEnabled ? Math.max(0, Math.floor(combo)) : 0,
        particleCount: counts.particleCount,
        emojiCount: counts.emojiCount,
        seed: createSeed(),
        durationMs: BURST_DURATION[level],
      };
      pushEffect(effect);
    },
    [pushEffect],
  );

  const enqueueWrong = useCallback(
    (options: { ignoreFrequency?: boolean } = {}) => {
      const current = settingsRef.current;
      if (!current.fireworksEnabled && !current.emojiEnabled) return;
      if (!options.ignoreFrequency && current.animationFrequency === "low") return;
      if (prefersReducedMotion()) return;

      effectIdRef.current += 1;
      const effect: WrongEffect = {
        id: effectIdRef.current,
        kind: "wrong",
        seed: createSeed(),
        durationMs: 760,
      };
      pushEffect(effect);
    },
    [pushEffect],
  );

  const enqueueShake = useCallback(() => {
    if (prefersReducedMotion()) return;
    effectIdRef.current += 1;
    pushEffect({ id: effectIdRef.current, kind: "shake", seed: createSeed(), durationMs: 320 });
  }, [pushEffect]);

  const playAnswer = useCallback(
    (correct: boolean, combo = 0) => {
      if (statusRef.current !== "authenticated") return;
      const current = settingsRef.current;
      const engine = engineRef.current;
      const kind: "correct" | "wrong" = correct ? "correct" : "wrong";
      const singleSoundEnabled = kind === "correct" ? current.correctSoundEnabled : current.wrongSoundEnabled;

      if (engine && current.soundEnabled && singleSoundEnabled) {
        void engine.play(kind, { volume: current.volume });
      }

      const safeCombo = Number.isFinite(combo) ? Math.max(0, Math.floor(combo)) : 0;
      let level: CelebrationLevel = "small";
      if (kind === "correct" && current.comboRewardsEnabled) {
        if (safeCombo >= current.comboLargeThreshold) level = "large";
        else if (safeCombo >= current.comboMediumThreshold) level = "medium";
        else if (safeCombo >= current.comboSmallThreshold) level = "small";
      }

      if (kind === "correct") enqueueBurst(level, safeCombo);
      else enqueueWrong();

      if (current.hapticsEnabled) {
        const canVibrate = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
        if (canVibrate) {
          try {
            navigator.vibrate(hapticPattern(kind, level, current.hapticStrength, safeCombo));
          } catch {
            // Vibration is best-effort and may be blocked by the browser or device policy.
          }
        } else if (current.visualShakeFallback) {
          enqueueShake();
        }
      }
    },
    [enqueueBurst, enqueueShake, enqueueWrong],
  );

  const playEvent = useCallback((event: FeedbackEvent) => {
    if (statusRef.current !== "authenticated") return;
    const current = settingsRef.current;
    const engine = engineRef.current;
    if (!engine || !current.soundEnabled) return;
    if (event === "correct" && !current.correctSoundEnabled) return;
    if (event === "wrong" && !current.wrongSoundEnabled) return;
    void engine.play(event, { volume: current.volume });
  }, []);

  const preview = useCallback(
    async (event: FeedbackEvent): Promise<void> => {
      if (statusRef.current !== "authenticated") return;
      const current = settingsRef.current;
      // Previews are intentionally allowed while the master switch is off so a user can audition a sound before
      // turning it on. They still respect master volume, visual toggles, reduced motion and never vibrate.
      if (event === "correct") {
        enqueueBurst("small", 0, { ignoreFrequency: true });
      } else if (event === "wrong") {
        enqueueWrong({ ignoreFrequency: true });
      } else if (event === "combo") {
        const sampleCombo = current.comboMediumThreshold;
        enqueueBurst("medium", current.comboRewardsEnabled ? sampleCombo : 0, { ignoreFrequency: true });
      }

      const engine = engineRef.current;
      if (engine && current.volume > 0) await engine.preview(event, current.volume);
    },
    [enqueueBurst, enqueueWrong],
  );

  const enqueueMutation = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const epoch = authEpochRef.current;
    const run = queueRef.current.then(() => {
      if (epoch !== authEpochRef.current) {
        throw new ApiError(409, "FEEDBACK_SESSION_CHANGED", "登录状态已变化，请重新操作。");
      }
      return task();
    });
    queueRef.current = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }, []);

  const update = useCallback(
    async (patch: FeedbackPatch): Promise<FeedbackSettings> => {
      if (statusRef.current !== "authenticated") {
        throw new ApiError(401, "AUTH_REQUIRED", "请先登录后再调整反馈设置。");
      }
      const epoch = authEpochRef.current;
      applySettings({ ...settingsRef.current, ...patch });
      pendingUpdatesRef.current += 1;

      const request = enqueueMutation(() =>
        apiRequest<FeedbackResponse>("/me/feedback", { method: "PATCH", body: patch }),
      );
      try {
        const result = await request;
        if (epoch === authEpochRef.current) {
          // Every successful response reflects the server state after that queued patch, so it is safe to keep as
          // the rollback point even if a newer optimistic patch is still pending.
          serverSettingsRef.current = result.settings;
          pendingUpdatesRef.current = Math.max(0, pendingUpdatesRef.current - 1);
          if (pendingUpdatesRef.current === 0) {
            applySettings(result.settings);
            applySounds(result.sounds);
            ensureEngine().setSounds(result.sounds);
          }
        }
        return result.settings;
      } catch (error) {
        if (epoch === authEpochRef.current) {
          pendingUpdatesRef.current = Math.max(0, pendingUpdatesRef.current - 1);
          if (pendingUpdatesRef.current === 0) applySettings(serverSettingsRef.current);
          if (!(error instanceof ApiError)) {
            throw new ApiError(0, "FEEDBACK_UPDATE_FAILED", "反馈设置暂时无法保存，请稍后再试。");
          }
        }
        throw error;
      }
    },
    [applySettings, applySounds, enqueueMutation, ensureEngine],
  );

  const uploadSound = useCallback(
    async (event: FeedbackEvent, file: File): Promise<FeedbackSound> => {
      if (statusRef.current !== "authenticated") {
        throw new ApiError(401, "AUTH_REQUIRED", "请先登录后再上传音效。");
      }
      const epoch = authEpochRef.current;
      const formData = new FormData();
      formData.append("sound", file, file.name);
      const result = await enqueueMutation(() =>
        apiRequest<SoundUploadResponse>(`/me/feedback/sounds/${event}`, { method: "POST", formData }),
      );
      if (epoch === authEpochRef.current) {
        applySounds(result.sounds);
        // The event URL is stable across replacements, so force any previously decoded buffer to be discarded.
        ensureEngine().setSounds(result.sounds, true);
      }
      return result.sound;
    },
    [applySounds, enqueueMutation, ensureEngine],
  );

  const removeSound = useCallback(
    async (event: FeedbackEvent): Promise<void> => {
      if (statusRef.current !== "authenticated") {
        throw new ApiError(401, "AUTH_REQUIRED", "请先登录后再移除音效。");
      }
      const epoch = authEpochRef.current;
      const result = await enqueueMutation(() =>
        apiRequest<SoundDeleteResponse>(`/me/feedback/sounds/${event}`, { method: "DELETE" }),
      );
      if (epoch !== authEpochRef.current) return;
      // A successful deletion returns the full remaining list. If there was nothing to delete the API answers with
      // an empty list instead, so never let that wipe other locally-known sounds.
      const next =
        result.sounds.length > 0
          ? result.sounds
          : soundsRef.current.filter((sound) => sound.eventKey !== event);
      applySounds(next);
      ensureEngine().setSounds(next, true);
    },
    [applySounds, enqueueMutation, ensureEngine],
  );

  const reload = useCallback(async (): Promise<void> => {
    if (statusRef.current !== "authenticated") return;
    const epoch = authEpochRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await apiRequest<FeedbackResponse>("/me/feedback");
      if (epoch !== authEpochRef.current) return;
      serverSettingsRef.current = result.settings;
      applySettings(result.settings);
      applySounds(result.sounds);
      ensureEngine().setSounds(result.sounds);
      setLoaded(true);
    } catch (error) {
      if (epoch !== authEpochRef.current) return;
      setLoadError(feedbackErrorMessage(error));
    } finally {
      if (epoch === authEpochRef.current) setLoading(false);
    }
  }, [applySettings, applySounds, ensureEngine]);

  // Lifecycle: load once per authenticated account, reset everything on logout and avoid responses from an old
  // session leaking into the next account.
  useEffect(() => {
    const epoch = ++authEpochRef.current;
    pendingUpdatesRef.current = 0;
    queueRef.current = Promise.resolve();
    let cancelled = false;

    if (status !== "authenticated") {
      engineRef.current?.dispose();
      serverSettingsRef.current = DEFAULT_FEEDBACK_SETTINGS;
      applySettings(DEFAULT_FEEDBACK_SETTINGS);
      applySounds([]);
      setLoaded(false);
      setLoading(false);
      setLoadError(null);
      clearEffects();
      return () => {
        cancelled = true;
      };
    }

    const engine = ensureEngine();
    engine.dispose();
    engine.init();
    serverSettingsRef.current = DEFAULT_FEEDBACK_SETTINGS;
    applySettings(DEFAULT_FEEDBACK_SETTINGS);
    applySounds([]);
    setLoaded(false);
    setLoading(true);
    setLoadError(null);
    clearEffects();

    void (async () => {
      try {
        const result = await apiRequest<FeedbackResponse>("/me/feedback");
        if (cancelled || epoch !== authEpochRef.current) return;
        serverSettingsRef.current = result.settings;
        applySettings(result.settings);
        applySounds(result.sounds);
        engine.setSounds(result.sounds);
        setLoaded(true);
        setLoading(false);
      } catch (error) {
        if (cancelled || epoch !== authEpochRef.current) return;
        setLoadError(feedbackErrorMessage(error));
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [status, userId, applySettings, applySounds, clearEffects, ensureEngine]);

  // Global practice/answer integration. Other agents dispatch `study-os:feedback` with { event, combo? } and must
  // not depend on feedback succeeding; this listener never throws back into their event dispatch.
  useEffect(() => {
    if (status !== "authenticated") return;
    const onFeedback = (raw: Event) => {
      const detail = (raw as CustomEvent<FeedbackCustomEventDetail | undefined>).detail;
      if (!detail || typeof detail !== "object") return;
      const combo = typeof detail.combo === "number" && Number.isFinite(detail.combo) ? detail.combo : 0;
      if (detail.event === "correct") playAnswer(true, combo);
      else if (detail.event === "wrong") playAnswer(false, combo);
      else if (isFeedbackEvent(detail.event)) playEvent(detail.event);
    };
    window.addEventListener("study-os:feedback", onFeedback);
    return () => window.removeEventListener("study-os:feedback", onFeedback);
  }, [status, playAnswer, playEvent]);

  // Unmount cleanup only. Effect re-runs caused by auth changes are handled above.
  useEffect(() => {
    return () => {
      authEpochRef.current += 1;
      engineRef.current?.dispose();
      for (const timer of effectTimersRef.current.values()) window.clearTimeout(timer);
      effectTimersRef.current.clear();
    };
  }, []);

  const value = useMemo<FeedbackContextValue>(
    () => ({
      settings,
      sounds,
      loaded,
      loading,
      loadError,
      update,
      uploadSound,
      removeSound,
      preview,
      playAnswer,
      playEvent,
      reload,
    }),
    [settings, sounds, loaded, loading, loadError, update, uploadSound, removeSound, preview, playAnswer, playEvent, reload],
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {status === "authenticated" ? <FeedbackLayer effects={effects} /> : null}
    </FeedbackContext.Provider>
  );
}

export function useFeedback(): FeedbackContextValue {
  const context = useContext(FeedbackContext);
  if (!context) throw new Error("useFeedback must be used inside FeedbackProvider");
  return context;
}
