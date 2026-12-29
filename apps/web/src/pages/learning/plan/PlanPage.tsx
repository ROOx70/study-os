import { Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useToast } from "../../../app/ToastProvider";
import { Button } from "../../../components/ui/Button";
import { Modal } from "../../../components/ui/Modal";
import {
  deletePlan,
  deleteTask,
  listPlanSubjects,
  listPlans,
  listTasks,
  planErrorMessage,
  updatePlan,
  updateTask,
  type StudyPlan,
  type StudySubject,
  type StudyTask,
  type TaskStatus,
} from "../../../lib/planning-api";
import { PlanFormModal, type PlanSavedMode } from "./PlanFormModal";
import { PlanSection } from "./PlanSection";
import { PlanAlert, createDefaultTaskFilters, localDateString, type TaskFilters } from "./plan-shared";
import { StudyTimerCard } from "./StudyTimerCard";
import { TaskFormModal, type TaskSavedMode } from "./TaskFormModal";
import { TaskSection } from "./TaskSection";

/** Default due date for a new task: today when visible in the current date range. */
function defaultDueDateFor(filters: TaskFilters): string {
  const today = localDateString();
  if (filters.from && today < filters.from) return filters.from;
  if (filters.to && today > filters.to) return filters.to;
  return today;
}

export function PlanPage() {
  const { showToast } = useToast();

  const [subjects, setSubjects] = useState<StudySubject[]>([]);
  const [subjectsError, setSubjectsError] = useState("");
  const [subjectsKey, setSubjectsKey] = useState(0);

  const [plans, setPlans] = useState<StudyPlan[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState("");
  const [plansKey, setPlansKey] = useState(0);
  const [plansActionError, setPlansActionError] = useState("");
  const [planBusyId, setPlanBusyId] = useState<string | null>(null);

  const [filters, setFilters] = useState<TaskFilters>(() => createDefaultTaskFilters());
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [tasksLoading, setTasksLoading] = useState(true);
  const [tasksError, setTasksError] = useState("");
  const [tasksKey, setTasksKey] = useState(0);
  const [tasksActionError, setTasksActionError] = useState("");
  const [taskBusyId, setTaskBusyId] = useState<string | null>(null);

  // Unfiltered task list just for the timer picker (open work only is derived there).
  const [allTasks, setAllTasks] = useState<StudyTask[]>([]);
  const [allTasksLoading, setAllTasksLoading] = useState(true);
  const [allTasksError, setAllTasksError] = useState("");

  const [planModal, setPlanModal] = useState<{ open: boolean; plan: StudyPlan | null }>({
    open: false,
    plan: null,
  });
  const [taskModal, setTaskModal] = useState<{ open: boolean; task: StudyTask | null }>({
    open: false,
    task: null,
  });
  const [deletePlanTarget, setDeletePlanTarget] = useState<StudyPlan | null>(null);
  const [deleteTaskTarget, setDeleteTaskTarget] = useState<StudyTask | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const refreshTasks = useCallback(() => setTasksKey((key) => key + 1), []);
  const refreshPlanning = useCallback(() => {
    setTasksKey((key) => key + 1);
    setPlansKey((key) => key + 1);
  }, []);

  /* ----------------------------- loading ----------------------------- */

  useEffect(() => {
    let cancelled = false;
    listPlanSubjects()
      .then((list) => {
        if (cancelled) return;
        setSubjects(list);
        setSubjectsError("");
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setSubjectsError(planErrorMessage(cause, "暂时无法读取科目列表。"));
      });
    return () => {
      cancelled = true;
    };
  }, [subjectsKey]);

  useEffect(() => {
    let cancelled = false;
    setPlansLoading(true);
    listPlans()
      .then((list) => {
        if (cancelled) return;
        setPlans(list);
        setPlansError("");
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setPlansError(planErrorMessage(cause, "暂时无法读取学习计划。"));
      })
      .finally(() => {
        if (!cancelled) setPlansLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [plansKey]);

  useEffect(() => {
    let cancelled = false;
    setTasksLoading(true);
    listTasks({
      from: filters.from || undefined,
      to: filters.to || undefined,
      status: filters.status || undefined,
      subjectId: filters.subjectId || undefined,
      planId: filters.planId || undefined,
    })
      .then((list) => {
        if (cancelled) return;
        setTasks(list);
        setTasksError("");
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setTasksError(planErrorMessage(cause, "暂时无法读取学习任务。"));
      })
      .finally(() => {
        if (!cancelled) setTasksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filters, tasksKey]);

  useEffect(() => {
    let cancelled = false;
    setAllTasksLoading(true);
    listTasks()
      .then((list) => {
        if (cancelled) return;
        setAllTasks(list);
        setAllTasksError("");
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setAllTasksError(planErrorMessage(cause, "可计时任务列表暂时没有读取出来。"));
      })
      .finally(() => {
        if (!cancelled) setAllTasksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tasksKey]);

  // If the plan filter points at a plan that no longer exists (deleted, or not
  // returned by the server), clear it instead of leaving an invisible filter.
  useEffect(() => {
    if (plansLoading || plansError) return;
    setFilters((current) => {
      if (!current.planId) return current;
      return plans.some((plan) => plan.id === current.planId) ? current : { ...current, planId: "" };
    });
  }, [plans, plansLoading, plansError]);

  /* ----------------------------- plans ----------------------------- */

  function openCreatePlan() {
    setPlansActionError("");
    setPlanModal({ open: true, plan: null });
  }

  function openEditPlan(plan: StudyPlan) {
    setPlansActionError("");
    setPlanModal({ open: true, plan });
  }

  function handlePlanSaved(plan: StudyPlan, mode: PlanSavedMode) {
    setPlanModal({ open: false, plan: null });
    showToast(
      mode === "created" ? `学习计划「${plan.title}」已创建。` : `学习计划「${plan.title}」已更新。`,
      "success",
    );
    refreshPlanning();
  }

  async function handleArchiveToggle(plan: StudyPlan) {
    if (planBusyId) return;
    setPlanBusyId(plan.id);
    setPlansActionError("");
    const nextStatus = plan.status === "active" ? "archived" : "active";
    try {
      // The API's update schema requires at least one core field (status is read
      // from the raw body), so always send the plan fields alongside `status`.
      await updatePlan(plan.id, {
        title: plan.title,
        description: plan.description,
        startDate: plan.startDate,
        endDate: plan.endDate,
        status: nextStatus,
      });
      showToast(
        nextStatus === "archived"
          ? `计划「${plan.title}」已归档。`
          : `计划「${plan.title}」已恢复为进行中。`,
        "success",
      );
      refreshPlanning();
    } catch (error) {
      setPlansActionError(planErrorMessage(error, "暂时无法更新计划状态，请稍后再试。"));
    } finally {
      setPlanBusyId(null);
    }
  }

  function openDeletePlan(plan: StudyPlan) {
    setDeleteError("");
    setDeletePlanTarget(plan);
  }

  function closeDeletePlan() {
    if (deleteBusy) return;
    setDeletePlanTarget(null);
    setDeleteError("");
  }

  async function confirmDeletePlan() {
    const plan = deletePlanTarget;
    if (!plan || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await deletePlan(plan.id);
      setDeletePlanTarget(null);
      setPlansActionError("");
      showToast(
        plan.taskCount > 0
          ? `计划「${plan.title}」已删除，关联任务已保留。`
          : `计划「${plan.title}」已删除。`,
        "success",
      );
      refreshPlanning();
    } catch (error) {
      setDeleteError(planErrorMessage(error, "暂时无法删除学习计划，请稍后再试。"));
    } finally {
      setDeleteBusy(false);
    }
  }

  /* ----------------------------- tasks ----------------------------- */

  function handleFiltersChange(next: TaskFilters) {
    setTasksActionError("");
    setFilters(next);
  }

  function handleResetFilters() {
    setTasksActionError("");
    setFilters(createDefaultTaskFilters());
  }

  function openCreateTask() {
    setTasksActionError("");
    setTaskModal({ open: true, task: null });
  }

  function openEditTask(task: StudyTask) {
    setTasksActionError("");
    setTaskModal({ open: true, task });
  }

  function handleTaskSaved(task: StudyTask, mode: TaskSavedMode, count = 1, lastDate = task.dueDate) {
    if (mode === "created") setFilters(current => ({ ...current, from: task.dueDate, to: lastDate, status: "", subjectId: "", planId: "" }));
    setTaskModal({ open: false, task: null });
    showToast(
      count > 1 ? `已创建 ${count} 项学习任务。` : mode === "created" ? `学习任务「${task.title}」已创建。` : `学习任务「${task.title}」已更新。`,
      "success",
    );
    refreshPlanning();
  }

  async function handleCheck(task: StudyTask, id: string, done: boolean) {
    if (taskBusyId) return;
    setTaskBusyId(task.id);
    setTasksActionError("");
    try {
      await updateTask(task.id, {
        expectedUpdatedAt: task.updatedAt,
        checklist: task.checklist?.map(item => item.id === id ? { ...item, done } : item),
      });
    } catch (error) {
      setTasksActionError(planErrorMessage(error, "无法保存清单，请重试。"));
    } finally {
      setTaskBusyId(null);
      refreshPlanning();
    }
  }

  async function handleTaskStatusChange(task: StudyTask, status: TaskStatus) {
    if (taskBusyId || task.status === status) return;
    setTaskBusyId(task.id);
    setTasksActionError("");
    try {
      await updateTask(task.id, { status, expectedUpdatedAt: task.updatedAt });
      showToast(
        status === "completed"
          ? `任务「${task.title}」已完成。`
          : status === "in_progress"
            ? `任务「${task.title}」已标记为进行中。`
            : `任务「${task.title}」已恢复为待办。`,
        "success",
      );
      refreshPlanning();
    } catch (error) {
      setTasksActionError(planErrorMessage(error, "暂时无法更新任务状态，请稍后再试。"));
    } finally {
      setTaskBusyId(null);
    }
  }

  function openDeleteTask(task: StudyTask) {
    setTasksActionError("");
    setDeleteError("");
    setDeleteTaskTarget(task);
  }

  function closeDeleteTask() {
    if (deleteBusy) return;
    setDeleteTaskTarget(null);
    setDeleteError("");
  }

  async function confirmDeleteTask() {
    const task = deleteTaskTarget;
    if (!task || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await deleteTask(task.id);
      setDeleteTaskTarget(null);
      setTasksActionError("");
      showToast(`学习任务「${task.title}」已删除。`, "success");
      refreshPlanning();
    } catch (error) {
      setDeleteError(planErrorMessage(error, "暂时无法删除学习任务，请稍后再试。"));
    } finally {
      setDeleteBusy(false);
    }
  }

  const defaultTaskDueDate = defaultDueDateFor(filters);

  return (
    <div className="page-stack page-enter">
      <header className="flex flex-col gap-6 border-b border-line pb-7 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
        <div className="min-w-0">
          <p className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">
            PLANS &amp; FOCUS / 学习计划
          </p>
          <h1 className="mt-4 text-balance font-serif text-[clamp(2.3rem,4.6vw,4.5rem)] font-semibold leading-[1.1] tracking-[-0.045em] text-ink">
            学习计划<span className="text-accent">。</span>
          </h1>
          <p className="mt-4 max-w-3xl text-[0.86rem] leading-8 text-ink-soft">
            把目标拆进日历，把专注交给真实的计时。计划进度只统计已完成的任务，学习时长只累计计时运行中的每一秒。
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 lg:pb-1">
          <Button variant="primary" size="lg" onClick={openCreatePlan}>
            <Plus className="size-4" aria-hidden="true" />
            新建计划
          </Button>
          <Button variant="secondary" size="lg" onClick={openCreateTask}>
            <Plus className="size-4" aria-hidden="true" />
            新建任务
          </Button>
        </div>
      </header>

      {subjectsError ? (
        <PlanAlert>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>科目列表暂时没有读取出来，任务的科目筛选与关联暂时不可用：{subjectsError}</span>
            <Button variant="secondary" size="sm" onClick={() => setSubjectsKey((key) => key + 1)}>
              重新读取科目
            </Button>
          </div>
        </PlanAlert>
      ) : null}

      <StudyTimerCard
        tasks={allTasks}
        tasksLoading={allTasksLoading}
        tasksError={allTasksError}
        subjects={subjects}
        onTimerStarted={refreshTasks}
      />

      <PlanSection
        plans={plans}
        loading={plansLoading}
        error={plansError}
        actionError={plansActionError}
        actionBusyId={planBusyId}
        onRetry={() => setPlansKey((key) => key + 1)}
        onCreate={openCreatePlan}
        onEdit={openEditPlan}
        onArchiveToggle={(plan) => void handleArchiveToggle(plan)}
        onDelete={openDeletePlan}
      />

      <TaskSection
        tasks={tasks}
        loading={tasksLoading}
        error={tasksError}
        actionError={tasksActionError}
        busyTaskId={taskBusyId}
        subjects={subjects}
        plans={plans}
        filters={filters}
        onFiltersChange={handleFiltersChange}
        onResetFilters={handleResetFilters}
        onRetry={refreshTasks}
        onCreate={openCreateTask}
        onEdit={openEditTask}
        onCheck={handleCheck}
        onStatusChange={handleTaskStatusChange}
        onDelete={openDeleteTask}
      />

      <PlanFormModal
        open={planModal.open}
        plan={planModal.plan}
        onClose={() => setPlanModal({ open: false, plan: null })}
        onSaved={handlePlanSaved}
      />

      <TaskFormModal
        open={taskModal.open}
        task={taskModal.task}
        subjects={subjects}
        plans={plans}
        defaultDueDate={defaultTaskDueDate}
        onClose={() => setTaskModal({ open: false, task: null })}
        onSaved={handleTaskSaved}
      />

      <Modal
        open={deletePlanTarget !== null}
        onClose={closeDeletePlan}
        title="删除这个学习计划？"
        description={deletePlanTarget ? `「${deletePlanTarget.title}」将从学习计划列表中移除。` : undefined}
        footer={
          <>
            <Button variant="secondary" size="md" onClick={closeDeletePlan} disabled={deleteBusy}>
              取消
            </Button>
            <Button variant="primary" size="md" onClick={() => void confirmDeletePlan()} disabled={deleteBusy}>
              <Trash2 className="size-3.5" aria-hidden="true" />
              {deleteBusy ? "正在删除…" : "确认删除"}
            </Button>
          </>
        }
      >
        <div className="px-5 py-5 sm:px-6">
          <p className="text-[0.8rem] leading-7 text-ink-soft">
            删除后无法恢复。计划下的学习任务会保留下来，并解除与该计划的关联；已经保存的学习计时记录也不会受影响。
          </p>
          {deleteError ? (
            <PlanAlert className="mt-4">
              <span>{deleteError}</span>
            </PlanAlert>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={deleteTaskTarget !== null}
        onClose={closeDeleteTask}
        title="删除这个学习任务？"
        description={deleteTaskTarget ? `「${deleteTaskTarget.title}」将被永久移除。` : undefined}
        footer={
          <>
            <Button variant="secondary" size="md" onClick={closeDeleteTask} disabled={deleteBusy}>
              取消
            </Button>
            <Button variant="primary" size="md" onClick={() => void confirmDeleteTask()} disabled={deleteBusy}>
              <Trash2 className="size-3.5" aria-hidden="true" />
              {deleteBusy ? "正在删除…" : "确认删除"}
            </Button>
          </>
        }
      >
        <div className="px-5 py-5 sm:px-6">
          <p className="text-[0.8rem] leading-7 text-ink-soft">
            删除后无法恢复，任务状态、备注与计划关联都会一并移除。已经保存的学习记录会保留，但不再关联到这个任务。
          </p>
          {deleteError ? (
            <PlanAlert className="mt-4">
              <span>{deleteError}</span>
            </PlanAlert>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}

export default PlanPage;
