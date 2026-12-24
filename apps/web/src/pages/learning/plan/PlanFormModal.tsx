import { useEffect, useId, useState, type FormEvent } from "react";
import { Button } from "../../../components/ui/Button";
import { Field, Input, TextArea } from "../../../components/ui/Form";
import { Modal } from "../../../components/ui/Modal";
import { ApiError } from "../../../lib/api";
import {
  createPlan,
  planErrorMessage,
  updatePlan,
  type PlanInput,
  type StudyPlan,
} from "../../../lib/planning-api";
import { PlanAlert, addDays, isValidDateString, localDateString } from "./plan-shared";

type Draft = {
  title: string;
  description: string;
  startDate: string;
  endDate: string;
};

type DraftErrors = Partial<Record<keyof Draft, string>>;

const DRAFT_KEYS: (keyof Draft)[] = ["title", "description", "startDate", "endDate"];

function emptyDraft(): Draft {
  const today = new Date();
  return {
    title: "",
    description: "",
    startDate: localDateString(today),
    endDate: localDateString(addDays(today, 30)),
  };
}

function validateDraft(draft: Draft): DraftErrors {
  const errors: DraftErrors = {};
  const title = draft.title.trim();
  if (!title) errors.title = "请输入计划名称。";
  else if (title.length > 100) errors.title = "计划名称最多 100 个字符。";
  if (draft.description.trim().length > 500) errors.description = "计划说明最多 500 个字符。";
  if (!draft.startDate) errors.startDate = "请选择开始日期。";
  else if (!isValidDateString(draft.startDate)) errors.startDate = "请选择有效的开始日期。";
  if (!draft.endDate) errors.endDate = "请选择结束日期。";
  else if (!isValidDateString(draft.endDate)) errors.endDate = "请选择有效的结束日期。";
  if (
    !errors.startDate &&
    !errors.endDate &&
    isValidDateString(draft.startDate) &&
    isValidDateString(draft.endDate) &&
    draft.endDate < draft.startDate
  ) {
    errors.endDate = "结束日期不能早于开始日期。";
  }
  return errors;
}

export type PlanSavedMode = "created" | "updated";

export function PlanFormModal({
  open,
  plan,
  onClose,
  onSaved,
}: {
  open: boolean;
  plan: StudyPlan | null;
  onClose: () => void;
  onSaved: (plan: StudyPlan, mode: PlanSavedMode) => void;
}) {
  const uid = useId();
  const formId = `${uid}-form`;
  const [draft, setDraft] = useState<Draft>(() => emptyDraft());
  const [errors, setErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const editing = plan !== null;

  useEffect(() => {
    if (!open) return;
    setDraft(
      plan
        ? {
            title: plan.title,
            description: plan.description ?? "",
            startDate: plan.startDate,
            endDate: plan.endDate,
          }
        : emptyDraft(),
    );
    setErrors({});
    setFormError("");
    setSaving(false);
  }, [open, plan]);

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

    const payload: PlanInput = {
      title: draft.title.trim(),
      description: draft.description.trim(),
      startDate: draft.startDate,
      endDate: draft.endDate,
    };
    setSaving(true);
    try {
      const saved = plan ? await updatePlan(plan.id, payload) : await createPlan(payload);
      onSaved(saved, plan ? "updated" : "created");
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        const mapped: DraftErrors = {};
        for (const key of DRAFT_KEYS) {
          const message = error.fieldErrors[key];
          if (message) mapped[key] = message;
        }
        if (Object.keys(mapped).length > 0) setErrors(mapped);
        setFormError(error.fieldErrors._form ?? planErrorMessage(error));
      } else {
        setFormError(planErrorMessage(error, "暂时无法保存学习计划，请稍后再试。"));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={editing ? "编辑学习计划" : "新建学习计划"}
      description="给这段时间定一个清楚的主题，再把想完成的事拆成任务。"
      size="md"
      footer={
        <>
          <Button variant="secondary" size="md" onClick={handleClose} disabled={saving}>
            取消
          </Button>
          <Button type="submit" form={formId} size="md" disabled={saving}>
            {saving ? "正在保存…" : editing ? "保存修改" : "创建计划"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-5 px-5 py-6 sm:px-6">
        {formError ? <PlanAlert>{formError}</PlanAlert> : null}

        <Field label="计划名称" htmlFor={`${uid}-title`} error={errors.title}>
          <Input
            id={`${uid}-title`}
            value={draft.title}
            onChange={(event) => setField("title", event.target.value)}
            placeholder="例如：十二月期末冲刺"
            maxLength={100}
            invalid={Boolean(errors.title)}
            autoComplete="off"
            autoFocus
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="开始日期" htmlFor={`${uid}-start`} error={errors.startDate}>
            <Input
              id={`${uid}-start`}
              type="date"
              value={draft.startDate}
              max={draft.endDate || undefined}
              onChange={(event) => setField("startDate", event.target.value)}
              invalid={Boolean(errors.startDate)}
            />
          </Field>
          <Field label="结束日期" htmlFor={`${uid}-end`} error={errors.endDate}>
            <Input
              id={`${uid}-end`}
              type="date"
              value={draft.endDate}
              min={draft.startDate || undefined}
              onChange={(event) => setField("endDate", event.target.value)}
              invalid={Boolean(errors.endDate)}
            />
          </Field>
        </div>

        <Field
          label="计划说明"
          htmlFor={`${uid}-description`}
          optional
          error={errors.description}
          hint="写下这段时间的重点与节奏，最多 500 个字符。"
        >
          <TextArea
            id={`${uid}-description`}
            value={draft.description}
            onChange={(event) => setField("description", event.target.value)}
            placeholder="例如：每天完成一小节，周末回顾错题。"
            maxLength={500}
            rows={4}
            invalid={Boolean(errors.description)}
          />
        </Field>
      </form>
    </Modal>
  );
}
