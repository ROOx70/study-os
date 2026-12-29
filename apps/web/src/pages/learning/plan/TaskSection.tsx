import { CalendarRange, Check, Clock3, Flag, Pencil, Plus, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { useId, useMemo } from "react";
import { Button, IconButton } from "../../../components/ui/Button";
import { Field, Input, Select } from "../../../components/ui/Form";
import { cn } from "../../../lib/cn";
import { PERIODS, type StudyPlan, type StudySubject, type StudyTask, type TaskStatus } from "../../../lib/planning-api";
import {
  PRIORITY_LABELS,
  PlanAlert,
  TASK_STATUS_OPTIONS,
  TaskStatusBadge,
  dueLabelFor,
  formatDateCn,
  formatPlannedMinutes,
  getWeekRange,
  groupTasksByDate,
  localDateString,
  priorityTextClass,
  relativeDayLabel,
  subjectDotClass,
  type TaskFilters,
  weekdayLabel,
} from "./plan-shared";

const EMPTY_FILTERS: TaskFilters = { from: "", to: "", status: "", subjectId: "", planId: "" };

export function TaskSection({
  tasks,
  loading,
  error,
  actionError,
  busyTaskId,
  subjects,
  plans,
  filters,
  onFiltersChange,
  onResetFilters,
  onRetry,
  onCreate,
  onEdit,
  onCheck,
  onStatusChange,
  onDelete,
}: {
  tasks: StudyTask[];
  loading: boolean;
  error: string;
  actionError: string;
  busyTaskId: string | null;
  subjects: StudySubject[];
  plans: StudyPlan[];
  filters: TaskFilters;
  onFiltersChange: (next: TaskFilters) => void;
  onResetFilters: () => void;
  onRetry: () => void;
  onCreate: () => void;
  onEdit: (task: StudyTask) => void;
  onCheck: (task: StudyTask, id: string, done: boolean) => void;
  onStatusChange: (task: StudyTask, status: TaskStatus) => void | Promise<void>;
  onDelete: (task: StudyTask) => void;
}) {
  const uid = useId();
  const today = localDateString();
  const week = getWeekRange();
  const groups = useMemo(() => groupTasksByDate(tasks), [tasks]);
  const controlsDisabled = busyTaskId !== null || loading;

  const quickRanges = [
    { key: "today", label: "今天", from: today, to: today },
    { key: "week", label: "本周", from: week.from, to: week.to },
    { key: "all", label: "全部日期", from: "", to: "" },
  ];
  const isDefaultFilters =
    filters.from === week.from &&
    filters.to === week.to &&
    filters.status === "" &&
    filters.subjectId === "" &&
    filters.planId === "";
  const hasAnyFilter = Boolean(
    filters.from || filters.to || filters.status || filters.subjectId || filters.planId,
  );
  const planFilterMissing = filters.planId !== "" && !plans.some((plan) => plan.id === filters.planId);
  const subjectFilterMissing =
    filters.subjectId !== "" && !subjects.some((subject) => subject.id === filters.subjectId);

  function patch(next: Partial<TaskFilters>) {
    onFiltersChange({ ...filters, ...next });
  }

  return (
    <section aria-labelledby="tasks-heading">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-3">
        <div className="min-w-0">
          <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">02 / TASKS</p>
          <h2
            id="tasks-heading"
            className="mt-1.5 font-serif text-[1.4rem] font-semibold tracking-[-0.025em] text-ink"
          >
            学习任务
            <span className="ml-2 font-mono text-[0.68rem] font-normal tracking-normal text-muted">
              {loading ? "读取中…" : `${tasks.length} 项`}
            </span>
          </h2>
        </div>
        <Button variant="primary" size="sm" onClick={onCreate}>
          <Plus className="size-3.5" aria-hidden="true" />
          新建任务
        </Button>
      </div>

      <div className="paper-panel mt-4 rounded-[20px] p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <span className="font-mono text-[0.56rem] uppercase tracking-[0.16em] text-muted">快速范围</span>
          {quickRanges.map((range) => {
            const active = filters.from === range.from && filters.to === range.to;
            return (
              <button
                key={range.key}
                type="button"
                aria-pressed={active}
                onClick={() => patch({ from: range.from, to: range.to })}
                className={cn(
                  "rounded-full border px-3 py-1 text-[0.68rem] font-semibold transition-colors",
                  active
                    ? "border-primary bg-primary text-on-primary"
                    : "border-line bg-paper text-ink-soft hover:border-line-strong",
                )}
              >
                {range.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onResetFilters}
            disabled={isDefaultFilters}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[0.68rem] font-semibold text-muted transition-colors hover:text-accent disabled:pointer-events-none disabled:opacity-40"
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            重置为本周
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <Field label="开始日期" htmlFor={`${uid}-from`}>
            <Input
              id={`${uid}-from`}
              type="date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(event) => patch({ from: event.target.value })}
              className="h-10 text-[0.8rem]"
            />
          </Field>
          <Field label="结束日期" htmlFor={`${uid}-to`}>
            <Input
              id={`${uid}-to`}
              type="date"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(event) => patch({ to: event.target.value })}
              className="h-10 text-[0.8rem]"
            />
          </Field>
          <Field label="任务状态" htmlFor={`${uid}-status`}>
            <Select
              id={`${uid}-status`}
              value={filters.status}
              onChange={(event) => patch({ status: event.target.value as TaskStatus | "" })}
              className="h-10 text-[0.8rem]"
            >
              <option value="">全部状态</option>
              {TASK_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="科目" htmlFor={`${uid}-subject`}>
            <Select
              id={`${uid}-subject`}
              value={filters.subjectId}
              onChange={(event) => patch({ subjectId: event.target.value })}
              className="h-10 text-[0.8rem]"
            >
              <option value="">全部科目</option>
              {subjectFilterMissing ? <option value={filters.subjectId}>已选择的科目</option> : null}
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="学习计划" htmlFor={`${uid}-plan`}>
            <Select
              id={`${uid}-plan`}
              value={filters.planId}
              onChange={(event) => patch({ planId: event.target.value })}
              className="h-10 text-[0.8rem]"
            >
              <option value="">全部计划</option>
              {planFilterMissing ? <option value={filters.planId}>已选择的计划</option> : null}
              {plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.title}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>

      {actionError ? (
        <PlanAlert className="mt-4">
          <span>{actionError}</span>
        </PlanAlert>
      ) : null}

      {error ? (
        <PlanAlert className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>学习任务暂时没有加载出来：{error}</span>
            <Button variant="secondary" size="sm" onClick={onRetry}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              重新加载
            </Button>
          </div>
        </PlanAlert>
      ) : loading && tasks.length === 0 ? (
        <div
          className="paper-panel mt-4 rounded-[24px] px-6 py-10 text-center text-[0.8rem] text-muted"
          aria-busy="true"
        >
          正在读取学习任务…
        </div>
      ) : tasks.length === 0 ? (
        <div className="paper-panel mt-4 rounded-[24px] px-6 py-10 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-clay-wash text-clay" aria-hidden="true">
            <Check className="size-5" />
          </span>
          <h3 className="mt-4 font-serif text-[1.4rem] font-semibold tracking-[-0.025em] text-ink">
            {hasAnyFilter ? "这个范围内没有学习任务" : "还没有学习任务"}
          </h3>
          <p className="mx-auto mt-2 max-w-md text-[0.78rem] leading-7 text-muted">
            {hasAnyFilter
              ? "可以换一个日期范围，或清除状态、科目、计划筛选后再看看。也可以直接新建一个任务。"
              : "把想完成的事拆成一个个小任务，设定截止日期与预计时长，再选一件开始。"}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <Button variant="primary" size="md" onClick={onCreate}>
              <Plus className="size-4" aria-hidden="true" />
              新建任务
            </Button>
            {hasAnyFilter ? (
              <Button variant="secondary" size="md" onClick={() => onFiltersChange(EMPTY_FILTERS)}>
                查看全部任务
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <div
          role="region"
          className={cn("mt-1", loading && "opacity-60")}
          aria-busy={loading}
          aria-label="学习任务列表"
        >
          {groups.map((group) => {
            const relative = relativeDayLabel(group.date, today);
            return (
              <div key={group.date} className="mt-4 first:mt-1">
                <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 px-1">
                  <h3 className="font-serif text-[1.05rem] font-semibold tracking-[-0.02em] text-ink">
                    {formatDateCn(group.date)}
                  </h3>
                  <span className="text-[0.68rem] text-muted">{weekdayLabel(group.date)}</span>
                  {relative ? (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[0.62rem] font-semibold",
                        relative === "今天"
                          ? "bg-clay-wash text-clay"
                          : "border border-line bg-paper text-muted",
                      )}
                    >
                      {relative}
                    </span>
                  ) : null}
                  <span className="ml-auto font-mono text-[0.62rem] text-muted">{group.tasks.length} 项</span>
                </div>

                <ul className="paper-panel divide-y divide-line overflow-hidden rounded-[20px]">
                  {group.tasks.map((task, index) => {
                    const previous = group.tasks[index - 1];
                    const newGroup = !previous || task.period !== previous.period || task.subject?.id !== previous.subject?.id;
                    return <li key={task.id}>
                      {newGroup && <div className="flex items-center gap-3 bg-paper px-4 py-2 text-sm font-semibold text-ink-soft">
                        <span>{task.period ? PERIODS[task.period] : "未安排时段"}</span>
                        <span>{task.subject?.name ?? "未关联科目"}</span>
                      </div>}
                    <TaskRow
                      key={task.id}
                      task={task}
                      today={today}
                      busy={busyTaskId === task.id}
                      controlsDisabled={controlsDisabled}
                      onEdit={onEdit}
                      onCheck={onCheck}
                      onStatusChange={onStatusChange}
                      onDelete={onDelete}
                    />
                    </li>;
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function TaskRow({
  onCheck,
  task,
  today,
  busy,
  controlsDisabled,
  onEdit,
  onStatusChange,
  onDelete,
}: {
  task: StudyTask;
  today: string;
  busy: boolean;
  controlsDisabled: boolean;
  onEdit: (task: StudyTask) => void;
  onCheck: (task: StudyTask, id: string, done: boolean) => void;
  onStatusChange: (task: StudyTask, status: TaskStatus) => void | Promise<void>;
  onDelete: (task: StudyTask) => void;
}) {
  const completed = task.status === "completed";
  const items = task.checklist ?? [];
  const done = items.filter(item => item.done).length;
  const due = dueLabelFor(task, today);

  return (
    <div className="flex min-w-0 flex-wrap items-start gap-3 px-4 py-4 sm:flex-nowrap sm:gap-4 sm:px-5">
      <button
        type="button"
        onClick={() => void onStatusChange(task, completed ? "todo" : "completed")}
        disabled={controlsDisabled}
        aria-label={completed ? `将任务「${task.title}」恢复为待办` : `将任务「${task.title}」标记为已完成`}
        role="checkbox"
        aria-checked={done > 0 && done < items.length ? "mixed" : completed}
        className={cn(
          "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border transition-colors disabled:pointer-events-none disabled:opacity-50",
          completed
            ? "border-success bg-success text-on-primary"
            : "border-line-strong text-transparent hover:border-success hover:text-success",
        )}
      >
        <Check className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h4
            className={cn(
              "break-words text-[0.92rem] font-semibold leading-6 text-ink",
              completed && "text-muted line-through decoration-line-strong",
            )}
          >
            {task.title}
          </h4>
          {due ? (
            <span
              className={cn(
                "shrink-0 rounded-full px-2 py-0.5 text-[0.62rem] font-semibold leading-5",
                due.tone === "overdue" ? "bg-clay-wash text-clay" : "bg-highlight/15 text-accent",
              )}
            >
              {due.text}
            </span>
          ) : null}
          {busy ? <span className="text-[0.64rem] text-muted">正在更新…</span> : null}
        </div>

        {items.length > 0 && <div className="mt-3 space-y-2">
          <div className="flex items-center gap-3 text-sm text-muted">
            <span>已完成 {done}/{items.length}</span>
            <progress className="h-1.5 w-20 accent-success" max={items.length} value={done} aria-label="清单进度" />
          </div>
          <ul className="space-y-1">
            {items.map(item => <li key={item.id}>
              <label className="flex min-h-8 items-start gap-2 text-sm leading-6">
                <input type="checkbox" className="mt-1 size-4 shrink-0" checked={item.done} disabled={controlsDisabled}
                  onChange={event => onCheck(task, item.id, event.target.checked)} />
                <span className={cn("min-w-0 break-words", item.done && "text-muted line-through")}>{item.title}</span>
              </label>
            </li>)}
          </ul>
        </div>}
        {task.description.trim() ? (
          <p className="mt-1 line-clamp-2 whitespace-pre-line break-words text-[0.75rem] leading-6 text-muted">
            {task.description.trim()}
          </p>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.68rem] text-muted">
          <TaskStatusBadge status={task.status} />
          {task.subject ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn("size-2 rounded-full", subjectDotClass(task.subject.color))}
                aria-hidden="true"
              />
              {task.subject.name}
            </span>
          ) : (
            <span>未关联科目</span>
          )}
          {task.plan ? (
            <span className="inline-flex min-w-0 max-w-[14rem] items-center gap-1">
              <CalendarRange className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{task.plan.title}</span>
            </span>
          ) : (
            <span>未关联计划</span>
          )}
          <span className="inline-flex items-center gap-1">
            <Clock3 className="size-3" aria-hidden="true" />
            {task.plannedMinutes > 0 ? `计划 ${formatPlannedMinutes(task.plannedMinutes)}` : "未设计划时长"}
          </span>
          <span className={cn("inline-flex items-center gap-1", priorityTextClass(task.priority))}>
            <Flag className="size-3" aria-hidden="true" />
            {PRIORITY_LABELS[task.priority]}优先级
          </span>
        </div>
      </div>

      <div className="flex w-full shrink-0 flex-wrap items-center gap-1.5 pl-9 sm:w-auto sm:justify-end sm:pl-0">
        <label htmlFor={`task-status-${task.id}`} className="sr-only">
          任务「{task.title}」的状态
        </label>
        <select
          id={`task-status-${task.id}`}
          value={task.status}
          onChange={(event) => void onStatusChange(task, event.target.value as TaskStatus)}
          disabled={controlsDisabled}
          className="h-9 cursor-pointer rounded-[9px] border border-line bg-surface-raised px-2.5 text-[0.75rem] font-medium text-ink-soft outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/10 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {TASK_STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <IconButton
          label={`编辑任务「${task.title}」`}
          onClick={() => onEdit(task)}
          disabled={controlsDisabled}
          className="size-9"
        >
          <Pencil className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton
          label={`删除任务「${task.title}」`}
          onClick={() => onDelete(task)}
          disabled={controlsDisabled}
          className="size-9 hover:bg-clay-wash hover:text-clay"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
    </div>
  );
}
