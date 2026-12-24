import { CircleCheck, Clock3, Pause, Play, RefreshCw, Square, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { useToast } from "../../../app/ToastProvider";
import { Button } from "../../../components/ui/Button";
import { Field, Input, Select } from "../../../components/ui/Form";
import { Modal } from "../../../components/ui/Modal";
import { ApiError } from "../../../lib/api";
import { cn } from "../../../lib/cn";
import {
  cancelTimer,
  deleteStudyRecord,
  getTimer,
  listStudyRecords,
  pauseTimer,
  planErrorMessage,
  resumeTimer,
  startTimer,
  stopTimer,
  type ActiveTimer,
  type StartTimerInput,
  type StoppedTimerRecord,
  type StudyRecord,
  type StudySubject,
  type StudyTask,
} from "../../../lib/planning-api";
import { PlanAlert, formatLocalDateTime, formatLocalTime } from "./plan-shared";
import { computeTimerElapsed, formatHms, timerOffsetMs } from "./timer-utils";

type TimerAction = "start" | "pause" | "resume" | "stop" | "cancel";
type LoadMode = "initial" | "sync";
type DeleteRecordTarget = { id: string; label: string; meta: string };

const RAIL_BUTTON_BASE =
  "inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] px-4 text-[0.8rem] font-semibold tracking-[0.01em] transition disabled:pointer-events-none disabled:opacity-45";
const RAIL_BUTTON_PRIMARY = cn(RAIL_BUTTON_BASE, "bg-rail-accent text-[#2a1209] hover:brightness-110");
const RAIL_BUTTON_SECONDARY = cn(
  RAIL_BUTTON_BASE,
  "border border-rail-line bg-rail-raised text-rail-ink hover:bg-rail-line",
);
const RAIL_BUTTON_STOP = cn(RAIL_BUTTON_BASE, "border border-rail-accent/45 text-rail-accent hover:bg-rail-accent/10");
const RAIL_BUTTON_CANCEL = cn(RAIL_BUTTON_BASE, "text-rail-muted hover:bg-rail-raised hover:text-rail-ink");

const RECORD_PREVIEW_LIMIT = 6;

export function StudyTimerCard({
  tasks,
  tasksLoading,
  tasksError,
  subjects,
  onTimerStarted,
}: {
  /** All tasks (not the filtered list) so the picker always offers open work. */
  tasks: StudyTask[];
  tasksLoading: boolean;
  tasksError: string;
  subjects: StudySubject[];
  onTimerStarted: () => void;
}) {
  const { showToast } = useToast();
  const uid = useId();

  const [active, setActive] = useState<ActiveTimer | null>(null);
  const [offsetMs, setOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState<TimerAction | null>(null);
  const [actionError, setActionError] = useState("");
  const [outcome, setOutcome] = useState<StoppedTimerRecord | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DeleteRecordTarget | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const [records, setRecords] = useState<StudyRecord[] | null>(null);
  const [recordsLoading, setRecordsLoading] = useState(true);
  const [recordsError, setRecordsError] = useState("");

  const [taskId, setTaskId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [note, setNote] = useState("");

  const applyActive = useCallback((next: ActiveTimer | null) => {
    const localNow = Date.now();
    setActive(next);
    setNowMs(localNow);
    setOffsetMs(next ? timerOffsetMs(next.serverNow, localNow) : 0);
  }, []);

  const loadTimer = useCallback(
    async (mode: LoadMode): Promise<ActiveTimer | null | undefined> => {
      if (mode === "initial") {
        setLoading(true);
        setLoadError("");
      }
      try {
        const state = await getTimer();
        applyActive(state.active);
        if (state.active) setOutcome(null);
        setLoadError("");
        return state.active;
      } catch (error) {
        const message = planErrorMessage(error, "暂时无法读取计时状态，请稍后再试。");
        if (mode === "initial") setLoadError(message);
        else setActionError(message);
        return undefined;
      } finally {
        if (mode === "initial") setLoading(false);
      }
    },
    [applyActive],
  );

  const loadRecords = useCallback(async () => {
    setRecordsLoading(true);
    try {
      const list = await listStudyRecords(30);
      setRecords(list);
      setRecordsError("");
    } catch (error) {
      setRecordsError(planErrorMessage(error, "最近的学习记录暂时没有加载出来。"));
    } finally {
      setRecordsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTimer("initial");
  }, [loadTimer]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  // Pick up changes made in another tab (pause/resume/stop) when this tab returns.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void loadTimer("sync");
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [loadTimer]);

  // The server is authoritative; tick locally every 250ms while running only.
  useEffect(() => {
    if (active?.status !== "running") return;
    const interval = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [active?.id, active?.status, active?.elapsedSeconds, offsetMs]);

  const timerTasks = useMemo(() => tasks.filter((task) => task.status !== "completed"), [tasks]);
  const selectedTask = useMemo(
    () => timerTasks.find((task) => task.id === taskId) ?? null,
    [timerTasks, taskId],
  );
  const effectiveSubjectId = selectedTask?.subject?.id ?? subjectId;

  const subjectChoices = useMemo(() => {
    const list: StudySubject[] = [...subjects];
    const selectedSubject = tasks.find((task) => task.id === taskId)?.subject;
    if (selectedSubject && !list.some((subject) => subject.id === selectedSubject.id)) {
      list.unshift(selectedSubject);
    }
    return list;
  }, [subjects, tasks, taskId]);

  useEffect(() => {
    if (taskId && !tasksLoading && !timerTasks.some((task) => task.id === taskId)) setTaskId("");
  }, [taskId, tasksLoading, timerTasks]);

  const elapsedSeconds = active ? computeTimerElapsed(active, offsetMs, nowMs) : 0;

  function findTaskTitle(id: string | null | undefined): string | null {
    if (!id) return null;
    return tasks.find((task) => task.id === id)?.title ?? records?.find((record) => record.task?.id === id)?.task?.title ?? null;
  }

  function findSubject(id: string | null | undefined): StudySubject | null {
    if (!id) return null;
    return (
      subjects.find((subject) => subject.id === id) ??
      tasks.find((task) => task.subject?.id === id)?.subject ??
      records?.find((record) => record.subject?.id === id)?.subject ??
      null
    );
  }

  const activeTaskTitle = findTaskTitle(active?.taskId);
  const activeSubject = findSubject(active?.subjectId);
  const activePrimaryLine = active
    ? activeTaskTitle
      ? `任务 · ${activeTaskTitle}`
      : activeSubject
        ? `科目 · ${activeSubject.name}`
        : "自由学习"
    : null;

  const outcomeTaskTitle = outcome ? findTaskTitle(outcome.taskId) : null;
  const outcomeSubject = outcome ? findSubject(outcome.subjectId) : null;
  const outcomeLabel = outcome
    ? outcomeTaskTitle ?? outcomeSubject?.name ?? (outcome.note.trim() || "自由学习")
    : "";

  const timerStatus: "loading" | "idle" | "running" | "paused" = loading
    ? "loading"
    : active
      ? active.status
      : "idle";
  const statusLabel =
    timerStatus === "loading"
      ? "正在同步…"
      : timerStatus === "running"
        ? "计时中"
        : timerStatus === "paused"
          ? "已暂停"
          : "等待开始";

  async function handleControlError(error: unknown, fallback: string) {
    const message = planErrorMessage(error, fallback);
    if (error instanceof ApiError && (error.status === 404 || error.status === 409)) {
      const synced = await loadTimer("sync");
      setActionError(synced === undefined ? `${message} 同时未能重新读取当前计时状态。` : message);
    } else {
      setActionError(message);
    }
  }

  async function handleStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || active) return;
    setBusy("start");
    setActionError("");
    const input: StartTimerInput = {};
    if (taskId) input.taskId = taskId;
    if (effectiveSubjectId) input.subjectId = effectiveSubjectId;
    const trimmedNote = note.trim();
    if (trimmedNote) input.note = trimmedNote;

    try {
      const started = await startTimer(input);
      applyActive(started);
      setOutcome(null);
      setTaskId("");
      setSubjectId("");
      setNote("");
      showToast("学习计时已开始。", "success");
      onTimerStarted();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        // Another tab may already hold the timer (or the task was just completed):
        // reload the authoritative state before telling the user what happened.
        const synced = await loadTimer("sync");
        if (synced) {
          setTaskId("");
          setSubjectId("");
          setNote("");
        }
        const message = planErrorMessage(error, "计时状态有变化，请查看当前计时。");
        setActionError(synced === undefined ? `${message} 同时未能重新读取当前计时状态，请稍后重试。` : message);
        // The conflict may come from a task completed elsewhere; refresh the picker.
        onTimerStarted();
      } else {
        setActionError(planErrorMessage(error, "暂时无法开始计时，请稍后再试。"));
      }
    } finally {
      setBusy(null);
    }
  }

  async function handlePause() {
    if (busy) return;
    setBusy("pause");
    setActionError("");
    try {
      const next = await pauseTimer();
      applyActive(next);
      showToast("计时已暂停。", "info");
    } catch (error) {
      await handleControlError(error, "暂时无法暂停计时，请稍后再试。");
    } finally {
      setBusy(null);
    }
  }

  async function handleResume() {
    if (busy) return;
    setBusy("resume");
    setActionError("");
    try {
      const next = await resumeTimer();
      applyActive(next);
      showToast("计时已继续。", "info");
    } catch (error) {
      await handleControlError(error, "暂时无法继续计时，请稍后再试。");
    } finally {
      setBusy(null);
    }
  }

  async function handleStop() {
    if (busy) return;
    setBusy("stop");
    setActionError("");
    try {
      const record = await stopTimer();
      applyActive(null);
      setOutcome(record);
      showToast(`本次学习已保存，时长 ${formatHms(record.durationSeconds)}。`, "success");
      void loadRecords();
    } catch (error) {
      await handleControlError(error, "暂时无法结束计时，请稍后再试。");
    } finally {
      setBusy(null);
    }
  }

  async function handleCancel() {
    if (busy) return;
    setBusy("cancel");
    setCancelError("");
    try {
      await cancelTimer();
      applyActive(null);
      setOutcome(null);
      setCancelOpen(false);
      showToast("本次计时已放弃，没有保存学习记录。", "info");
      onTimerStarted();
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 409)) {
        await loadTimer("sync");
      }
      setCancelError(planErrorMessage(error, "暂时无法放弃本次计时，请稍后再试。"));
    } finally {
      setBusy(null);
    }
  }

  function requestDeleteRecord(target: DeleteRecordTarget) {
    setDeleteError("");
    setDeleteTarget(target);
  }

  async function handleDeleteRecord() {
    if (!deleteTarget || deleteBusy) return;
    const target = deleteTarget;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await deleteStudyRecord(target.id);
      setRecords((current) => (current ? current.filter((record) => record.id !== target.id) : current));
      setOutcome((current) => (current?.id === target.id ? null : current));
      setDeleteTarget(null);
      showToast("学习记录已删除。", "success");
      void loadRecords();
    } catch (error) {
      setDeleteError(planErrorMessage(error, "暂时无法删除这条学习记录，请稍后再试。"));
      void loadRecords();
    } finally {
      setDeleteBusy(false);
    }
  }

  const previewRecords = records ? records.slice(0, RECORD_PREVIEW_LIMIT) : [];

  return (
    <section
      className="paper-panel overflow-hidden rounded-[26px]"
      aria-labelledby="study-timer-heading"
    >
      <div className="grid lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)]">
        <div className="relative isolate overflow-hidden bg-rail p-6 text-rail-ink sm:p-8">
          <span className="dot-grid pointer-events-none absolute inset-0 -z-10 opacity-30" aria-hidden="true" />
          <span
            className="pointer-events-none absolute -right-16 -top-20 -z-10 size-56 rounded-full border border-rail-line"
            aria-hidden="true"
          />
          <span
            className="pointer-events-none absolute -right-6 -top-10 -z-10 size-32 rounded-full border border-rail-line/70"
            aria-hidden="true"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              id="study-timer-heading"
              className="font-mono text-[0.58rem] uppercase tracking-[0.2em] text-rail-muted"
            >
              STUDY TIMER / 真实计时
            </h2>
            <span
              className={cn(
                "inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[0.64rem] font-semibold",
                timerStatus === "running" && "bg-rail-accent/15 text-rail-accent",
                timerStatus === "paused" && "border border-rail-line bg-rail-raised text-rail-ink",
                (timerStatus === "idle" || timerStatus === "loading") && "border border-rail-line text-rail-muted",
              )}
            >
              {timerStatus === "running" ? (
                <span className="size-1.5 rounded-full bg-rail-accent" aria-hidden="true" />
              ) : null}
              {statusLabel}
            </span>
          </div>

          <div
            role="timer"
            aria-label={`已学习 ${formatHms(elapsedSeconds)}`}
            className="mt-8 font-mono text-[clamp(2.7rem,5.4vw,4.5rem)] font-medium leading-none tracking-[-0.045em] text-rail-ink tabular-nums"
          >
            {formatHms(elapsedSeconds)}
          </div>

          <p className="mt-4 min-h-[1.5rem] break-words text-[0.8rem] leading-6 text-rail-muted">
            {activePrimaryLine ?? "准备好后，从右侧开始一段专注。"}
          </p>
          {active?.note.trim() ? (
            <p className="mt-1 line-clamp-2 break-words text-[0.74rem] leading-6 text-rail-muted">
              备注：{active.note}
            </p>
          ) : null}

          {active ? (
            <div className="mt-7 flex flex-wrap gap-2.5">
              {active.status === "running" ? (
                <button
                  type="button"
                  className={RAIL_BUTTON_SECONDARY}
                  onClick={() => void handlePause()}
                  disabled={busy !== null}
                >
                  <Pause className="size-3.5" aria-hidden="true" />
                  {busy === "pause" ? "正在暂停…" : "暂停计时"}
                </button>
              ) : (
                <button
                  type="button"
                  className={RAIL_BUTTON_PRIMARY}
                  onClick={() => void handleResume()}
                  disabled={busy !== null}
                >
                  <Play className="size-3.5" aria-hidden="true" />
                  {busy === "resume" ? "正在继续…" : "继续计时"}
                </button>
              )}
              <button
                type="button"
                className={RAIL_BUTTON_STOP}
                onClick={() => void handleStop()}
                disabled={busy !== null}
              >
                <Square className="size-3" fill="currentColor" aria-hidden="true" />
                {busy === "stop" ? "正在保存…" : "结束并保存"}
              </button>
              <button
                type="button"
                className={RAIL_BUTTON_CANCEL}
                onClick={() => {
                  setCancelError("");
                  setCancelOpen(true);
                }}
                disabled={busy !== null}
              >
                <X className="size-3.5" aria-hidden="true" />
                放弃本次计时
              </button>
            </div>
          ) : null}

          <p className="mt-7 border-t border-rail-line pt-4 text-[0.68rem] leading-6 text-rail-muted">
            只有运行中的时间会计入学习记录；暂停期间计时不会增加。保存后仍可在下方记录中删除或撤销保存。
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-5 p-6 sm:p-8">
          {loadError ? (
            <PlanAlert>
              <div className="flex flex-col items-start gap-3">
                <span>计时状态暂时没有读取出来：{loadError}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void loadTimer("initial")}
                  disabled={busy !== null}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  重新读取计时状态
                </Button>
              </div>
            </PlanAlert>
          ) : null}

          {outcome ? (
            <div
              role="status"
              className="flex items-start gap-3 rounded-[16px] border border-success/30 bg-success-wash px-4 py-3.5"
            >
              <span
                className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-success/15 text-success"
                aria-hidden="true"
              >
                <CircleCheck className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[0.8rem] font-semibold text-ink">学习记录已保存</p>
                <p className="mt-0.5 break-words text-[0.74rem] leading-6 text-ink-soft">
                  本次专注{" "}
                  <span className="font-mono font-semibold text-ink">{formatHms(outcome.durationSeconds)}</span>
                  {outcomeLabel ? ` · ${outcomeLabel}` : ""} · 结束于 {formatLocalTime(outcome.endedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  requestDeleteRecord({
                    id: outcome.id,
                    label: outcomeLabel || "自由学习",
                    meta: `${formatLocalDateTime(outcome.endedAt ?? outcome.startedAt)} · ${formatHms(outcome.durationSeconds)}`,
                  })
                }
                disabled={busy !== null || deleteBusy}
                className="shrink-0 rounded-full border border-clay/30 px-2.5 py-1 text-[0.68rem] font-semibold text-clay transition hover:bg-clay-wash disabled:cursor-not-allowed disabled:opacity-45"
              >
                撤销保存
              </button>
            </div>
          ) : null}

          {actionError ? <PlanAlert>{actionError}</PlanAlert> : null}

          {active ? (
            <>
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "size-2 rounded-full",
                      active.status === "running" ? "bg-success" : "bg-muted",
                    )}
                    aria-hidden="true"
                  />
                  <h3 className="font-serif text-[1.24rem] font-semibold tracking-[-0.02em] text-ink">
                    {active.status === "running" ? "专注进行中" : "计时已暂停"}
                  </h3>
                </div>
                <p className="mt-2 text-[0.78rem] leading-6 text-muted">
                  {active.status === "running"
                    ? "保持节奏，结束时这次专注会自动保存为学习记录。"
                    : "暂停期间时间不会增加。准备好后，在左侧点击“继续计时”。"}
                </p>
              </div>

              <dl className="grid gap-2.5 rounded-[16px] border border-line bg-paper/70 px-4 py-3.5 text-[0.76rem]">
                <div className="flex items-start justify-between gap-4">
                  <dt className="shrink-0 text-muted">关联任务</dt>
                  <dd className="min-w-0 break-words text-right font-medium text-ink">
                    {activeTaskTitle ?? "未关联任务"}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="shrink-0 text-muted">科目</dt>
                  <dd className="min-w-0 break-words text-right font-medium text-ink">
                    {activeSubject?.name ?? "未指定科目"}
                  </dd>
                </div>
                {active.note.trim() ? (
                  <div className="flex items-start justify-between gap-4">
                    <dt className="shrink-0 text-muted">备注</dt>
                    <dd className="min-w-0 break-words text-right font-medium text-ink">{active.note.trim()}</dd>
                  </div>
                ) : null}
                <div className="flex items-start justify-between gap-4">
                  <dt className="shrink-0 text-muted">开始时间</dt>
                  <dd className="min-w-0 break-words text-right font-medium text-ink">
                    {formatLocalDateTime(active.startedAt)}
                  </dd>
                </div>
              </dl>

              <p className="text-[0.7rem] leading-6 text-muted">
                计时状态由服务器保存。关闭或刷新页面后，再回到这里会恢复当前状态。
              </p>
            </>
          ) : loading ? (
            <p className="text-[0.8rem] leading-7 text-muted" aria-busy="true">
              正在读取计时状态…
            </p>
          ) : loadError ? null : (
            <form onSubmit={handleStart} noValidate className="flex flex-col gap-4">
              <div>
                <h3 className="font-serif text-[1.24rem] font-semibold tracking-[-0.02em] text-ink">
                  开始一段专注
                </h3>
                <p className="mt-1.5 text-[0.78rem] leading-6 text-muted">
                  可以关联一个未完成的任务，也可以只选科目自由学习。只有运行中的时间会计入学习记录。
                </p>
              </div>

              <Field
                label="关联任务"
                htmlFor={`${uid}-task`}
                optional
                hint={
                  tasksError
                    ? "可计时任务列表暂时没有读取出来，仍可以开始自由计时或只选科目。"
                    : "只列出未完成的任务。"
                }
              >
                <Select
                  id={`${uid}-task`}
                  value={taskId}
                  onChange={(event) => setTaskId(event.target.value)}
                  disabled={busy !== null || tasksLoading}
                >
                  <option value="">{tasksLoading ? "正在读取可计时任务…" : "自由学习（不关联任务）"}</option>
                  {timerTasks.map((task) => (
                    <option key={task.id} value={task.id}>
                      {task.title}
                      {task.subject ? ` · ${task.subject.name}` : ""}
                    </option>
                  ))}
                </Select>
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="科目"
                  htmlFor={`${uid}-subject`}
                  optional
                  hint={
                    selectedTask?.subject
                      ? "跟随所选任务自动关联。"
                      : selectedTask
                        ? "该任务没有科目，可以在这里补充。"
                        : "不选则只记录时长。"
                  }
                >
                  <Select
                    id={`${uid}-subject`}
                    value={effectiveSubjectId}
                    onChange={(event) => setSubjectId(event.target.value)}
                    disabled={busy !== null || Boolean(selectedTask?.subject)}
                  >
                    <option value="">不指定科目</option>
                    {subjectChoices.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="备注" htmlFor={`${uid}-note`} optional hint="最多 300 个字符。">
                  <Input
                    id={`${uid}-note`}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="例如：复习第三章例题"
                    maxLength={300}
                    autoComplete="off"
                  />
                </Field>
              </div>

              <div>
                <Button type="submit" variant="primary" size="md" disabled={busy !== null}>
                  <Play className="size-4" aria-hidden="true" />
                  {busy === "start" ? "正在开始…" : "开始计时"}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>

      <div className="border-t border-line bg-paper/40 px-6 py-5 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[0.78rem] font-semibold tracking-[0.01em] text-ink">最近的学习记录</h3>
          <span className="text-[0.66rem] text-muted">
            {records && records.length > 0
              ? `最近 ${Math.min(records.length, RECORD_PREVIEW_LIMIT)} 次已保存计时`
              : "仅显示已结束并保存的计时"}
          </span>
        </div>

        {recordsError ? (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-[0.74rem] leading-6 text-clay">
            <span>最近的学习记录暂时没有读取出来：{recordsError}</span>
            <button
              type="button"
              onClick={() => void loadRecords()}
              className="font-semibold underline decoration-clay/40 underline-offset-4 transition hover:decoration-clay"
            >
              重试
            </button>
          </div>
        ) : records === null || (recordsLoading && records.length === 0) ? (
          <p className="mt-3 text-[0.74rem] leading-6 text-muted" aria-busy="true">
            正在读取最近的学习记录…
          </p>
        ) : records.length === 0 ? (
          <p className="mt-3 text-[0.74rem] leading-6 text-muted">
            还没有已保存的学习记录。结束一次计时后，这次专注会出现在这里。
          </p>
        ) : (
          <ul
            className={cn(
              "mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3",
              recordsLoading && "opacity-60",
            )}
            aria-label="最近已保存的学习记录"
          >
            {previewRecords.map((record) => {
              const recordLabel = record.task?.title ?? record.subject?.name ?? (record.note.trim() || "自由学习");
              return (
                <li
                  key={record.id}
                  className="flex min-w-0 items-center justify-between gap-2 rounded-[12px] border border-line bg-surface-raised px-3.5 py-2.5"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[0.76rem] font-medium text-ink-soft">
                      {recordLabel}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[0.64rem] text-muted">
                      <Clock3 className="size-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {formatLocalDateTime(record.endedAt ?? record.startedAt)}
                        {record.task && record.subject ? ` · ${record.subject.name}` : ""}
                      </span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-0.5">
                    <span className="mr-1 font-mono text-[0.78rem] font-semibold tabular-nums text-ink">
                      {formatHms(record.durationSeconds)}
                    </span>
                    <button
                      type="button"
                      aria-label={`删除学习记录：${recordLabel}`}
                      title="删除学习记录"
                      onClick={() =>
                        requestDeleteRecord({
                          id: record.id,
                          label: recordLabel,
                          meta: `${formatLocalDateTime(record.endedAt ?? record.startedAt)} · ${formatHms(record.durationSeconds)}`,
                        })
                      }
                      disabled={deleteBusy}
                      className="inline-grid size-8 shrink-0 place-items-center rounded-full text-muted transition hover:bg-clay-wash hover:text-clay disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Modal
        open={cancelOpen}
        onClose={() => {
          if (busy !== "cancel") setCancelOpen(false);
        }}
        title="放弃本次计时？"
        description="放弃后，本次专注不会被保存为学习记录。"
        footer={
          <>
            <Button
              variant="secondary"
              size="md"
              onClick={() => setCancelOpen(false)}
              disabled={busy === "cancel"}
            >
              继续计时
            </Button>
            <Button variant="primary" size="md" onClick={() => void handleCancel()} disabled={busy !== null}>
              <X className="size-3.5" aria-hidden="true" />
              {busy === "cancel" ? "正在放弃…" : "确认放弃"}
            </Button>
          </>
        }
      >
        <div className="px-5 py-5 sm:px-6">
          <p className="text-[0.8rem] leading-7 text-ink-soft">
            当前已累计{" "}
            <span className="font-mono font-semibold text-ink">{formatHms(elapsedSeconds)}</span>
            ，放弃后这次计时会立即丢弃且无法恢复。关联任务会保留在任务列表中。
          </p>
          {cancelError ? (
            <PlanAlert className="mt-4">
              <span>{cancelError}</span>
            </PlanAlert>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleteBusy) setDeleteTarget(null);
        }}
        title="删除这条学习记录？"
        description={deleteTarget ? `${deleteTarget.label} · ${deleteTarget.meta}` : undefined}
        footer={
          <>
            <Button variant="secondary" size="md" onClick={() => setDeleteTarget(null)} disabled={deleteBusy}>
              保留记录
            </Button>
            <Button variant="primary" size="md" onClick={() => void handleDeleteRecord()} disabled={deleteBusy}>
              <Trash2 className="size-3.5" aria-hidden="true" />
              {deleteBusy ? "正在删除…" : "确认删除"}
            </Button>
          </>
        }
      >
        <div className="px-5 py-5 sm:px-6">
          <p className="text-[0.8rem] leading-7 text-ink-soft">
            删除后无法恢复，学习总时长、每日趋势和科目统计会立即重新计算。关联任务和其他学习记录不会受到影响。
          </p>
          {deleteError ? (
            <PlanAlert className="mt-4">
              <span>{deleteError}</span>
            </PlanAlert>
          ) : null}
        </div>
      </Modal>
    </section>
  );
}
