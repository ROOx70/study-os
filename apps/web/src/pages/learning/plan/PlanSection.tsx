import { Archive, ArchiveRestore, CalendarRange, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../components/ui/Button";
import { cn } from "../../../lib/cn";
import type { PlanStatus, StudyPlan } from "../../../lib/planning-api";
import {
  PlanAlert,
  PlanStatusBadge,
  formatDotDate,
  planDurationDays,
  planProgress,
} from "./plan-shared";

type PlanFilter = "all" | PlanStatus;

const FILTER_OPTIONS: { value: PlanFilter; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "active", label: "进行中" },
  { value: "archived", label: "已归档" },
];

export function PlanSection({
  plans,
  loading,
  error,
  actionError,
  actionBusyId,
  onRetry,
  onCreate,
  onEdit,
  onArchiveToggle,
  onDelete,
}: {
  plans: StudyPlan[];
  loading: boolean;
  error: string;
  actionError: string;
  actionBusyId: string | null;
  onRetry: () => void;
  onCreate: () => void;
  onEdit: (plan: StudyPlan) => void;
  onArchiveToggle: (plan: StudyPlan) => void;
  onDelete: (plan: StudyPlan) => void;
}) {
  const [filter, setFilter] = useState<PlanFilter>("all");

  const counts: Record<PlanFilter, number> = {
    all: plans.length,
    active: plans.filter((plan) => plan.status === "active").length,
    archived: plans.filter((plan) => plan.status === "archived").length,
  };
  const visiblePlans = filter === "all" ? plans : plans.filter((plan) => plan.status === filter);
  const filterLabel = FILTER_OPTIONS.find((option) => option.value === filter)?.label ?? "全部";
  const actionsDisabled = actionBusyId !== null || loading;

  return (
    <section aria-labelledby="plans-heading">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-3">
        <div className="min-w-0">
          <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">01 / PLANS</p>
          <h2
            id="plans-heading"
            className="mt-1.5 font-serif text-[1.4rem] font-semibold tracking-[-0.025em] text-ink"
          >
            学习计划
            <span className="ml-2 font-mono text-[0.68rem] font-normal tracking-normal text-muted">
              {plans.length} 个
            </span>
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="按状态筛选学习计划"
            className="inline-flex items-center gap-0.5 rounded-full border border-line bg-paper p-1"
          >
            {FILTER_OPTIONS.map((option) => {
              const active = filter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(option.value)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[0.68rem] font-semibold transition-colors sm:px-3",
                    active ? "bg-primary text-on-primary" : "text-muted hover:text-ink",
                  )}
                >
                  {option.label}
                  <span className={cn("ml-1 font-mono text-[0.62rem]", active ? "text-on-primary/70" : "text-muted/80")}>
                    {counts[option.value]}
                  </span>
                </button>
              );
            })}
          </div>
          <Button variant="primary" size="sm" onClick={onCreate}>
            <Plus className="size-3.5" aria-hidden="true" />
            新建计划
          </Button>
        </div>
      </div>

      {error ? (
        <PlanAlert className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>学习计划暂时没有加载出来：{error}</span>
            <Button variant="secondary" size="sm" onClick={onRetry}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              重新加载
            </Button>
          </div>
        </PlanAlert>
      ) : null}

      {actionError ? (
        <PlanAlert className="mt-4">
          <span>{actionError}</span>
        </PlanAlert>
      ) : null}

      {error ? null : loading && plans.length === 0 ? (
        <div
          className="paper-panel mt-4 rounded-[24px] px-6 py-10 text-center text-[0.8rem] text-muted"
          aria-busy="true"
        >
          正在读取学习计划…
        </div>
      ) : plans.length === 0 ? (
        <div className="paper-panel mt-4 rounded-[24px] px-6 py-10 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-clay-wash text-clay" aria-hidden="true">
            <CalendarRange className="size-5" />
          </span>
          <h3 className="mt-4 font-serif text-[1.4rem] font-semibold tracking-[-0.025em] text-ink">还没有学习计划</h3>
          <p className="mx-auto mt-2 max-w-md text-[0.78rem] leading-7 text-muted">
            先定一个短周期的学习计划，再把任务一步步放进去。计划下的任务完成情况会真实计入进度。
          </p>
          <div className="mt-5 flex justify-center">
            <Button variant="primary" size="md" onClick={onCreate}>
              <Plus className="size-4" aria-hidden="true" />
              新建第一个计划
            </Button>
          </div>
        </div>
      ) : visiblePlans.length === 0 ? (
        <div className="paper-panel mt-4 rounded-[24px] px-6 py-8 text-center">
          <p className="text-[0.8rem] leading-7 text-muted">
            {filter === "archived" ? "还没有归档的学习计划。" : "没有处于「进行中」的学习计划，可以从已归档里恢复一个。"}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2.5">
            <Button variant="secondary" size="sm" onClick={() => setFilter("all")}>
              查看全部计划
            </Button>
          </div>
        </div>
      ) : (
        <div
          role="region"
          className={cn(
            "mt-4 grid items-stretch gap-4 md:grid-cols-2 2xl:grid-cols-3",
            loading && "opacity-60",
          )}
          aria-busy={loading}
          aria-label={`${filterLabel}学习计划`}
        >
          {visiblePlans.map((plan, index) => {
            const progress = planProgress(plan);
            const busy = actionBusyId === plan.id;
            const archived = plan.status === "archived";
            return (
              <article
                key={plan.id}
                className="paper-panel flex min-w-0 flex-col rounded-[22px] p-5 sm:p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <PlanStatusBadge status={plan.status} />
                  <span className="pt-1 font-mono text-[0.56rem] uppercase tracking-[0.16em] text-muted">
                    PLAN / {String(index + 1).padStart(2, "0")}
                  </span>
                </div>

                <h3 className="mt-3.5 break-words font-serif text-[1.32rem] font-semibold leading-snug tracking-[-0.025em] text-ink">
                  {plan.title}
                </h3>
                <p
                  className={cn(
                    "mt-2 line-clamp-3 min-h-[3.25rem] break-words text-[0.76rem] leading-6",
                    plan.description.trim() ? "text-muted" : "text-muted/70",
                  )}
                >
                  {plan.description.trim() || "还没有填写计划说明。"}
                </p>

                <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.7rem] text-ink-soft">
                  <CalendarRange className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
                  <span className="font-mono tracking-[-0.01em]">
                    {formatDotDate(plan.startDate)} — {formatDotDate(plan.endDate)}
                  </span>
                  <span className="text-muted">· {planDurationDays(plan.startDate, plan.endDate)} 天</span>
                </p>

                <div className="mt-4">
                  <div className="flex items-center justify-between gap-3 text-[0.68rem]">
                    <span className="text-muted">任务完成</span>
                    <span className="font-mono text-ink-soft">
                      {progress.completed} / {progress.total} 项
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`计划「${plan.title}」的任务完成进度`}
                    aria-valuemin={0}
                    aria-valuemax={Math.max(1, progress.total)}
                    aria-valuenow={progress.completed}
                    aria-valuetext={`已完成 ${progress.completed} / ${progress.total} 项`}
                    className="mt-2 h-1.5 overflow-hidden rounded-full bg-line/60"
                  >
                    <div
                      className="h-full rounded-full bg-highlight transition-[width] duration-300"
                      style={{ width: `${progress.percent}%` }}
                    />
                  </div>
                  <p className="mt-2 text-[0.67rem] leading-5 text-muted">
                    {progress.total === 0
                      ? "计划下还没有任务，新建任务时可以把它关联进来。"
                      : progress.remaining === 0
                        ? "计划下的任务已全部完成。"
                        : `已完成 ${progress.completed} 项，还剩 ${progress.remaining} 项。`}
                  </p>
                </div>

                <div className="mt-4 flex flex-1 flex-wrap items-end gap-1.5 border-t border-line pt-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onEdit(plan)}
                    disabled={actionsDisabled}
                    aria-label={`编辑计划「${plan.title}」`}
                    className="px-2.5"
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                    编辑
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onArchiveToggle(plan)}
                    disabled={actionsDisabled}
                    aria-label={
                      archived ? `将计划「${plan.title}」恢复为进行中` : `归档计划「${plan.title}」`
                    }
                    className="px-2.5"
                  >
                    {archived ? (
                      <ArchiveRestore className="size-3.5" aria-hidden="true" />
                    ) : (
                      <Archive className="size-3.5" aria-hidden="true" />
                    )}
                    {busy ? "处理中…" : archived ? "恢复" : "归档"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onDelete(plan)}
                    disabled={actionsDisabled}
                    aria-label={`删除计划「${plan.title}」`}
                    className="ml-auto px-2.5 text-clay hover:bg-clay-wash hover:text-clay"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    删除
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
