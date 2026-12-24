import {
  Accessibility,
  CircleAlert,
  Info,
  LoaderCircle,
  Play,
  Sparkles,
  Trash2,
  Upload,
  Vibrate,
  Volume2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useToast } from "../../app/ToastProvider";
import { Button } from "../../components/ui/Button";
import { Field, Input, Select } from "../../components/ui/Form";
import {
  FEEDBACK_EVENTS,
  FEEDBACK_EVENT_LABELS,
  useFeedback,
  type AnimationFrequency,
  type AnimationIntensity,
  type FeedbackEvent,
  type FeedbackPatch,
  type HapticStrength,
} from "../../features/feedback/FeedbackProvider";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";

type BooleanSettingKey =
  | "soundEnabled"
  | "correctSoundEnabled"
  | "wrongSoundEnabled"
  | "fireworksEnabled"
  | "emojiEnabled"
  | "hapticsEnabled"
  | "visualShakeFallback"
  | "comboRewardsEnabled";

type ThresholdKey = "small" | "medium" | "large";
type ThresholdDraft = Record<ThresholdKey, string>;
type ThresholdValues = Record<ThresholdKey, number>;

const THRESHOLD_FIELDS = [
  { key: "small", label: "小连击阈值", max: 50 },
  { key: "medium", label: "中连击阈值", max: 50 },
  { key: "large", label: "大连击阈值", max: 99 },
] as const;

const EVENT_HELP: Record<FeedbackEvent, string> = {
  correct: "上行三音的轻柔回应；连对达到阈值后会升级成更大的庆祝。",
  wrong: "低沉的两音提示，配合短暂而克制的视觉反馈，不放大错误。",
  combo: "连对达到阈值时的上行琶音奖励，可单独替换成自己的音效。",
  exam_start: "开始考试时的柔和上行提示，不触发庆祝动画与震动。",
  exam_end: "结束考试后的舒缓下行提示，帮助把注意力收回来。",
  task_complete: "完成任务时的温暖大三和弦，标记一项真实完成的任务。",
};

function validateThresholds(draft: ThresholdDraft): { ok: true; value: ThresholdValues } | { ok: false; message: string } {
  if (![draft.small, draft.medium, draft.large].every((value) => /^\d+$/.test(value.trim()))) {
    return { ok: false, message: "连击阈值请填写整数。" };
  }
  const small = Number(draft.small);
  const medium = Number(draft.medium);
  const large = Number(draft.large);
  if (small < 1 || small > 50 || medium < 1 || medium > 50 || large < 1 || large > 99) {
    return { ok: false, message: "小、中阈值请填写 1–50 的整数，大阈值请填写 1–99 的整数。" };
  }
  if (!(small < medium && medium < large)) {
    return { ok: false, message: "连击阈值需要满足：小 < 中 < 大。" };
  }
  return { ok: true, value: { small, medium, large } };
}

function describeError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.fieldErrors) {
      const fieldMessage = Object.values(error.fieldErrors).find((message) => Boolean(message));
      if (fieldMessage) return fieldMessage;
    }
    return error.message || fallback;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function SectionHeading({
  index,
  id,
  title,
  aside,
}: {
  index: string;
  id: string;
  title: string;
  aside?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
      <div className="flex items-baseline gap-3">
        <span className="font-mono text-[0.56rem] tracking-[0.16em] text-accent">{index}</span>
        <h2 id={id} className="font-serif text-[1.45rem] font-semibold tracking-[-0.025em] text-ink">
          {title}
        </h2>
      </div>
      {aside ? <p className="text-[0.7rem] text-muted">{aside}</p> : null}
    </div>
  );
}

function ToggleRow({
  settingKey,
  label,
  description,
  checked,
  onChange,
  icon,
}: {
  settingKey: BooleanSettingKey;
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  icon?: ReactNode;
}) {
  const switchId = `feedback-toggle-${settingKey}`;
  const labelId = `${switchId}-label`;
  const descId = `${switchId}-desc`;
  return (
    <div className="flex items-start justify-between gap-4 rounded-[16px] border border-line bg-surface-raised/60 px-4 py-3.5 transition-colors duration-200">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {icon ? (
            <span className="shrink-0 text-accent" aria-hidden="true">
              {icon}
            </span>
          ) : null}
          <span id={labelId} className="text-[0.82rem] font-semibold text-ink">
            {label}
          </span>
        </div>
        <p id={descId} className="mt-1 text-[0.7rem] leading-5 text-muted">
          {description}
        </p>
      </div>
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={descId}
        data-testid={switchId}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border px-[2px] transition-colors duration-200",
          checked ? "border-accent bg-accent" : "border-line-strong bg-ink/10",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "block size-4 rounded-full bg-[#fffaf2] shadow-[0_1px_3px_rgba(0,0,0,0.28)] transition-transform duration-200",
            checked ? "translate-x-[20px]" : "translate-x-0",
          )}
        />
      </button>
    </div>
  );
}

function InfoNote({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warning" }) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-[12px] border px-3.5 py-2.5 text-[0.71rem] leading-5",
        tone === "warning"
          ? "border-clay/25 bg-clay-wash text-clay"
          : "border-line bg-surface-raised/70 text-ink-soft",
      )}
    >
      {tone === "warning" ? (
        <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Info className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1 space-y-1">{children}</div>
    </div>
  );
}

export function FeedbackSettingsPage() {
  const { showToast } = useToast();
  const {
    settings,
    sounds,
    loaded,
    loading,
    loadError,
    update,
    uploadSound,
    removeSound,
    preview,
    reload,
  } = useFeedback();

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [volume, setVolume] = useState(settings.volume);
  const [thresholdDraft, setThresholdDraft] = useState<ThresholdDraft>(() => ({
    small: String(settings.comboSmallThreshold),
    medium: String(settings.comboMediumThreshold),
    large: String(settings.comboLargeThreshold),
  }));
  const [thresholdError, setThresholdError] = useState("");
  const volumeTimerRef = useRef<number | null>(null);
  const thresholdTimerRef = useRef<number | null>(null);

  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [soundBusy, setSoundBusy] = useState<Partial<Record<FeedbackEvent, "uploading" | "removing">>>({});
  const [soundErrors, setSoundErrors] = useState<Partial<Record<FeedbackEvent, string>>>({});
  const fileInputRefs = useRef<Partial<Record<FeedbackEvent, HTMLInputElement | null>>>({});

  const soundByEvent = useMemo(() => new Map(sounds.map((sound) => [sound.eventKey, sound])), [sounds]);

  // Keep the debounced draft controls in sync with confirmed/rolled-back server values, but never overwrite a
  // value while the user still has an uncommitted edit waiting for its debounce.
  useEffect(() => {
    if (volumeTimerRef.current !== null) return;
    setVolume(settings.volume);
  }, [settings.volume]);

  useEffect(() => {
    if (thresholdTimerRef.current !== null) return;
    setThresholdDraft({
      small: String(settings.comboSmallThreshold),
      medium: String(settings.comboMediumThreshold),
      large: String(settings.comboLargeThreshold),
    });
    setThresholdError("");
  }, [settings.comboSmallThreshold, settings.comboMediumThreshold, settings.comboLargeThreshold]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleChange = () => setReducedMotion(media.matches);
    setReducedMotion(media.matches);
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, []);

  useEffect(
    () => () => {
      if (volumeTimerRef.current !== null) window.clearTimeout(volumeTimerRef.current);
      if (thresholdTimerRef.current !== null) window.clearTimeout(thresholdTimerRef.current);
    },
    [],
  );

  async function persist(patch: FeedbackPatch, successMessage: string): Promise<boolean> {
    try {
      await update(patch);
      showToast(successMessage, "success");
      return true;
    } catch (error) {
      showToast(describeError(error, "保存失败，请稍后重试。"), "warning");
      return false;
    }
  }

  function handleToggle(key: BooleanSettingKey, value: boolean) {
    let message = "反馈设置已保存。";
    if (key === "soundEnabled") message = value ? "已开启反馈音效。" : "已关闭反馈音效，答题时不再播放声音。";
    else if (key === "correctSoundEnabled") message = value ? "已开启答对音效。" : "已关闭答对音效。";
    else if (key === "wrongSoundEnabled") message = value ? "已开启答错音效。" : "已关闭答错音效。";
    else if (key === "fireworksEnabled") message = value ? "已开启粒子与烟花。" : "已关闭粒子与烟花。";
    else if (key === "emojiEnabled") message = value ? "已开启 Emoji 点缀。" : "已关闭 Emoji 点缀。";
    else if (key === "hapticsEnabled") message = value ? "已开启触感反馈。" : "已关闭触感反馈。";
    else if (key === "visualShakeFallback") message = value ? "已开启视觉震动替代。" : "已关闭视觉震动替代。";
    else if (key === "comboRewardsEnabled") message = value ? "已开启连击奖励。" : "已关闭连击奖励，答对只保留小庆祝。";
    void persist({ [key]: value } as FeedbackPatch, message);
  }

  function handleVolumeChange(next: number) {
    const clamped = Math.min(1, Math.max(0, Number.isFinite(next) ? Math.round(next * 100) / 100 : 0));
    setVolume(clamped);
    if (volumeTimerRef.current !== null) window.clearTimeout(volumeTimerRef.current);
    volumeTimerRef.current = window.setTimeout(() => {
      volumeTimerRef.current = null;
      if (Math.abs(clamped - settingsRef.current.volume) < 0.005) return;
      void update({ volume: clamped })
        .then(() => showToast(`主音量已保存为 ${Math.round(clamped * 100)}%。`, "success"))
        .catch((error: unknown) => showToast(describeError(error, "音量保存失败，请稍后重试。"), "warning"));
    }, 350);
  }

  function handleThresholdChange(field: ThresholdKey, raw: string) {
    const nextDraft = { ...thresholdDraft, [field]: raw };
    setThresholdDraft(nextDraft);
    setThresholdError("");
    if (thresholdTimerRef.current !== null) window.clearTimeout(thresholdTimerRef.current);
    thresholdTimerRef.current = window.setTimeout(() => {
      thresholdTimerRef.current = null;
      commitThresholds(nextDraft);
    }, 450);
  }

  function commitThresholds(draft: ThresholdDraft) {
    const parsed = validateThresholds(draft);
    if (!parsed.ok) {
      setThresholdError(parsed.message);
      return;
    }
    setThresholdError("");
    const current = settingsRef.current;
    if (
      parsed.value.small === current.comboSmallThreshold &&
      parsed.value.medium === current.comboMediumThreshold &&
      parsed.value.large === current.comboLargeThreshold
    ) {
      return;
    }
    void update({
      comboSmallThreshold: parsed.value.small,
      comboMediumThreshold: parsed.value.medium,
      comboLargeThreshold: parsed.value.large,
    })
      .then(() => showToast("连击阈值已保存。", "success"))
      .catch((error: unknown) => showToast(describeError(error, "连击阈值保存失败，请稍后重试。"), "warning"));
  }

  function handlePreview(event: FeedbackEvent) {
    void preview(event).catch(() => undefined);
  }

  async function handleUpload(event: FeedbackEvent, file: File | undefined) {
    if (!file) return;
    setSoundErrors((previous) => ({ ...previous, [event]: "" }));
    setSoundBusy((previous) => ({ ...previous, [event]: "uploading" }));
    try {
      await uploadSound(event, file);
      showToast(`已为“${FEEDBACK_EVENT_LABELS[event]}”更新自定义音效。`, "success");
    } catch (error) {
      const message = describeError(error, "上传失败，请稍后重试。");
      setSoundErrors((previous) => ({ ...previous, [event]: message }));
      showToast(message, "warning");
    } finally {
      setSoundBusy((previous) => {
        const next = { ...previous };
        delete next[event];
        return next;
      });
    }
  }

  async function handleRemove(event: FeedbackEvent) {
    setSoundErrors((previous) => ({ ...previous, [event]: "" }));
    setSoundBusy((previous) => ({ ...previous, [event]: "removing" }));
    try {
      await removeSound(event);
      showToast(`已移除“${FEEDBACK_EVENT_LABELS[event]}”的自定义音效，恢复内置合成音。`, "success");
    } catch (error) {
      const message = describeError(error, "移除失败，请稍后重试。");
      setSoundErrors((previous) => ({ ...previous, [event]: message }));
      showToast(message, "warning");
    } finally {
      setSoundBusy((previous) => {
        const next = { ...previous };
        delete next[event];
        return next;
      });
    }
  }

  const previewNotes: string[] = [];
  if (!settings.soundEnabled) {
    previewNotes.push("音效总开关已关闭：正式答题不会播放声音，点击预览仍可按当前主音量试听。");
  }
  if (settings.volume <= 0) {
    previewNotes.push("主音量为 0，预览也不会出声；请先调高主音量。");
  }
  if (reducedMotion) {
    previewNotes.push("系统已开启“减少动态效果”：预览只播放声音，视觉动画会被跳过。");
  }
  if (!settings.fireworksEnabled && !settings.emojiEnabled) {
    previewNotes.push("粒子与 Emoji 均已关闭：预览只播放声音，不显示庆祝动画。");
  }

  if (!loaded) {
    return (
      <section
        className="paper-panel rounded-[22px] px-6 py-10"
        data-testid="feedback-settings-loading"
        aria-busy={loading || !loadError}
      >
        {loadError ? (
          <div role="alert" className="mx-auto max-w-md text-center">
            <span className="mx-auto grid size-10 place-items-center rounded-full bg-clay-wash text-clay">
              <CircleAlert className="size-4" aria-hidden="true" />
            </span>
            <h2 className="mt-3 font-serif text-[1.4rem] font-semibold text-ink">反馈设置暂时无法读取</h2>
            <p className="mt-2 text-[0.78rem] leading-6 text-muted">{loadError}</p>
            <Button className="mt-4" size="sm" variant="secondary" onClick={() => void reload()} disabled={loading}>
              {loading ? "正在重试…" : "重新加载"}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 text-center">
            <LoaderCircle className="size-5 animate-spin text-accent" aria-hidden="true" />
            <p className="text-[0.8rem] text-muted">正在读取你的反馈偏好…</p>
          </div>
        )}
      </section>
    );
  }

  const vibrateSupported = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

  return (
    <div className="flex flex-col gap-7" data-testid="feedback-settings-page">
      {loadError ? (
        <InfoNote tone="warning">
          <p>反馈设置可能不是最新：{loadError}</p>
          <button
            type="button"
            className="font-semibold underline decoration-clay/50 underline-offset-4"
            onClick={() => void reload()}
          >
            重新读取
          </button>
        </InfoNote>
      ) : null}

      <section aria-labelledby="feedback-sound-heading">
        <SectionHeading index="01" id="feedback-sound-heading" title="音效" aside="即时保存 · 全站生效" />
        <p className="mt-2 max-w-2xl text-[0.78rem] leading-6 text-muted">
          答题、考试与任务完成时都有独立的声音反馈。你可以分别关闭答对、答错的声音，并在下方“自定义音效”中替换内置合成音。
        </p>

        <div className="mt-4 grid gap-3">
          <ToggleRow
            settingKey="soundEnabled"
            label="音效总开关"
            description="关闭后所有反馈音效静音；自定义音效与内置音效都不会播放。"
            checked={settings.soundEnabled}
            onChange={(value) => handleToggle("soundEnabled", value)}
            icon={<Volume2 className="size-3.5" aria-hidden="true" />}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <ToggleRow
              settingKey="correctSoundEnabled"
              label="答对音效"
              description="答对时播放上行提示，或你为“答对”上传的音效。"
              checked={settings.correctSoundEnabled}
              onChange={(value) => handleToggle("correctSoundEnabled", value)}
            />
            <ToggleRow
              settingKey="wrongSoundEnabled"
              label="答错音效"
              description="答错时播放低沉的两音提示，或自定义音效。"
              checked={settings.wrongSoundEnabled}
              onChange={(value) => handleToggle("wrongSoundEnabled", value)}
            />
          </div>
        </div>

        <div className="mt-5 max-w-xl">
          <div className="flex items-baseline justify-between gap-4">
            <label htmlFor="feedback-volume" className="text-[0.8rem] font-semibold text-ink-soft">
              主音量
            </label>
            <output htmlFor="feedback-volume" className="font-mono text-[0.72rem] text-ink-soft" aria-live="polite">
              {Math.round(volume * 100)}%
            </output>
          </div>
          <input
            id="feedback-volume"
            data-testid="feedback-volume"
            className="feedback-range mt-2"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            aria-valuetext={`${Math.round(volume * 100)}%`}
            onChange={(event) => handleVolumeChange(Number(event.target.value))}
          />
          <div
            className="flex justify-between font-mono text-[0.56rem] uppercase tracking-[0.12em] text-muted"
            aria-hidden="true"
          >
            <span>静音</span>
            <span>100%</span>
          </div>
          <p className="mt-1.5 text-[0.7rem] leading-5 text-muted">
            只影响反馈音效；系统音量仍会单独生效。拖动后会自动保存。
          </p>
        </div>

        <div className="mt-5 rounded-[16px] border border-line bg-surface-raised/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <h3 className="text-[0.82rem] font-semibold text-ink">预览反馈</h3>
            <p className="text-[0.66rem] text-muted">不触发震动 · 不影响学习记录</p>
          </div>
          <p className="mt-1 text-[0.7rem] leading-5 text-muted">
            点击即可试听当前事件的声音，并按当前设置展示答对、答错与连击的视觉预览。预览始终使用当前主音量。
          </p>
          {previewNotes.length > 0 ? (
            <div className="mt-3 space-y-2" aria-live="polite">
              {previewNotes.map((note) => (
                <InfoNote key={note}>{note}</InfoNote>
              ))}
            </div>
          ) : null}
          <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {FEEDBACK_EVENTS.map((event) => (
              <Button
                key={event}
                variant="secondary"
                size="sm"
                className="w-full justify-between"
                data-testid={`feedback-preview-${event}`}
                onClick={() => handlePreview(event)}
                aria-label={`预览${FEEDBACK_EVENT_LABELS[event]}反馈`}
              >
                <span className="inline-flex items-center gap-2">
                  <Play className="size-3.5" aria-hidden="true" />
                  {FEEDBACK_EVENT_LABELS[event]}
                </span>
                <span className="text-[0.6rem] font-normal text-muted">
                  {soundByEvent.has(event) ? "自定义" : "内置"}
                </span>
              </Button>
            ))}
          </div>
        </div>
      </section>

      <div className="h-px bg-line" />

      <section aria-labelledby="feedback-visual-heading">
        <SectionHeading index="02" id="feedback-visual-heading" title="视觉庆祝" aside="即时保存" />
        <p className="mt-2 max-w-2xl text-[0.78rem] leading-6 text-muted">
          答对时在题目附近给出小庆祝；连对达到阈值后扩大为更多粒子、彩纸与 Emoji。只有大型连击才会铺满整个视口，且整层不会拦截点击。
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <ToggleRow
            settingKey="fireworksEnabled"
            label="粒子与烟花"
            description="光点、星屑和彩纸组成的庆祝动画。"
            checked={settings.fireworksEnabled}
            onChange={(value) => handleToggle("fireworksEnabled", value)}
            icon={<Sparkles className="size-3.5" aria-hidden="true" />}
          />
          <ToggleRow
            settingKey="emojiEnabled"
            label="Emoji 点缀"
            description="少量 ✨ 🎉 🌿 ⭐ 随庆祝升起。"
            checked={settings.emojiEnabled}
            onChange={(value) => handleToggle("emojiEnabled", value)}
          />
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="动画强度" htmlFor="feedback-intensity" hint="调整粒子数量与庆祝的力度，不改变触发条件。">
            <Select
              id="feedback-intensity"
              data-testid="feedback-select-intensity"
              value={settings.animationIntensity}
              onChange={(event) => {
                void persist(
                  { animationIntensity: event.target.value as AnimationIntensity },
                  "动画强度已更新。",
                );
              }}
            >
              <option value="subtle">轻柔 · 少量粒子</option>
              <option value="balanced">均衡 · 推荐</option>
              <option value="energetic">热烈 · 更多粒子</option>
            </Select>
          </Field>
          <Field
            label="动画频率"
            htmlFor="feedback-frequency"
            hint="“低”只在大型连击时显示动画；“高”会增加每次的粒子与 Emoji。"
          >
            <Select
              id="feedback-frequency"
              data-testid="feedback-select-frequency"
              value={settings.animationFrequency}
              onChange={(event) => {
                void persist(
                  { animationFrequency: event.target.value as AnimationFrequency },
                  "动画频率已更新。",
                );
              }}
            >
              <option value="low">低 · 仅大型连击</option>
              <option value="normal">适中 · 答对时小庆祝</option>
              <option value="high">高 · 更多粒子与 Emoji</option>
            </Select>
          </Field>
        </div>

        {reducedMotion ? (
          <div className="mt-4">
            <InfoNote>
              系统已开启“减少动态效果”。答题时仍保留声音与可用触感，但不会显示粒子、Emoji 或画面回弹。
            </InfoNote>
          </div>
        ) : null}
      </section>

      <div className="h-px bg-line" />

      <section aria-labelledby="feedback-haptic-heading">
        <SectionHeading index="03" id="feedback-haptic-heading" title="触感与无障碍" aside="只对答题生效" />
        <p className="mt-2 max-w-2xl text-[0.78rem] leading-6 text-muted">
          支持的移动设备会用短震动回应答对与答错。考试开始、结束和预览不会震动；不支持震动的设备会如实说明，并可改用轻微的视觉回弹。
        </p>

        <div className="mt-4 grid gap-3">
          <ToggleRow
            settingKey="hapticsEnabled"
            label="触感反馈"
            description="答对时轻触一下，连击越高节奏越明显；答错时只有一次短而轻的提示。"
            checked={settings.hapticsEnabled}
            onChange={(value) => handleToggle("hapticsEnabled", value)}
            icon={<Vibrate className="size-3.5" aria-hidden="true" />}
          />

          <div className="grid gap-4 rounded-[16px] border border-line bg-surface-raised/60 px-4 py-3.5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:items-start">
            <Field label="震动强度" htmlFor="feedback-haptic-strength" hint="仅影响触感，不改变声音或动画。">
              <Select
                id="feedback-haptic-strength"
                data-testid="feedback-select-haptic-strength"
                value={settings.hapticStrength}
                onChange={(event) => {
                  void persist(
                    { hapticStrength: event.target.value as HapticStrength },
                    "震动强度已更新。",
                  );
                }}
              >
                <option value="light">轻柔</option>
                <option value="medium">明显</option>
              </Select>
            </Field>
            <div className="space-y-2 text-[0.7rem] leading-5 text-muted sm:pt-1">
              <p className="flex flex-wrap items-center gap-2 text-ink-soft">
                <span className="font-semibold">设备震动</span>
                <span
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[0.62rem]",
                    vibrateSupported
                      ? "border-success/30 bg-success-wash text-success"
                      : "border-line bg-surface text-muted",
                  )}
                >
                  {vibrateSupported ? "支持 Vibration API" : "当前设备不支持"}
                </span>
              </p>
              <p>
                {vibrateSupported
                  ? "会通过浏览器请求短震动；是否真正震动还取决于设备与系统设置。"
                  : "不会触发物理震动；如果开启下方替代效果，会用一次轻微的视觉回弹代替。"}
              </p>
            </div>
          </div>

          <ToggleRow
            settingKey="visualShakeFallback"
            label="视觉震动替代"
            description="设备不支持震动时，用一次很轻的画面回弹代替。不会放大成整页晃动，系统开启“减少动态效果”时自动跳过。"
            checked={settings.visualShakeFallback}
            onChange={(value) => handleToggle("visualShakeFallback", value)}
            icon={<Accessibility className="size-3.5" aria-hidden="true" />}
          />
        </div>

        <div className="mt-4">
          <InfoNote>
            {reducedMotion
              ? "系统已开启“减少动态效果”：所有粒子、Emoji 与画面回弹都会跳过，只保留声音与可用的触感。"
              : "系统未开启“减少动态效果”。我们会在每次触发时读取该偏好，你随时可以在系统设置中更改。"}
          </InfoNote>
        </div>
      </section>

      <div className="h-px bg-line" />

      <section aria-labelledby="feedback-combo-heading">
        <SectionHeading index="04" id="feedback-combo-heading" title="连击阈值" aside="小 < 中 < 大" />
        <p className="mt-2 max-w-2xl text-[0.78rem] leading-6 text-muted">
          连对达到“小”阈值开始升级庆祝，“中”阈值扩大粒子范围，“大”阈值才会触发全屏烟花与更长的琶音。阈值均为整数。
        </p>

        <div className="mt-4">
          <ToggleRow
            settingKey="comboRewardsEnabled"
            label="连击奖励"
            description="关闭后，无论连对多少题都只显示答对的小庆祝；答题判定与连对计数不受影响。"
            checked={settings.comboRewardsEnabled}
            onChange={(value) => handleToggle("comboRewardsEnabled", value)}
            icon={<Sparkles className="size-3.5" aria-hidden="true" />}
          />
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3" role="group" aria-label="连击阈值">
          {THRESHOLD_FIELDS.map((field) => (
            <div key={field.key}>
              <label
                htmlFor={`feedback-threshold-${field.key}`}
                className="text-[0.8rem] font-semibold text-ink-soft"
              >
                {field.label}
              </label>
              <Input
                id={`feedback-threshold-${field.key}`}
                data-testid={`feedback-threshold-${field.key}`}
                className="mt-2"
                type="number"
                inputMode="numeric"
                min={1}
                max={field.max}
                step={1}
                value={thresholdDraft[field.key]}
                invalid={Boolean(thresholdError)}
                aria-describedby={
                  thresholdError ? "feedback-threshold-hint feedback-threshold-error" : "feedback-threshold-hint"
                }
                onChange={(event) => handleThresholdChange(field.key, event.target.value)}
                onBlur={() => {
                  if (thresholdTimerRef.current === null) return;
                  window.clearTimeout(thresholdTimerRef.current);
                  thresholdTimerRef.current = null;
                  commitThresholds(thresholdDraft);
                }}
                trailing={<span className="pr-3 text-[0.68rem] text-muted">连对</span>}
              />
            </div>
          ))}
        </div>
        <p id="feedback-threshold-hint" className="mt-2 text-[0.72rem] leading-5 text-muted">
          小、中阈值为 1–50，大阈值为 1–99；需满足 小 &lt; 中 &lt; 大。修改后稍候会自动保存。
        </p>
        <div className="mt-1 min-h-5">
          {thresholdError ? (
            <p id="feedback-threshold-error" role="alert" className="text-[0.74rem] leading-5 text-clay">
              {thresholdError}
            </p>
          ) : null}
        </div>
        <p className="mt-2 text-[0.7rem] leading-6 text-muted">
          当前示例：连对 {settings.comboSmallThreshold} 题开始小庆祝，{settings.comboMediumThreshold} 题升级为中庆祝，
          {settings.comboLargeThreshold} 题触发全屏烟花。
        </p>
      </section>

      <div className="h-px bg-line" />

      <section aria-labelledby="feedback-custom-heading">
        <SectionHeading
          index="05"
          id="feedback-custom-heading"
          title="自定义音效"
          aside={`已使用 ${sounds.length} / ${FEEDBACK_EVENTS.length} 个`}
        />
        <p className="mt-2 max-w-2xl text-[0.78rem] leading-6 text-muted">
          为每个事件上传自己的 MP3、WAV 或 OGG 文件，大小不超过 2 MB。上传后会替换该事件的内置合成音；文件格式与大小由服务端校验，出错时不会替换原音效。
        </p>

        <ul className="mt-4 grid gap-3">
          {FEEDBACK_EVENTS.map((event) => {
            const custom = soundByEvent.get(event);
            const busy = soundBusy[event];
            const error = soundErrors[event];
            return (
              <li key={event} className="rounded-[16px] border border-line bg-surface-raised/60 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[0.82rem] font-semibold text-ink">{FEEDBACK_EVENT_LABELS[event]}</h3>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 font-mono text-[0.56rem] uppercase tracking-[0.08em]",
                          custom ? "border-accent/30 bg-clay-wash text-accent" : "border-line text-muted",
                        )}
                      >
                        {custom ? "自定义" : "内置合成"}
                      </span>
                    </div>
                    <p className="mt-1 text-[0.7rem] leading-5 text-muted">{EVENT_HELP[event]}</p>
                    <p className="mt-2 break-all text-[0.72rem] leading-5 text-ink-soft">
                      {custom ? (
                        <>
                          <span className="font-medium">{custom.originalName}</span>
                          <span className="ml-2 text-[0.64rem] text-muted">{formatBytes(custom.sizeBytes)}</span>
                        </>
                      ) : (
                        <span className="text-muted">当前使用内置合成音效。</span>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <input
                      ref={(node) => {
                        fileInputRefs.current[event] = node;
                      }}
                      id={`feedback-sound-file-${event}`}
                      data-testid={`feedback-sound-input-${event}`}
                      type="file"
                      accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg"
                      className="sr-only"
                      tabIndex={-1}
                      disabled={Boolean(busy)}
                      aria-label={`为“${FEEDBACK_EVENT_LABELS[event]}”选择自定义音效文件`}
                      onChange={(changeEvent) => {
                        const file = changeEvent.target.files?.[0];
                        changeEvent.target.value = "";
                        void handleUpload(event, file);
                      }}
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={Boolean(busy)}
                      data-testid={`feedback-upload-${event}`}
                      onClick={() => fileInputRefs.current[event]?.click()}
                      aria-label={`${custom ? "更换" : "上传"}“${FEEDBACK_EVENT_LABELS[event]}”自定义音效`}
                    >
                      {busy === "uploading" ? (
                        <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Upload className="size-3.5" aria-hidden="true" />
                      )}
                      {busy === "uploading" ? "上传中…" : custom ? "更换" : "上传音效"}
                    </Button>
                    {custom ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={Boolean(busy)}
                        data-testid={`feedback-remove-${event}`}
                        onClick={() => void handleRemove(event)}
                        aria-label={`移除“${FEEDBACK_EVENT_LABELS[event]}”的自定义音效`}
                      >
                        {busy === "removing" ? (
                          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        )}
                        {busy === "removing" ? "移除中…" : "移除"}
                      </Button>
                    ) : null}
                  </div>
                </div>
                {error ? (
                  <p
                    role="alert"
                    className="mt-2.5 flex items-start gap-1.5 rounded-[10px] border border-clay/25 bg-clay-wash px-3 py-2 text-[0.72rem] leading-5 text-clay"
                  >
                    <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0">{error}</span>
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-[0.68rem] leading-5 text-muted">
          不支持在客户端预先判断真实格式；即使扩展名正确，服务端仍会读取文件签名，拒绝伪装或损坏的音频。
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-5 text-[0.7rem] leading-6 text-muted">
        <span className="inline-flex items-center gap-2 text-ink-soft">
          <Accessibility className="size-3.5" aria-hidden="true" />
          无障碍提示
        </span>
        <span>
          所有反馈都只是锦上添花：即使声音、动画或触感不可用，答题判定与学习记录也不会受到影响。
        </span>
      </div>
    </div>
  );
}
