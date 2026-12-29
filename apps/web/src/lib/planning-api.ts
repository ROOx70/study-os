import { ApiError, apiRequest } from "./api";

/**
 * Typed client for the Phase 5 planning module.
 * Shapes mirror `apps/api/src/modules/planning/plans.ts`.
 *
 * `apiRequest` already prefixes every path with `/api/v1`.
 */

/* -------------------------------------------------------------------------- */
/* Plans                                                                      */
/* -------------------------------------------------------------------------- */

export type PlanStatus = "active" | "archived";

export type StudyPlan = {
  id: string;
  title: string;
  description: string;
  status: PlanStatus;
  startDate: string;
  endDate: string;
  taskCount: number;
  completedTaskCount: number;
  createdAt?: string;
};

export type PlanInput = {
  title: string;
  description?: string;
  startDate: string;
  endDate: string;
};

export type PlanPatchInput = Partial<PlanInput> & {
  status?: PlanStatus;
};

export async function listPlans(): Promise<StudyPlan[]> {
  const data = await apiRequest<{ plans: StudyPlan[] }>("/plans");
  return data.plans;
}

export async function createPlan(input: PlanInput): Promise<StudyPlan> {
  const data = await apiRequest<{ plan: StudyPlan }>("/plans", { method: "POST", body: input });
  return data.plan;
}

export async function updatePlan(planId: string, input: PlanPatchInput): Promise<StudyPlan> {
  const data = await apiRequest<{ plan: StudyPlan }>(`/plans/${encodeURIComponent(planId)}`, {
    method: "PATCH",
    body: input,
  });
  return data.plan;
}

export async function deletePlan(planId: string): Promise<void> {
  await apiRequest<void>(`/plans/${encodeURIComponent(planId)}`, { method: "DELETE" });
}

/* -------------------------------------------------------------------------- */
/* Tasks                                                                      */
/* -------------------------------------------------------------------------- */

export type TaskPriority = "low" | "medium" | "high";
export type TaskStatus = "todo" | "in_progress" | "completed";

export type TaskSubject = {
  id: string;
  name: string;
  color: string;
};

export type TaskPlanRef = {
  id: string;
  title: string;
};

export const PERIODS = { morning: "上午", afternoon: "下午", evening: "晚上" } as const;
export type Period = keyof typeof PERIODS;

export type ChecklistItem = { id: string; title: string; done: boolean };

export type StudyTask = {
  checklist?: ChecklistItem[];
  period?: Period | null;
  id: string;
  title: string;
  description: string;
  dueDate: string;
  plannedMinutes: number;
  priority: TaskPriority;
  status: TaskStatus;
  completedAt: string | null;
  subject: TaskSubject | null;
  plan: TaskPlanRef | null;
  createdAt?: string;
  updatedAt?: string;
};

export type TaskQuery = {
  from?: string;
  to?: string;
  status?: TaskStatus;
  subjectId?: string;
  planId?: string;
};

export type TaskInput = {
  checklist?: ChecklistItem[];
  period?: Period | null;
  title: string;
  description?: string;
  dueDate: string;
  plannedMinutes?: number;
  priority?: TaskPriority;
  status?: TaskStatus;
  subjectId?: string | null;
  planId?: string | null;
};

export type TaskPatchInput = Partial<TaskInput> & { expectedUpdatedAt?: string };

function toQueryString(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

export async function listTasks(query: TaskQuery = {}): Promise<StudyTask[]> {
  const search = toQueryString({
    from: query.from,
    to: query.to,
    status: query.status,
    subjectId: query.subjectId,
    planId: query.planId,
  });
  const data = await apiRequest<{ tasks: StudyTask[] }>(`/tasks${search}`);
  return data.tasks;
}

export async function createTask(input: TaskInput): Promise<StudyTask> {
  const data = await apiRequest<{ task: StudyTask }>("/tasks", { method: "POST", body: input });
  return data.task;
}

export async function createTaskBatch(input: TaskInput[]): Promise<StudyTask[]> {
  const data = await apiRequest<{ tasks: StudyTask[] }>("/tasks/batch", { method: "POST", body: input });
  return data.tasks;
}

export async function updateTask(taskId: string, input: TaskPatchInput): Promise<StudyTask> {
  const data = await apiRequest<{ task: StudyTask }>(`/tasks/${encodeURIComponent(taskId)}`, {
    method: "PATCH",
    body: input,
  });
  return data.task;
}

export async function deleteTask(taskId: string): Promise<void> {
  await apiRequest<void>(`/tasks/${encodeURIComponent(taskId)}`, { method: "DELETE" });
}

/* -------------------------------------------------------------------------- */
/* Subjects (for task and timer pickers)                                      */
/* -------------------------------------------------------------------------- */

export type StudySubject = TaskSubject;

export async function listPlanSubjects(): Promise<StudySubject[]> {
  const data = await apiRequest<{ subjects: StudySubject[] }>("/subjects");
  return data.subjects;
}

/* -------------------------------------------------------------------------- */
/* Study timer                                                                */
/* -------------------------------------------------------------------------- */

export type ActiveTimerStatus = "running" | "paused";

export type TimerSnapshot = {
  id: string;
  status: ActiveTimerStatus | "ended";
  taskId: string | null;
  subjectId: string | null;
  note: string;
  startedAt: string;
  lastResumedAt: string | null;
  accumulatedSeconds: number;
  elapsedSeconds: number;
  serverNow: string;
  durationSeconds: number;
  endedAt: string | null;
};

export type ActiveTimer = TimerSnapshot & { status: ActiveTimerStatus };
export type StoppedTimerRecord = TimerSnapshot & { status: "ended" };

export type StudyRecord = TimerSnapshot & {
  status: "ended";
  subject: TaskSubject | null;
  task: TaskPlanRef | null;
};

export type TimerState = {
  active: ActiveTimer | null;
  serverNow: string;
};

export type StartTimerInput = {
  taskId?: string;
  subjectId?: string;
  note?: string;
};

export async function getTimer(): Promise<TimerState> {
  return apiRequest<TimerState>("/timer");
}

export async function startTimer(input: StartTimerInput = {}): Promise<ActiveTimer> {
  const data = await apiRequest<{ active: ActiveTimer }>("/timer/start", { method: "POST", body: input });
  return data.active;
}

export async function pauseTimer(): Promise<ActiveTimer> {
  const data = await apiRequest<{ active: ActiveTimer }>("/timer/pause", { method: "POST" });
  return data.active;
}

export async function resumeTimer(): Promise<ActiveTimer> {
  const data = await apiRequest<{ active: ActiveTimer }>("/timer/resume", { method: "POST" });
  return data.active;
}

export async function stopTimer(): Promise<StoppedTimerRecord> {
  const data = await apiRequest<{ record: StoppedTimerRecord }>("/timer/stop", { method: "POST" });
  return data.record;
}

export async function cancelTimer(): Promise<void> {
  await apiRequest<void>("/timer/cancel", { method: "POST" });
}

export async function listStudyRecords(limit = 30): Promise<StudyRecord[]> {
  const safeLimit = Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : 30;
  const data = await apiRequest<{ records: StudyRecord[] }>(`/study-records?limit=${safeLimit}`);
  return data.records;
}

export async function deleteStudyRecord(recordId: string): Promise<void> {
  await apiRequest<void>(`/study-records/${encodeURIComponent(recordId)}`, { method: "DELETE" });
}

/* -------------------------------------------------------------------------- */
/* Error helper                                                               */
/* -------------------------------------------------------------------------- */

export function planErrorMessage(error: unknown, fallback = "操作失败，请稍后再试。"): string {
  if (error instanceof ApiError) return error.message || fallback;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
