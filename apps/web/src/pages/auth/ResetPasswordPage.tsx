import { ArrowLeft, CircleAlert, CircleCheck, LockKeyhole } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAccount } from "../../app/AccountProvider";
import { Button, buttonStyles } from "../../components/ui/Button";
import { Field, PasswordInput } from "../../components/ui/Form";
import { ApiError } from "../../lib/api";

type ResetErrors = Partial<Record<"newPassword" | "confirmNewPassword", string>>;

function readTokenFromHash(): string {
  if (typeof window === "undefined") return "";
  const hash = window.location.hash.replace(/^#/, "");
  return new URLSearchParams(hash).get("token") ?? "";
}

export function ResetPasswordPage() {
  const { resetPassword, clearError } = useAccount();
  const [token] = useState(readTokenFromHash);
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<ResetErrors>({});
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: ResetErrors = {};
    if (newPassword.length < 10 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      next.newPassword = "密码至少 10 位，并同时包含字母和数字。";
    }
    if (!confirm) next.confirmNewPassword = "请再次输入新密码。";
    else if (confirm !== newPassword) next.confirmNewPassword = "两次输入的新密码不一致。";
    setErrors(next);
    setNotice("");
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      await resetPassword({ token, newPassword, confirmNewPassword: confirm });
      window.history.replaceState(null, "", window.location.pathname);
      setSuccess(true);
      setNewPassword("");
      setConfirm("");
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        setErrors({
          newPassword: error.fieldErrors.newPassword,
          confirmNewPassword: error.fieldErrors.confirmNewPassword ?? error.fieldErrors.confirmNewPassword,
        });
      }
      setNotice(clearError(error));
    } finally {
      setSubmitting(false);
    }
  }

  if (!token) {
    return (
      <section aria-labelledby="reset-missing-heading" className="page-enter">
        <p className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-accent">PASSWORD RESET / 找回密码</p>
        <h2 id="reset-missing-heading" className="mt-4 font-serif text-[clamp(2.25rem,4vw,3rem)] font-semibold leading-[1.22] tracking-[-0.04em] text-ink">
          重置链接不完整<span className="text-accent">。</span>
        </h2>
        <div className="mt-6 flex items-start gap-3 rounded-[14px] border border-clay/25 bg-clay-wash px-4 py-4 text-[0.8rem] leading-7 text-clay">
          <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
          <p>这个地址里没有可用的重置令牌。请返回找回密码页，使用邮件中的完整链接重新进入。</p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/forgot-password" className={buttonStyles({ variant: "primary" })}>
            重新申请
          </Link>
          <Link to="/login" className={buttonStyles({ variant: "ghost" })}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            返回登录
          </Link>
        </div>
      </section>
    );
  }

  if (success) {
    return (
      <section aria-labelledby="reset-success-heading" className="page-enter" role="status">
        <p className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-accent">PASSWORD RESET / 找回密码</p>
        <span className="mt-6 grid size-12 place-items-center rounded-full bg-success-wash text-success">
          <CircleCheck className="size-6" aria-hidden="true" />
        </span>
        <h2 id="reset-success-heading" className="mt-4 font-serif text-[clamp(2.25rem,4vw,3rem)] font-semibold leading-[1.22] tracking-[-0.04em] text-ink">
          密码已重置<span className="text-accent">。</span>
        </h2>
        <p className="mt-4 max-w-md text-[0.84rem] leading-7 text-muted">
          请使用新密码重新登录。为了安全，之前的登录会话已经全部退出。
        </p>
        <Link to="/login" className={buttonStyles({ variant: "primary", size: "lg", full: true, className: "mt-8" })}>
          用新密码登录
        </Link>
      </section>
    );
  }

  return (
    <section aria-labelledby="reset-heading" className="page-enter">
      <p className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-accent">PASSWORD RESET / 设置新密码</p>
      <h2 id="reset-heading" className="mt-4 font-serif text-[clamp(2.25rem,4vw,3rem)] font-semibold leading-[1.22] tracking-[-0.04em] text-ink">
        重新设好，继续向前<span className="text-accent">。</span>
      </h2>
      <p className="mt-4 max-w-md text-[0.84rem] leading-7 text-muted">
        设置一个新的密码。完成后，这个账户在所有设备上的旧会话都会被退出。
      </p>
      <form className="mt-8 flex flex-col gap-5" onSubmit={handleSubmit} noValidate>
        <Field label="新密码" htmlFor="reset-password" error={errors.newPassword} hint="至少 10 位，同时包含字母和数字。">
          <PasswordInput
            id="reset-password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => {
              setNewPassword(event.target.value);
              if (errors.newPassword) setErrors((current) => ({ ...current, newPassword: undefined }));
            }}
            placeholder="输入新密码"
            leadingIcon={<LockKeyhole aria-hidden="true" />}
            invalid={Boolean(errors.newPassword)}
          />
        </Field>
        <Field label="确认新密码" htmlFor="reset-confirm" error={errors.confirmNewPassword}>
          <PasswordInput
            id="reset-confirm"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => {
              setConfirm(event.target.value);
              if (errors.confirmNewPassword) setErrors((current) => ({ ...current, confirmNewPassword: undefined }));
            }}
            placeholder="再次输入新密码"
            leadingIcon={<LockKeyhole aria-hidden="true" />}
            invalid={Boolean(errors.confirmNewPassword)}
          />
        </Field>
        {notice ? (
          <div role="alert" className="flex items-start gap-3 rounded-[12px] border border-clay/25 bg-clay-wash px-4 py-3.5 text-[0.78rem] leading-6 text-clay">
            <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        ) : null}
        <Button type="submit" size="lg" full disabled={submitting}>
          {submitting ? "正在更新密码…" : "确认新密码"}
        </Button>
      </form>
      <Link
        to="/login"
        className="mt-6 inline-flex items-center gap-2 text-[0.82rem] font-semibold text-ink-soft underline decoration-line-strong underline-offset-4 transition hover:decoration-accent"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        返回登录
      </Link>
    </section>
  );
}
