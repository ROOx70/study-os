import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { Button } from "../../../components/ui/Button";
import { Field, Input, Select, TextArea } from "../../../components/ui/Form";
import { Modal } from "../../../components/ui/Modal";
import { ApiError } from "../../../lib/api";
import {
  createTask,
  planErrorMessage,
  updateTask,
  type StudyPlan,
  type StudySubject,
  type StudyTask,
  type TaskInput,
  type TaskPriority,
  type TaskStatus,
} from "../../../lib/planning-api";
import {
  PRIORITY_OPTIONS,
  PlanAlert,
  TASK_STATUS_OPTIONS,
  isValidDateString,
} from "./plan-shared";

type Draft = {
  title: string;
  description: string;
  subjectId: string;
  planId: string;
  dueDate: string;
  plannedMinutes: string;
  priority: TaskPriority;
  status: TaskStatus;
};

type DraftErrors = Partial<Record<keyof Draft, string>>;

const DRAFT_KEYS: (keyof Draft)[] = [
  "title",
  "description",
  "subjectId",
  "planId",
  "dueDate",
  "plannedMinutes",
  "priority",
  "status",
];

function emptyDraft(defaultDueDate: string): Draft {
  return {
    title: "",
    description: "",
    subjectId: "",
    planId: "",
    dueDate: defaultDueDate,
    plannedMinutes: "0",
    priority: "medium",
    status: "todo",
  };
}

function validateDraft(draft: Draft): DraftErrors {
  const errors: DraftErrors = {};
  const title = draft.title.trim();
  if (!title) errors.title = "请输入任务内容。";
  else if (title.length > 160) errors.title = "任务内容最多 160 个字符。";
  if (draft.description.trim().length > 1000) errors.description = "任务说明最多 1000 个字符。";
  if (!draft.dueDate) errors.dueDate = "请选择截止日期。";
  else if (!isValidDateString(draft.dueDate)) errors.dueDate = "请选择有效的截止日期。";
  const minutesText = draft.plannedMinutes.trim();
  if (minutesText === "") {
    // An empty field means "no planned duration"; it is sent as 0.
  } else if (!/^\d+$/.test(minutesText) || Number(minutesText) > 1440) {
    errors.plannedMinutes = "计划时长应为 0–1440 之间的整数分钟。";
  }
  return errors;
}

export type TaskSavedMode = "created" | "updated";

export function TaskFormModal({
  open,
  task,
  subjects,
  plans,
  defaultDueDate,
  onClose,
  onSaved,
}: {
  open: boolean;
  task: StudyTask | null;
  subjects: StudySubject[];
  plans: StudyPlan[];
  defaultDueDate: string;
  onClose: () => void;
  onSaved: (task: StudyTask, mode: TaskSavedMode) => void;
}) {
  const uid = useId();
  const formId = `${uid}-form`;
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(defaultDueDate));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const editing = task !== null;

  // Keep the task's current subject/plan selectable even when the option lists
  // have not loaded yet (or failed), so editing never unlinks a relation by accident.
  const subjectChoices = useMemo(() => {
    const choices: StudySubject[] = [...subjects];
    if (task?.subject && !choices.some((subject) => subject.id === task.subject?.id)) {
      choices.unshift(task.subject);
    }
    return choices;
  }, [subjects, task]);

  const planChoices = useMemo(() => {
    const choices: { id: string; title: string }[] = plans.map((plan) => ({ id: plan.id, title: plan.title }));
    if (task?.plan && !choices.some((plan) => plan.id === task.plan?.id)) {
      choices.unshift(task.plan);
    }
    return choices;
  }, [plans, task]);

  useEffect(() => {
    if (!open) return;
    setDraft(
      task
        ? {
            title: task.title,
            description: task.description ?? "",
            subjectId: task.subject?.id ?? "",
            planId: task.plan?.id ?? "",
            dueDate: task.dueDate,
            plannedMinutes: String(task.plannedMinutes ?? 0),
            priority: task.priority,
            status: task.status,
          }
        : emptyDraft(defaultDueDate),
    );
    setErrors({});
    setFormError("");
    setSaving(false);
  }, [open, task, defaultDueDate]);

  function setField<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
    setFormError("");
  }

  function handleClose() {
    if (!saving) onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validateDraft(draft);
    setErrors(nextErrors);
    setFormError("");
    if (Object.keys(nextErrors).some((key) => nextErrors[key as keyof Draft])) return;

    const payload: TaskInput = {
      title: draft.title.trim(),
      description: draft.description.trim(),
      dueDate: draft.dueDate,
      plannedMinutes: draft.plannedMinutes.trim() === "" ? 0 : Number(draft.plannedMinutes.trim()),
      priority: draft.priority,
      subjectId: draft.subjectId || null,
      planId: draft.planId || null,
      ...(editing ? { status: draft.status } : {}),
    };
    setSaving(true);
    try {
      const saved = task ? await updateTask(task.id, payload) : await createTask(payload);
      onSaved(saved, task ? "updated" : "created");
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        const mapped: DraftErrors = {};
        for (const key of DRAFT_KEYS) {
          const message = error.fieldErrors[key];
          if (message) mapped[key] = message;
        }
        if (Object.keys(mapped).length > 0) setErrors(mapped);
        setFormError(error.fieldErrors._form ?? error.fieldErrors.status ?? planErrorMessage(error));
      } else {
        setFormError(planErrorMessage(error, "暂时无法保存学习任务，请稍后再试。"));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={editing ? "编辑学习任务" : "新建学习任务"}
      description="把任务写具体一点，再设定截止日期和预计时长；科目与计划都可以稍后再补。"
      size="lg"
      footer={
        <>
          <Button variant="secondary" size="md" onClick={handleClose} disabled={saving}>
            取消
          </Button>
          <Button type="submit" form={formId} size="md" disabled={saving}>
            {saving ? "正在保存…" : editing ? "保存修改" : "创建任务"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-5 px-5 py-6 sm:px-6">
        {formError ? <PlanAlert>{formError}</PlanAlert> : null}

        <Field label="任务内容" htmlFor={`${uid}-title`} error={errors.title}>
          <Input
            id={`${uid}-title`}
            value={draft.title}
            onChange={(event) => setField("title", event.target.value)}
            placeholder="例如：完成函数与极限的课后习题"
            maxLength={160}
            invalid={Boolean(errors.title)}
            autoComplete="off"
            autoFocus
          />
        </Field>

        <Field
          label="任务说明"
          htmlFor={`${uid}-description`}
          optional
          error={errors.description}
          hint="补充需要用到的资料或完成标准，最多 1000 个字符。"
        >
          <TextArea
            id={`${uid}-description`}
            value={draft.description}
            onChange={(event) => setField("description", event.target.value)}
            placeholder="例如：教材第 42 页第 1–8 题，做完后对照答案整理错因。"
            maxLength={1000}
            rows={3}
            invalid={Boolean(errors.description)}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="截止日期" htmlFor={`${uid}-due`} error={errors.dueDate}>
            <Input
              id={`${uid}-due`}
              type="date"
              value={draft.dueDate}
              onChange={(event) => setField("dueDate", event.target.value)}
              invalid={Boolean(errors.dueDate)}
            />
          </Field>
          <Field
            label="计划时长（分钟）"
            htmlFor={`${uid}-minutes`}
            error={errors.plannedMinutes}
            hint="0–1440 分钟"
          >
            <Input
              id={`${uid}-minutes`}
              type="number"
              inputMode="numeric"
              min={0}
              max={1440}
              step={1}
              value={draft.plannedMinutes}
              onChange={(event) => setField("plannedMinutes", event.target.value)}
              placeholder="0"
              invalid={Boolean(errors.plannedMinutes)}
            />
          </Field>
          <Field label="优先级" htmlFor={`${uid}-priority`} error={errors.priority}>
            <Select
              id={`${uid}-priority`}
              value={draft.priority}
              onChange={(event) => setField("priority", event.target.value as TaskPriority)}
              invalid={Boolean(errors.priority)}
            >
              {PRIORITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="科目" htmlFor={`${uid}-subject`} optional error={errors.subjectId}>
            <Select
              id={`${uid}-subject`}
              value={draft.subjectId}
              onChange={(event) => setField("subjectId", event.target.value)}
              invalid={Boolean(errors.subjectId)}
            >
              <option value="">不关联科目</option>
              {subjectChoices.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="学习计划" htmlFor={`${uid}-plan`} optional error={errors.planId}>
            <Select
              id={`${uid}-plan`}
              value={draft.planId}
              onChange={(event) => setField("planId", event.target.value)}
              invalid={Boolean(errors.planId)}
            >
              <option value="">不关联计划</option>
              {planChoices.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.title}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {editing ? (
          <Field
            label="任务状态"
            htmlFor={`${uid}-status`}
            error={errors.status}
            hint="开始计时会把待办任务自动标记为进行中。"
          >
            <Select
              id={`${uid}-status`}
              value={draft.status}
              onChange={(event) => setField("status", event.target.value as TaskStatus)}
              invalid={Boolean(errors.status)}
            >
              {TASK_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
      </form>
    </Modal>
  );
}
