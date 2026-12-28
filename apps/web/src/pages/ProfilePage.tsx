import { isGuest, promptGuestLogin } from "../lib/guest";
import { CalendarDays, Camera, Clock3, Link2, ShieldCheck, Target, Trash2, UserRound } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAccount, type AccountProfile } from "../app/AccountProvider";
import { useToast } from "../app/ToastProvider";
import { AvatarCropDialog } from "../components/avatar/AvatarCropDialog";
import { Avatar } from "../components/ui/Avatar";
import { Button, buttonStyles } from "../components/ui/Button";
import { Field, Input, Select, TextArea } from "../components/ui/Form";
import { ApiError } from "../lib/api";
import { TIMEZONE_OPTIONS, daysUntilExam, formatExamDate } from "../lib/date";

type ProfileDraft = {
  nickname: string;
  bio: string;
  goal: string;
  examName: string;
  examDate: string;
  timezone: string;
};
type ProfileErrors = Partial<Record<keyof ProfileDraft, string>>;

function toDraft(profile: AccountProfile | undefined): ProfileDraft {
  return {
    nickname: profile?.nickname ?? "",
    bio: profile?.bio ?? "",
    goal: profile?.goal ?? "",
    examName: profile?.examName ?? "",
    examDate: profile?.examDate ?? "",
    timezone: profile?.timezone ?? "Asia/Shanghai",
  };
}

function validateDraft(draft: ProfileDraft): ProfileErrors {
  const errors: ProfileErrors = {};
  if (draft.nickname.trim().length > 30) errors.nickname = "昵称最多 30 个字符。";
  if (draft.bio.length > 300) errors.bio = "个人简介最多 300 个字符。";
  if (draft.goal.length > 500) errors.goal = "学习目标最多 500 个字符。";
  if (draft.examName.trim().length > 80) errors.examName = "考试名称最多 80 个字符。";
  if (draft.examDate && !/^\d{4}-\d{2}-\d{2}$/.test(draft.examDate)) errors.examDate = "请选择有效的考试日期。";
  if (!TIMEZONE_OPTIONS.some((option) => option.value === draft.timezone)) errors.timezone = "请选择支持的时区。";
  return errors;
}

export function ProfilePage() {
  const { account, updateProfile, uploadAvatar, removeAvatar, clearError } = useAccount();
  const { showToast } = useToast();
  const profile = account?.profile;
  const [draft, setDraft] = useState<ProfileDraft>(() => toDraft(profile));
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [generalError, setGeneralError] = useState("");
  const [saving, setSaving] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);

  const savedDraft = useMemo(() => toDraft(profile), [profile]);
  if (!account || !profile) return null;
  const dirty = JSON.stringify(draft) !== JSON.stringify(savedDraft);
  const displayName = profile.nickname.trim() || account.user.username;
  const daysLeft = profile.examDate ? daysUntilExam(profile.examDate, profile.timezone) : null;

  function setField<K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validateDraft(draft);
    setErrors(nextErrors);
    setGeneralError("");
    if (Object.keys(nextErrors).length > 0) return;
    const cleaned: ProfileDraft = {
      nickname: draft.nickname.trim(),
      bio: draft.bio.trim(),
      goal: draft.goal.trim(),
      examName: draft.examName.trim(),
      examDate: draft.examDate,
      timezone: draft.timezone,
    };
    setSaving(true);
    try {
      await updateProfile(cleaned);
      setDraft(cleaned);
      showToast("个人资料已保存到你的账户。", "success");
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        const serverErrors: ProfileErrors = {};
        for (const field of ["nickname", "bio", "goal", "examName", "examDate", "timezone"] as const) {
          if (error.fieldErrors[field]) serverErrors[field] = error.fieldErrors[field];
        }
        setErrors(serverErrors);
      }
      setGeneralError(clearError(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-stack page-enter">
      <header className="flex flex-col gap-5 border-b border-line pb-6 xl:flex-row xl:items-end xl:justify-between xl:gap-10">
        <div>
          <p className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">PROFILE / 认识你的学习空间</p>
          <h1 className="mt-3 max-w-3xl text-balance font-serif text-[clamp(2.05rem,3.6vw,3.4rem)] font-semibold leading-[1.2] tracking-[-0.04em] text-ink">
            你的学习，从一个清楚的目标开始<span className="text-accent">。</span>
          </h1>
          <p className="mt-3 max-w-2xl text-[0.82rem] leading-7 text-muted">
            写下正在准备的考试和想去的地方。考试日期只用于计算倒计时；资料、头像与偏好会保存到你的个人账户，跨设备可用。
          </p>
        </div>
        <span className="inline-flex w-fit shrink-0 items-center gap-2 rounded-full border border-success/25 bg-success-wash px-3 py-1.5 text-[0.67rem] text-success">
          <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
          已登录 · 账户已同步
        </span>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-12 xl:gap-7">
        <aside className="flex flex-col gap-5 xl:sticky xl:top-[calc(var(--header-height)+3.2rem)] xl:col-span-4">
          <section className="paper-panel relative overflow-hidden rounded-[26px] p-5 sm:p-7" aria-labelledby="identity-heading">
            <span className="absolute right-0 top-0 h-1.5 w-24 rounded-bl-[12px] bg-highlight" aria-hidden="true" />
            <p className="font-mono text-[0.57rem] uppercase tracking-[0.18em] text-muted">YOUR IDENTITY</p>
            <div className="mt-6 flex items-start gap-4 sm:gap-5">
              <Avatar name={displayName} src={profile.avatarUrl} className="size-20 text-[2rem] sm:size-24 sm:text-[2.4rem]" />
              <div className="min-w-0 pt-1">
                <h2 id="identity-heading" className="break-words font-serif text-[1.6rem] font-semibold leading-tight tracking-[-0.03em] text-ink sm:text-[1.85rem]">
                  {displayName}
                </h2>
                <p className="mt-1.5 text-[0.72rem] text-muted">个人学习空间标识</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => isGuest() ? promptGuestLogin("登录或注册后可上传头像。") : setAvatarOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line-strong px-3 py-1.5 text-[0.7rem] font-semibold text-ink-soft transition hover:border-accent hover:text-accent"
                  >
                    <Camera className="size-3.5" aria-hidden="true" />
                    更换头像
                  </button>
                  {profile.avatarUrl ? (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await removeAvatar();
                          showToast("已恢复默认头像。", "success");
                        } catch (error) {
                          showToast(clearError(error), "warning");
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[0.68rem] text-muted transition hover:bg-clay-wash hover:text-clay"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      恢复默认
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
            <p className="mt-5 text-[0.74rem] leading-6 text-muted">
              {profile.bio.trim() || "还没有个人简介。可以在右侧写下正在准备的方向，或只是此刻想对自己说的一句话。"}
            </p>

            <div className="mt-6 border-t border-line pt-5">
              <p className="font-mono text-[0.56rem] uppercase tracking-[0.18em] text-accent">CURRENT TARGET</p>
              <div className="mt-3 flex items-start gap-3">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-success-wash text-success">
                  <Target className="size-3.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="break-words text-[0.86rem] font-semibold text-ink">{profile.examName.trim() || "还没有设定目标考试"}</p>
                  <p className="mt-1 text-[0.72rem] leading-6 text-muted">
                    {profile.examDate ? (
                      daysLeft !== null && daysLeft >= 0 ? (
                        <>
                          {formatExamDate(profile.examDate)} · 还有 <span className="font-semibold text-accent">{daysLeft}</span> 天
                        </>
                      ) : (
                        <>原定 {formatExamDate(profile.examDate)} · 日期已过，可以重新设定</>
                      )
                    ) : (
                      "在右侧资料表里设定考试日期，学习首页会开始显示真实倒计时。"
                    )}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-start gap-2.5 rounded-[12px] bg-paper px-3.5 py-3 text-[0.69rem] leading-6 text-muted">
              <ShieldCheck className="mt-1 size-3.5 shrink-0 text-success" aria-hidden="true" />
              <span>资料、头像与偏好保存在你的 STUDY OS 账户中，只有登录后的你能查看和修改。头像文件通过鉴权接口读取。</span>
            </div>
          </section>

          <div className="flex items-center justify-between gap-4 px-1 text-[0.72rem] text-muted">
            <span className="inline-flex items-center gap-2">
              <Clock3 className="size-3.5" aria-hidden="true" />
              当前时区：{TIMEZONE_OPTIONS.find((item) => item.value === profile.timezone)?.label.split(" · ")[0] ?? profile.timezone}
            </span>
            <Link to="/app/settings/account" className="font-semibold text-ink-soft underline decoration-line-strong underline-offset-4 hover:decoration-accent">
              账户与安全
            </Link>
          </div>
        </aside>

        <form onSubmit={handleSubmit} noValidate className="paper-panel rounded-[26px] xl:col-span-8">
          <div className="flex flex-col justify-between gap-2 border-b border-line px-5 py-5 sm:flex-row sm:items-center sm:px-7">
            <div>
              <h2 className="font-serif text-[1.35rem] font-semibold tracking-[-0.025em] text-ink">个人资料与学习目标</h2>
              <p className="mt-1 text-[0.72rem] text-muted">修改后点击保存，资料会保存到你的账户并同步到学习首页。</p>
            </div>
            <span
              className={`inline-flex w-fit items-center gap-2 rounded-full px-2.5 py-1 text-[0.64rem] ${dirty ? "bg-clay-wash text-clay" : "bg-success-wash text-success"}`}
              aria-live="polite"
            >
              <span className={`size-1.5 rounded-full ${dirty ? "bg-highlight" : "bg-success"}`} aria-hidden="true" />
              {dirty ? "有未保存修改" : "已保存至账户"}
            </span>
          </div>

          <div className="flex flex-col gap-8 px-5 py-6 sm:px-7 sm:py-7">
            <fieldset className="border-0 p-0">
              <legend className="mb-5 flex items-center gap-3 font-mono text-[0.58rem] uppercase tracking-[0.17em] text-accent">
                <span className="text-muted">01</span>
                基础资料
              </legend>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="昵称" htmlFor="profile-nickname" optional error={errors.nickname} hint="不计入登录用户名；留空时显示为你的用户名。">
                  <Input
                    id="profile-nickname"
                    value={draft.nickname}
                    onChange={(event) => setField("nickname", event.target.value)}
                    placeholder="希望我们怎么称呼你？"
                    autoComplete="nickname"
                    leadingIcon={<UserRound aria-hidden="true" />}
                    invalid={Boolean(errors.nickname)}
                    maxLength={31}
                  />
                </Field>
                <Field label="时区" htmlFor="profile-timezone" error={errors.timezone} hint="用于倒计时、连续学习天数和日计划边界。">
                  <Select
                    id="profile-timezone"
                    value={draft.timezone}
                    onChange={(event) => setField("timezone", event.target.value)}
                    invalid={Boolean(errors.timezone)}
                  >
                    {TIMEZONE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Field label="个人简介" htmlFor="profile-bio" optional error={errors.bio} hint={`${draft.bio.length} / 300`} className="mt-5">
                <TextArea
                  id="profile-bio"
                  value={draft.bio}
                  onChange={(event) => setField("bio", event.target.value)}
                  placeholder="正在准备什么，或者此刻为什么而努力？"
                  rows={3}
                  maxLength={300}
                  invalid={Boolean(errors.bio)}
                />
              </Field>
            </fieldset>

            <fieldset className="border-0 border-t border-line p-0 pt-7">
              <legend className="mb-5 flex items-center gap-3 px-0 font-mono text-[0.58rem] uppercase tracking-[0.17em] text-accent">
                <span className="text-muted">02</span>
                学习目标
              </legend>
              <Field label="学习目标" htmlFor="profile-goal" optional error={errors.goal} hint="写下方向，不必写成一句口号。">
                <TextArea
                  id="profile-goal"
                  value={draft.goal}
                  onChange={(event) => setField("goal", event.target.value)}
                  placeholder="例如：每天完成一节数学练习，周末复盘错题。"
                  rows={3}
                  maxLength={500}
                  invalid={Boolean(errors.goal)}
                />
              </Field>
              <div className="mt-5 grid gap-5 sm:grid-cols-2">
                <Field label="考试名称" htmlFor="profile-exam-name" optional error={errors.examName}>
                  <Input
                    id="profile-exam-name"
                    value={draft.examName}
                    onChange={(event) => setField("examName", event.target.value)}
                    placeholder="例如：2027 年职教高考"
                    leadingIcon={<Target aria-hidden="true" />}
                    invalid={Boolean(errors.examName)}
                    maxLength={80}
                  />
                </Field>
                <Field label="考试日期" htmlFor="profile-exam-date" optional error={errors.examDate} hint="按上面的时区按天计算，日期可随时调整。">
                  <Input
                    id="profile-exam-date"
                    type="date"
                    value={draft.examDate}
                    onChange={(event) => setField("examDate", event.target.value)}
                    leadingIcon={<CalendarDays aria-hidden="true" />}
                    invalid={Boolean(errors.examDate)}
                  />
                </Field>
              </div>
            </fieldset>

            {generalError ? (
              <p role="alert" className="rounded-[12px] border border-clay/25 bg-clay-wash px-4 py-3 text-[0.78rem] leading-6 text-clay">
                {generalError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
              <Button type="submit" disabled={!dirty || saving}>
                {saving ? "正在保存…" : "保存资料"}
              </Button>
              {dirty ? (
                <Button
                  variant="ghost"
                  disabled={saving}
                  onClick={() => {
                    setDraft(savedDraft);
                    setErrors({});
                  }}
                >
                  撤销未保存修改
                </Button>
              ) : (
                <span className="text-[0.72rem] text-muted">资料没有变化</span>
              )}
              <Link to="/app/settings/appearance" className={buttonStyles({ variant: "ghost", size: "md", className: "ml-auto" })}>
                <Link2 className="size-3.5" aria-hidden="true" />
                外观与阅读偏好
              </Link>
            </div>
          </div>
        </form>
      </div>

      <AvatarCropDialog
        open={avatarOpen}
        onClose={() => setAvatarOpen(false)}
        onSave={async (dataUrl) => {
          const blob = await (await fetch(dataUrl)).blob();
          await uploadAvatar(blob, "avatar.webp");
          showToast("头像已上传并保存到你的账户。", "success");
        }}
      />
    </div>
  );
}
