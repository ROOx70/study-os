import { BookOpen, Clock3 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { SUBJECT_OPTIONS, useAccount, type SubjectValue } from "../../app/AccountProvider";
import { useToast } from "../../app/ToastProvider";
import { Button } from "../../components/ui/Button";
import { Field, Input, Select } from "../../components/ui/Form";
import { cn } from "../../lib/cn";

const goalPresets = [30, 60, 90, 120];

export function LearningPreferencesPage() {
  const { preferences, updateLearning, clearError } = useAccount();
  const { showToast } = useToast();
  const initial = useMemo(
    () => ({ defaultSubject: preferences.learning.defaultSubject, dailyGoalMinutes: preferences.learning.dailyGoalMinutes }),
    [preferences.learning.defaultSubject, preferences.learning.dailyGoalMinutes],
  );
  const [defaultSubject, setDefaultSubject] = useState<SubjectValue>(initial.defaultSubject);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(String(initial.dailyGoalMinutes || ""));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const parsedGoal = dailyGoalMinutes.trim() === "" ? 0 : Number(dailyGoalMinutes);
  const dirty = defaultSubject !== initial.defaultSubject || (Number.isFinite(parsedGoal) ? parsedGoal : -1) !== initial.dailyGoalMinutes;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!Number.isFinite(parsedGoal) || !Number.isInteger(parsedGoal) || parsedGoal < 0 || parsedGoal > 720) {
      setError("每日学习目标请填写 0–720 之间的整数分钟；0 表示暂不设定。");
      return;
    }
    setError("");
    setNotice("");
    setSaving(true);
    try {
      await updateLearning({ defaultSubject, dailyGoalMinutes: parsedGoal });
      showToast("学习偏好已保存到你的账户。", "success");
    } catch (reason) {
      setNotice(clearError(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-7" data-testid="learning-settings-page">
      <section aria-labelledby="learning-default-heading">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-[0.56rem] tracking-[0.16em] text-accent">01</span>
          <h2 id="learning-default-heading" className="font-serif text-[1.45rem] font-semibold tracking-[-0.025em] text-ink">默认起点</h2>
        </div>
        <p className="mt-2 max-w-2xl text-[0.78rem] leading-6 text-muted">设定之后，练习和组卷入口可以优先带入这门科目。此偏好不会替代你的手动选择。</p>
        <Field label="默认科目" htmlFor="learning-default-subject" hint="不预设也没有关系，每次开始前仍可自由选择。" className="mt-4 max-w-md">
          <Select
            id="learning-default-subject"
            value={defaultSubject}
            onChange={(event) => setDefaultSubject(event.target.value as SubjectValue)}
          >
            <option value="">不预设默认科目</option>
            {SUBJECT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      </section>

      <div className="h-px bg-line" />

      <section aria-labelledby="learning-goal-heading">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-[0.56rem] tracking-[0.16em] text-accent">02</span>
          <h2 id="learning-goal-heading" className="font-serif text-[1.45rem] font-semibold tracking-[-0.025em] text-ink">每日学习目标</h2>
        </div>
        <p className="mt-2 max-w-2xl text-[0.78rem] leading-6 text-muted">
          这是一个目标，不是虚构的完成数据。学习计划接入后，它会显示在首页并用于对比真实学习时长。
        </p>
        <div className="mt-4 grid gap-5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:items-start">
          <Field label="每天预计投入" htmlFor="learning-daily-goal" error={error} hint="0–720 分钟；留空或 0 表示暂不设定。">
            <Input
              id="learning-daily-goal"
              type="number"
              inputMode="numeric"
              min={0}
              max={720}
              step={10}
              value={dailyGoalMinutes}
              onChange={(event) => {
                setDailyGoalMinutes(event.target.value);
                setError("");
              }}
              placeholder="例如 60"
              leadingIcon={<Clock3 aria-hidden="true" />}
              invalid={Boolean(error)}
              trailing={<span className="pr-3 text-[0.7rem] text-muted">分钟</span>}
            />
          </Field>
          <div>
            <p className="mb-2 text-[0.72rem] text-muted">或者选一个起点，之后随时能改：</p>
            <div className="flex flex-wrap gap-2">
              {goalPresets.map((minutes) => {
                const active = parsedGoal === minutes;
                return (
                  <button
                    key={minutes}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setDailyGoalMinutes(String(minutes));
                      setError("");
                    }}
                    className={cn(
                      "rounded-full border px-3.5 py-2 text-[0.74rem] font-medium transition",
                      active ? "border-accent bg-clay-wash text-accent" : "border-line text-ink-soft hover:border-line-strong",
                    )}
                  >
                    {minutes} 分钟
                  </button>
                );
              })}
              {parsedGoal > 0 ? (
                <button
                  type="button"
                  onClick={() => setDailyGoalMinutes("")}
                  className="rounded-full px-3 py-2 text-[0.72rem] text-muted underline decoration-line-strong underline-offset-4 hover:text-ink"
                >
                  暂不设定
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {notice ? (
        <p role="alert" className="rounded-[12px] border border-clay/25 bg-clay-wash px-4 py-3 text-[0.78rem] leading-6 text-clay">
          {notice}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <Button type="submit" disabled={!dirty || saving}>{saving ? "正在保存…" : "保存学习偏好"}</Button>
        <span className="inline-flex items-center gap-2 text-[0.7rem] text-muted">
          <BookOpen className="size-3.5" aria-hidden="true" />
          保存到你的账户，登录其他设备后也会跟随你
        </span>
      </div>
    </form>
  );
}
