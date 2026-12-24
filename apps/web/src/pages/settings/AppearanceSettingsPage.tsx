import { Check, Monitor, Moon, RotateCcw, Sun } from "lucide-react";
import { useAccount, type Density, type FontSize, type ThemeMode } from "../../app/AccountProvider";
import { useToast } from "../../app/ToastProvider";
import { Button, buttonStyles } from "../../components/ui/Button";
import { cn } from "../../lib/cn";

const themeOptions: { value: ThemeMode; label: string; caption: string; icon: typeof Sun }[] = [
  { value: "light", label: "浅色", caption: "暖纸与松墨绿", icon: Sun },
  { value: "dark", label: "深色", caption: "暖黑绿与柔白字", icon: Moon },
  { value: "system", label: "跟随系统", caption: "随设备外观切换", icon: Monitor },
];

const fontOptions: { value: FontSize; label: string; sample: string }[] = [
  { value: "md", label: "标准", sample: "Aa" },
  { value: "lg", label: "大", sample: "Aa" },
  { value: "xl", label: "特大", sample: "Aa" },
];

const densityOptions: { value: Density; label: string; caption: string }[] = [
  { value: "comfortable", label: "舒适", caption: "舒展一些的间距" },
  { value: "compact", label: "紧凑", caption: "同一屏看到更多内容" },
];

function ThemePreview({ mode }: { mode: ThemeMode }) {
  return (
    <div
      className={cn(
        "relative h-24 overflow-hidden rounded-[12px] border sm:h-28",
        mode === "system" ? "grid grid-cols-2 border-line" : "border-black/5",
      )}
      aria-hidden="true"
    >
      {mode === "system" ? (
        <>
          <MiniTheme light />
          <MiniTheme />
        </>
      ) : (
        <MiniTheme light={mode === "light"} />
      )}
    </div>
  );
}

function MiniTheme({ light = false }: { light?: boolean }) {
  return (
    <div className={cn("flex h-full w-full overflow-hidden", light ? "bg-[#f4f0e6]" : "bg-[#111815]")}>
      <div className={cn("flex w-7 flex-col gap-1.5 p-2", light ? "bg-[#14382f]" : "bg-[#0c211b]")}>
        <span className="size-2 rounded-[2px] bg-[#e86f38]" />
        <span className={cn("h-1 w-3 rounded-full", light ? "bg-[#f5f0e4]/50" : "bg-[#a6beb1]/50")} />
        <span className={cn("h-1 w-3 rounded-full", light ? "bg-[#f5f0e4]/25" : "bg-[#a6beb1]/25")} />
        <span className={cn("mt-auto size-2 rounded-full", light ? "bg-[#a6beb1]/45" : "bg-[#92ad9e]/45")} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-2.5">
        <span className={cn("h-1.5 w-10 rounded-full", light ? "bg-[#1c2521]/70" : "bg-[#f1eadf]/80")} />
        <span className={cn("h-2.5 w-3/4 rounded-[3px]", light ? "bg-[#1c2521]/22" : "bg-[#f1eadf]/22")} />
        <div className={cn("mt-1 flex flex-1 items-center gap-1.5 rounded-[6px] border p-1.5", light ? "border-[#d8d1c2] bg-[#fbf9f3]" : "border-[#304138] bg-[#19231e]")}>
          <span className="size-3 shrink-0 rounded-[4px] bg-[#e86f38]" />
          <span className="flex flex-1 flex-col gap-1">
            <span className={cn("h-1 w-3/4 rounded-full", light ? "bg-[#1c2521]/30" : "bg-[#f1eadf]/30")} />
            <span className={cn("h-1 w-1/2 rounded-full", light ? "bg-[#1c2521]/14" : "bg-[#f1eadf]/15")} />
          </span>
        </div>
      </div>
    </div>
  );
}

export function AppearanceSettingsPage() {
  const { preferences, resolvedTheme, updatePreferences, clearError } = useAccount();
  const { showToast } = useToast();

  async function applyPreference(patch: { theme?: ThemeMode; fontSize?: FontSize; density?: Density }) {
    try {
      await updatePreferences(patch);
    } catch (error) {
      showToast(clearError(error), "warning");
    }
  }

  return (
    <div className="flex flex-col gap-7" data-testid="appearance-page">
      <section aria-labelledby="theme-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-[0.56rem] tracking-[0.16em] text-accent">01</span>
            <h2 id="theme-heading" className="font-serif text-[1.45rem] font-semibold tracking-[-0.025em] text-ink">主题</h2>
          </div>
          <p className="text-[0.7rem] text-muted">当前生效：{resolvedTheme === "light" ? "浅色" : "深色"} · 即时生效</p>
        </div>
        <p className="mt-2 max-w-2xl text-[0.78rem] leading-6 text-muted">选择这个学习空间在白天与夜晚的样子。跟随系统时会随着设备外观设置自动切换。</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {themeOptions.map((option) => {
            const Icon = option.icon;
            const active = preferences.theme === option.value;
            return (
              <button
                key={option.value}
                type="button"
                data-testid={`theme-option-${option.value}`}
                aria-pressed={active}
                onClick={() => void applyPreference({ theme: option.value })}
                className={cn(
                  "group rounded-[18px] border bg-surface p-2.5 text-left transition duration-200",
                  active ? "border-accent ring-2 ring-accent/15" : "border-line hover:border-line-strong",
                )}
              >
                <ThemePreview mode={option.value} />
                <span className="mt-3 flex items-center gap-2 px-1">
                  <Icon className="size-3.5 text-ink-soft" strokeWidth={1.7} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.8rem] font-semibold text-ink">{option.label}</span>
                    <span className="mt-0.5 block text-[0.65rem] text-muted">{option.caption}</span>
                  </span>
                  <span
                    className={cn(
                      "grid size-5 shrink-0 place-items-center rounded-full border transition",
                      active ? "border-accent bg-accent text-on-accent" : "border-line text-transparent",
                    )}
                    aria-hidden="true"
                  >
                    <Check className="size-3" strokeWidth={2.4} />
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="h-px bg-line" />

      <section aria-labelledby="font-heading" className="grid gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
        <div>
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-[0.56rem] tracking-[0.16em] text-accent">02</span>
            <h2 id="font-heading" className="font-serif text-[1.2rem] font-semibold tracking-[-0.02em] text-ink">字号</h2>
          </div>
          <p className="mt-2 text-[0.72rem] leading-6 text-muted">放大正文和控件的整体尺寸，阅读更轻松。</p>
        </div>
        <div role="group" aria-label="字号选择" className="grid grid-cols-3 gap-2.5 self-start">
          {fontOptions.map((option) => {
            const active = preferences.fontSize === option.value;
            return (
              <button
                key={option.value}
                type="button"
                data-testid={`font-option-${option.value}`}
                aria-pressed={active}
                onClick={() => void applyPreference({ fontSize: option.value })}
                className={cn(
                  "flex min-h-[4.8rem] flex-col items-center justify-center gap-1 rounded-[14px] border px-2 transition",
                  active ? "border-accent bg-clay-wash text-accent" : "border-line bg-surface text-ink-soft hover:border-line-strong",
                )}
              >
                <span
                  className={cn(
                    "font-serif font-semibold leading-none",
                    option.value === "md" && "text-[1.55rem]",
                    option.value === "lg" && "text-[1.95rem]",
                    option.value === "xl" && "text-[2.3rem]",
                  )}
                  aria-hidden="true"
                >
                  {option.sample}
                </span>
                <span className="text-[0.7rem] font-medium">{option.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="h-px bg-line" />

      <section aria-labelledby="density-heading" className="grid gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
        <div>
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-[0.56rem] tracking-[0.16em] text-accent">03</span>
            <h2 id="density-heading" className="font-serif text-[1.2rem] font-semibold tracking-[-0.02em] text-ink">页面密度</h2>
          </div>
          <p className="mt-2 text-[0.72rem] leading-6 text-muted">决定同一屏里能容纳多少内容，不改变字号。</p>
        </div>
        <div role="group" aria-label="页面密度选择" className="grid grid-cols-2 gap-2.5 self-start">
          {densityOptions.map((option) => {
            const active = preferences.density === option.value;
            return (
              <button
                key={option.value}
                type="button"
                data-testid={`density-option-${option.value}`}
                aria-pressed={active}
                onClick={() => void applyPreference({ density: option.value })}
                className={cn(
                  "rounded-[14px] border px-4 py-3.5 text-left transition",
                  active ? "border-accent bg-clay-wash" : "border-line bg-surface hover:border-line-strong",
                )}
              >
                <span className="flex items-center justify-between gap-2 text-[0.82rem] font-semibold text-ink">
                  {option.label}
                  {active ? <Check className="size-3.5 text-accent" aria-hidden="true" /> : null}
                </span>
                <span className="mt-1 block text-[0.68rem] leading-5 text-muted">{option.caption}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="h-px bg-line" />

      <section aria-labelledby="live-preview-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-[0.56rem] tracking-[0.16em] text-accent">04</span>
            <h2 id="live-preview-heading" className="font-serif text-[1.2rem] font-semibold tracking-[-0.02em] text-ink">实时预览</h2>
          </div>
          <p className="text-[0.68rem] text-muted">
            浅色/深色 · {fontOptions.find((item) => item.value === preferences.fontSize)?.label}字号 ·{" "}
            {densityOptions.find((item) => item.value === preferences.density)?.label}密度
          </p>
        </div>
        <div className="paper-panel mt-4 overflow-hidden rounded-[20px]">
          <div className="border-b border-line px-4 py-3 font-mono text-[0.55rem] uppercase tracking-[0.15em] text-muted">SAMPLE / 排版样稿，不是学习数据</div>
          <div className="px-5 py-5 sm:px-7 sm:py-6">
            <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">TODAY / 01</p>
            <h3 className="mt-2 font-serif text-[1.65rem] font-semibold leading-snug tracking-[-0.025em] text-ink">专注，是把一件事做深。</h3>
            <p className="mt-2 max-w-2xl text-[0.82rem] leading-7 text-ink-soft">
              这里展示标题、正文、标签和按钮在当前字号与密度下的样子。你的设置已经立即应用到整个学习空间，包括左侧导航和首页。
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button type="button" className={buttonStyles({ size: "sm", variant: "primary" })}>主要按钮</button>
              <button type="button" className={buttonStyles({ size: "sm", variant: "secondary" })}>次要按钮</button>
              <span className="rounded-full border border-line px-2.5 py-1 text-[0.64rem] text-muted">标签</span>
            </div>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line pt-5">
        <Button
          variant="secondary"
          size="sm"
          onClick={async () => {
            try {
              await updatePreferences({ theme: "light", fontSize: "md", density: "comfortable" });
              showToast("已恢复默认外观：浅色、标准字号、舒适密度。", "success");
            } catch (error) {
              showToast(clearError(error), "warning");
            }
          }}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          恢复默认外观
        </Button>
        <p className="text-[0.7rem] leading-6 text-muted">更改会自动保存到你的 STUDY OS 账户；同时尊重系统“减少动态效果”设置。</p>
      </div>
    </div>
  );
}
