import {
  BookOpen,
  CircleAlert,
  Info,
  LoaderCircle,
  RefreshCw,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button, buttonStyles } from "../../../components/ui/Button";
import { cn } from "../../../lib/cn";

/* -------------------------------------------------------------------------- */
/* Capability states                                                          */
/* -------------------------------------------------------------------------- */

export function CapabilityLoading() {
  return (
    <div
      className="paper-panel flex flex-col items-center justify-center gap-3 rounded-[24px] px-5 py-16 text-center"
      role="status"
      aria-live="polite"
      data-testid="ai-capabilities-loading"
    >
      <LoaderCircle className="size-5 animate-spin text-accent" aria-hidden="true" />
      <p className="text-[0.8rem] leading-6 text-muted">正在检查 AI 能力配置…</p>
    </div>
  );
}

export function CapabilityError({
  message,
  onRetry,
  retrying,
}: {
  message: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  return (
    <div
      className="paper-panel rounded-[24px] px-5 py-12 text-center sm:px-8"
      role="alert"
      data-testid="ai-capabilities-error"
    >
      <span className="mx-auto grid size-11 place-items-center rounded-full border border-clay/30 bg-clay-wash text-clay">
        <CircleAlert className="size-5" aria-hidden="true" />
      </span>
      <h2 className="mt-3 font-serif text-[1.35rem] font-semibold tracking-[-0.025em] text-ink">
        AI 能力状态没有读取成功
      </h2>
      <p className="mx-auto mt-2 max-w-md break-words text-[0.78rem] leading-7 text-muted [overflow-wrap:anywhere]">
        {message}
      </p>
      <Button variant="secondary" size="md" className="mt-4" onClick={onRetry} disabled={retrying}>
        {retrying ? (
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="size-3.5" aria-hidden="true" />
        )}
        {retrying ? "正在重试…" : "重新检测"}
      </Button>
      <p className="mt-4 text-[0.7rem] leading-6 text-muted">
        学习分析不受模型状态影响，可以切换到「学习分析」查看。
      </p>
    </div>
  );
}

export function CapabilityUnavailable({
  onOpenAnalysis,
  onRetry,
  retrying,
}: {
  onOpenAnalysis: () => void;
  onRetry: () => void;
  retrying: boolean;
}) {
  return (
    <section
      className="relative min-w-0 overflow-hidden rounded-[24px] border border-primary bg-primary px-5 py-9 text-on-primary shadow-[0_30px_60px_-52px_rgb(var(--shadow-ink)/0.35)] sm:px-10 sm:py-12"
      aria-labelledby="ai-unavailable-heading"
      data-testid="ai-unavailable"
    >
      <span aria-hidden="true" className="dot-grid pointer-events-none absolute inset-0 opacity-40" />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full border border-on-primary/10"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-6 -top-10 size-36 rounded-full border border-on-primary/10"
      />
      <div className="relative mx-auto flex max-w-2xl flex-col items-center text-center">
        <span
          className="grid size-12 place-items-center rounded-full border border-on-primary/25 bg-on-primary/10"
          aria-hidden="true"
        >
          <Sparkles className="size-5" />
        </span>
        <p className="mt-4 font-mono text-[0.58rem] uppercase tracking-[0.2em] text-on-primary/70">
          AI CHAT / NOT CONFIGURED
        </p>
        <h2
          id="ai-unavailable-heading"
          className="mt-2.5 text-balance font-serif text-[clamp(1.7rem,3vw,2.25rem)] font-semibold leading-tight tracking-[-0.03em]"
        >
          尚未配置 AI 模型
        </h2>
        <p className="mt-3 max-w-xl text-[0.82rem] leading-7 text-on-primary/90">
          AI 对话目前没有可用模型。没有可用模型时，这里不会生成、模拟或伪造任何回答。
        </p>
        <p className="mt-2 max-w-xl text-[0.76rem] leading-7 text-on-primary/70">
          你可以在「模型 API 设置」里填写自己的模型服务商、接口地址、模型 ID 和 API Key。配置只保存在当前浏览器，不会写入账户数据库。
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Link to="/app/settings/ai" className={buttonStyles({ variant: "accent", size: "md" })}>
            <Settings2 className="size-4" aria-hidden="true" />
            配置我的模型 API
          </Link>
          <Button
            variant="secondary"
            size="md"
            className="border-on-primary/25 text-on-primary hover:bg-white/10"
            onClick={onOpenAnalysis}
          >
            <BookOpen className="size-4" aria-hidden="true" />
            查看学习分析
          </Button>
          <Button
            variant="secondary"
            size="md"
            className="border-on-primary/25 text-on-primary hover:bg-white/10"
            onClick={onRetry}
            disabled={retrying}
          >
            {retrying ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-4" aria-hidden="true" />
            )}
            重新检测配置
          </Button>
        </div>
        <p className="mt-5 text-[0.68rem] leading-5 text-on-primary/65">
          学习分析由固定规则根据真实记录生成，不依赖 AI 模型，仍然可用。
        </p>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Inline alerts                                                              */
/* -------------------------------------------------------------------------- */

export function InlineAlert({
  children,
  tone = "error",
  action,
}: {
  children: ReactNode;
  tone?: "error" | "info";
  action?: ReactNode;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex min-w-0 items-start gap-2.5 rounded-[14px] border px-3.5 py-2.5 text-[0.76rem] leading-6",
        tone === "error"
          ? "border-clay/30 bg-clay-wash text-clay"
          : "border-line bg-surface text-muted",
      )}
    >
      {tone === "error" ? (
        <CircleAlert className="mt-1 size-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Info className="mt-1 size-3.5 shrink-0" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">{children}</div>
      {action}
    </div>
  );
}

export function DismissButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="-mr-1 grid size-8 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-ink/[0.06] hover:text-ink"
    >
      <X className="size-3.5" aria-hidden="true" />
    </button>
  );
}
