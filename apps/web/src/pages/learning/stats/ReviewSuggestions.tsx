import {
  ArrowRight,
  BookX,
  CheckCheck,
  CircleAlert,
  Lightbulb,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  Target,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button, buttonStyles } from "../../../components/ui/Button";
import { cn } from "../../../lib/cn";
import { getReviewSuggestions, type ReviewSuggestionsResponse } from "../../../lib/stats-api";
import { statsErrorMessage } from "./stats-format";

type KindMeta = {
  label: string;
  actionLabel: string;
  badgeClass: string;
  stripeClass: string;
  icon: LucideIcon;
};

const KIND_META: Record<string, KindMeta> = {
  wrong: {
    label: "错题复习",
    actionLabel: "去错题本复习",
    badgeClass: "border-clay/25 bg-clay-wash text-clay",
    stripeClass: "bg-clay",
    icon: BookX,
  },
  knowledge_point: {
    label: "知识点",
    actionLabel: "去巩固知识点",
    badgeClass: "border-success/25 bg-success-wash text-success",
    stripeClass: "bg-success",
    icon: Lightbulb,
  },
  goal: {
    label: "每日目标",
    actionLabel: "去学习计划",
    badgeClass: "border-highlight/30 bg-highlight/15 text-accent",
    stripeClass: "bg-highlight",
    icon: Target,
  },
};

const FALLBACK_KIND_META: KindMeta = {
  label: "复习建议",
  actionLabel: "查看详情",
  badgeClass: "border-line bg-paper text-ink-soft",
  stripeClass: "bg-line-strong",
  icon: Sparkles,
};

function kindMeta(kind: string): KindMeta {
  return KIND_META[kind] ?? FALLBACK_KIND_META;
}

export function ReviewSuggestions() {
  const [data, setData] = useState<ReviewSuggestionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    getReviewSuggestions()
      .then((value) => {
        if (!cancelled) setData(value);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setData(null);
          setLoadError(statsErrorMessage(error, "复习建议暂时没有加载出来，请稍后重试。"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const suggestions = data?.suggestions ?? [];

  return (
    <section aria-labelledby="stats-suggestions-heading" data-testid="stats-suggestions" className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1.5 border-b border-line pb-3">
        <div className="min-w-0">
          <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">
            REVIEW NEXT / 下一步
          </p>
          <h2
            id="stats-suggestions-heading"
            className="mt-1.5 font-serif text-[1.4rem] font-semibold tracking-[-0.025em] text-ink"
          >
            复习建议
            {!loading && !loadError && data ? (
              <span className="ml-2 font-mono text-[0.68rem] font-normal tracking-normal text-muted">
                {suggestions.length} 条
              </span>
            ) : null}
          </h2>
        </div>
        <p className="text-[0.7rem] leading-6 text-muted">根据到期错题、掌握还不牢的知识点与今日目标整理</p>
      </div>

      {loading ? (
        <div
          className="paper-panel mt-4 rounded-[24px]"
          role="status"
          aria-live="polite"
          data-testid="stats-suggestions-loading"
        >
          <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
            <LoaderCircle className="size-5 animate-spin text-accent" aria-hidden="true" />
            <p className="text-[0.78rem] text-muted">正在整理复习建议…</p>
          </div>
        </div>
      ) : loadError ? (
        <div
          className="paper-panel mt-4 rounded-[24px] px-5 py-9 text-center"
          role="alert"
          data-testid="stats-suggestions-error"
        >
          <span className="mx-auto grid size-11 place-items-center rounded-full border border-clay/30 bg-clay-wash text-clay">
            <CircleAlert className="size-5" aria-hidden="true" />
          </span>
          <h3 className="mt-3 font-serif text-[1.25rem] font-semibold tracking-[-0.02em] text-ink">
            复习建议暂时没有加载出来
          </h3>
          <p className="mx-auto mt-1.5 max-w-md break-words text-[0.76rem] leading-6 text-muted">{loadError}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4"
            onClick={() => setReloadKey((key) => key + 1)}
            data-testid="stats-suggestions-retry"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            重新加载
          </Button>
        </div>
      ) : suggestions.length === 0 ? (
        <div
          className="paper-panel mt-4 rounded-[24px] px-5 py-10 text-center sm:px-8"
          data-testid="stats-suggestions-empty"
        >
          <span className="mx-auto grid size-12 place-items-center rounded-full border border-success/25 bg-success-wash text-success">
            <CheckCheck className="size-5" aria-hidden="true" />
          </span>
          <h3 className="mt-3 font-serif text-[1.35rem] font-semibold tracking-[-0.025em] text-ink">
            现在没有需要优先复习的内容
          </h3>
          <p className="mx-auto mt-2 max-w-md text-[0.78rem] leading-7 text-muted">
            到期的错题、掌握还不牢的知识点，以及今天还没完成的计划，会在这里出现。也可以先按自己的节奏练习一会儿。
          </p>
          <Link to="/app/practice" className={buttonStyles({ variant: "secondary", size: "sm", className: "mt-5" })}>
            去练习
          </Link>
        </div>
      ) : (
        <ol className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2" data-testid="stats-suggestions-list">
          {suggestions.map((suggestion, index) => {
            const meta = kindMeta(suggestion.kind);
            const Icon = meta.icon;
            return (
              <li
                key={suggestion.id}
                className="paper-panel relative flex min-w-0 flex-col overflow-hidden rounded-[22px] p-5 pl-6 sm:p-6 sm:pl-7"
                data-testid="stats-suggestion"
              >
                <span
                  aria-hidden="true"
                  className={cn("absolute inset-y-5 left-0 w-[3px] rounded-r-full", meta.stripeClass)}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.64rem] font-semibold leading-4",
                        meta.badgeClass,
                      )}
                    >
                      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                      {meta.label}
                    </span>
                    {suggestion.subjectName ? (
                      <span className="max-w-full break-words rounded-full border border-line px-2.5 py-1 text-[0.64rem] leading-4 text-muted">
                        {suggestion.subjectName}
                      </span>
                    ) : null}
                  </div>
                  <span
                    aria-hidden="true"
                    className="font-mono text-[0.58rem] uppercase tracking-[0.16em] text-muted"
                  >
                    NO.{String(index + 1).padStart(2, "0")}
                  </span>
                </div>
                <h3 className="mt-3.5 break-words text-[0.98rem] font-semibold leading-7 tracking-[-0.005em] text-ink">
                  {suggestion.title}
                </h3>
                <p className="mt-1.5 break-words text-[0.76rem] leading-7 text-muted">{suggestion.reason}</p>
                <div className="mt-auto flex flex-wrap items-center gap-3 pt-4">
                  <Link
                    to={suggestion.actionPath}
                    className={buttonStyles({ variant: "secondary", size: "sm", className: "min-h-10" })}
                  >
                    {meta.actionLabel}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
