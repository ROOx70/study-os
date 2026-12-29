import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { Button } from "../../../components/ui/Button";
import { Field, Input, Select, TextArea } from "../../../components/ui/Form";
import { Modal } from "../../../components/ui/Modal";
import { ApiError } from "../../../lib/api";
import {
  createTask,
  createTaskBatch,
  PERIODS,
  type Period,
  planErrorMessage,
  updateTask,
  type ChecklistItem,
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

import { TaskChecklist } from "./TaskChecklist";

function dateRange(start: string, end: string) {
  if (!isValidDateString(start) || !isValidDateString(end)) return [];
  const first = Date.parse(start);
  const length = (Date.parse(end) - first) / 86400000 + 1;
  if (length < 1 || length > 31) return [];
  return Array.from({ length }, (_, i) => new Date(first + i * 86400000).toISOString().slice(0, 10));
}

type Draft = {
  title: string;
  description: string;
  subjectId: string;
  planId: string;
  dueDate: string;
  period: Period | "";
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
    period: "",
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
  onSaved: (task: StudyTask, mode: TaskSavedMode, count?: number, lastDate?: string) => void;
}) {
  const uid = useId();
  const formId = `${uid}-form`;
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(defaultDueDate));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const editing = task !== null;
  const [split, setSplit] = useState(false);
  const [subjectIds, setSubjectIds] = useState<string[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [endDate, setEndDate] = useState("");
  const [selected, setSelected] = useState("");
  const [pending, setPending] = useState<Record<string, string>>({});
  const [lists, setLists] = useState<Record<string, ChecklistItem[]>>({});
  const dates = dateRange(draft.dueDate, editing ? draft.dueDate : endDate || draft.dueDate);
  const day = dates.includes(selected) ? selected : draft.dueDate;
  const items = lists[day] ?? [];
  const batchSize = dates.length * (split ? subjectIds.length * periods.length : 1);
  function listFor(date: string) {
    const list = lists[date] ?? [];
    const title = pending[date]?.trim();
    return title ? [...list, { id: crypto.randomUUID(), title, done: false }] : list;
  }
  function setStart(date: string) {
    setField("dueDate", date);
    if (date > endDate) setEndDate("");
    setSelected(date);
    setLists(prev => ({ ...prev, [date]: editing ? prev[day] ?? [] : prev[date] ?? prev[day] ?? [] }));
    setPending(prev => ({ ...prev, [date]: editing ? prev[day] ?? "" : prev[date] ?? prev[day] ?? "" }));
  }
  function copyChecklist() {
    const source = listFor(day);
    if (!source.length) return setFormError("请先添加这一天的清单。");
    if (dates.some(date => date !== day && (lists[date]?.length || pending[date]?.trim())) &&
        !confirm("其他日期已有清单，确定用这一天的内容替换吗？")) return;
    setPending({});
    setLists(prev => ({ ...prev, [day]: source, ...Object.fromEntries(dates.filter(date => date !== day)
      .map(date => [date, source.map(item => ({ ...item, id: crypto.randomUUID(), done: false }))])) }));
  }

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
    setSplit(false);
    setEndDate("");
    setSelected("");
    setPending({});
    setLists({ [task?.dueDate ?? defaultDueDate]: task?.checklist ?? [] });
    setSubjectIds([]);
    setPeriods([]);
    setDraft(
      task
        ? {
            title: task.title,
            description: task.description ?? "",
            subjectId: task.subject?.id ?? "",
            planId: task.plan?.id ?? "",
            dueDate: task.dueDate,
            period: task.period ?? "",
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

    const savedLists = Object.fromEntries(dates.map(date => [date, listFor(date)]));
    const currentItems = savedLists[day] ?? [];
    const payload: TaskInput = {
      title: draft.title.trim(),
      description: draft.description.trim(),
      dueDate: draft.dueDate,
      period: draft.period || null,
      plannedMinutes: draft.plannedMinutes.trim() === "" ? 0 : Number(draft.plannedMinutes.trim()),
      priority: draft.priority,
      subjectId: draft.subjectId || null,
      planId: draft.planId || null,
      ...(editing && !currentItems.length ? { status: draft.status } : {}),
    };
    if (!dates.length) return setFormError("结束日期不能早于开始日期，一次最多安排 31 天。");
    if (!batchSize || batchSize > 90) return setFormError("请选择科目和时段，每次最多创建 90 项任务。");
    if (dates.some(date => lists[date]?.some(item => !item.title.trim()))) return setFormError("请补全或删除空白清单项。");
    setSaving(true);
    try {
      if (!editing && (split || dates.length > 1)) {
        const entries = dates.flatMap(dueDate => {
          const current = { ...payload, dueDate, checklist: savedLists[dueDate] ?? [] };
          return split ? subjectIds.flatMap(subjectId => periods.map(period => ({ ...current, subjectId, period }))) : [current];
        });
        const saved = await createTaskBatch(entries);
        onSaved(saved[0]!, "created", saved.length, dates.at(-1));
        return;
      }
      const saved = task
        ? await updateTask(task.id, { ...payload, checklist: currentItems, expectedUpdatedAt: task.updatedAt })
        : await createTask({ ...payload, checklist: currentItems });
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
      description={editing ? "修改这一天的安排和清单。" : "选择日期，列出每天要做的事。多天安排会生成各自独立的任务。"}
      size="lg"
      footer={
        <>
          <Button variant="secondary" size="md" onClick={handleClose} disabled={saving}>
            取消
          </Button>
          <Button type="submit" form={formId} size="md" disabled={saving}>
            {saving ? "正在保存…" : editing ? "保存修改" : split || dates.length > 1 ? "创建 " + batchSize + " 项任务" : "创建任务"}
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

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={editing ? "任务日期" : "开始日期"} htmlFor={`${uid}-due`} error={errors.dueDate}>
            <Input id={`${uid}-due`} type="date" value={draft.dueDate} onChange={e => setStart(e.target.value)} />
          </Field>
          {!editing && <Field label="结束日期" htmlFor={`${uid}-end`} optional hint="留空只安排一天，最多 31 天。">
            <Input id={`${uid}-end`} type="date" min={draft.dueDate} value={endDate} onChange={e => {
              setEndDate(e.target.value);
              setFormError("");
            }} />
          </Field>}
        </div>
        <TaskChecklist dates={dates} selected={day} select={setSelected} items={items}
          pending={pending[day] ?? ""} setPending={value => setPending(prev => ({ ...prev, [day]: value }))}
          change={next => setLists(prev => ({ ...prev, [day]: next }))} copy={copyChecklist} />
        <Field
          label="任务说明"
          htmlFor={`${uid}-description`}
          optional
          error={errors.description}
          hint="补充资料、链接或注意事项，最多 1000 个字符。"
        >
          <TextArea
            id={`${uid}-description`}
            value={draft.description}
            onChange={(event) => setField("description", event.target.value)}
            placeholder="例如：参考教材第 42 页"
            maxLength={1000}
            rows={2}
            invalid={Boolean(errors.description)}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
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

        {!editing && <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={split} onChange={e => setSplit(e.target.checked)} />
          按科目和时段拆分任务
        </label>}
        {split ? <div className="space-y-3 rounded-xl border border-line p-4">
          <fieldset className="flex flex-wrap gap-3">
            <legend className="mb-2 font-semibold">科目</legend>
            {subjectChoices.map(subject => <label key={subject.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={subjectIds.includes(subject.id)} onChange={e =>
                setSubjectIds(prev => e.target.checked ? [...prev, subject.id] : prev.filter(id => id !== subject.id))} />
              {subject.name}
            </label>)}
          </fieldset>
          <fieldset className="flex flex-wrap gap-4">
            <legend className="mb-2 font-semibold">时段</legend>
            {(Object.keys(PERIODS) as Period[]).map(period => <label key={period} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={periods.includes(period)} onChange={e =>
                setPeriods(prev => e.target.checked ? [...prev, period] : prev.filter(value => value !== period))} />
              {PERIODS[period]}
            </label>)}
          </fieldset>
          <p className="text-sm text-muted">将创建 {batchSize} 项，每个科目和时段组合单独勾选，时长按每项计算。</p>
        </div> : <div className="grid gap-4 sm:grid-cols-2">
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
          <Field label="时段" htmlFor={`${uid}-period`} optional>
            <Select id={`${uid}-period`} value={draft.period} onChange={event => setField("period", event.target.value as Period | "")}>
              <option value="">未安排</option>
              {Object.entries(PERIODS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          </Field>
        </div>}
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

        {editing && !items.length && !pending[day]?.trim() ? (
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
