import { ArrowLeft, AtSign, CircleAlert, CircleCheck, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAccount } from "../../app/AccountProvider";
import { EmptyStateArt } from "../../components/Illustrations";
import { Button } from "../../components/ui/Button";
import { Field, Input } from "../../components/ui/Form";

export function ForgotPasswordPage() {
  const { capabilities, forgotPassword, clearError } = useAccount();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const available = capabilities?.passwordResetAvailable === true;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("请输入有效的邮箱地址。");
      return;
    }
    setPending(true);
    try {
      await forgotPassword(email.trim());
      setSent(true);
    } catch (reason) {
      setNotice(clearError(reason));
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="forgot-heading" className="page-enter">
      <p className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-accent">PASSWORD RESET / 找回密码</p>
      <h2 id="forgot-heading" className="mt-4 font-serif text-[clamp(2.25rem,4vw,3rem)] font-semibold leading-[1.22] tracking-[-0.04em] text-ink">
        {available ? "找回你的入口。" : "邮件重置暂未启用。"}
      </h2>

      {available ? (
        sent ? (
          <div className="mt-8 rounded-[20px] border border-success/25 bg-success-wash p-5 sm:p-6" role="status" data-testid="forgot-sent">
            <CircleCheck className="size-6 text-success" aria-hidden="true" />
            <h3 className="mt-4 font-serif text-[1.35rem] font-semibold tracking-[-0.025em] text-ink">请检查你的邮箱。</h3>
            <p className="mt-2 text-[0.8rem] leading-7 text-ink-soft">
              如果这个邮箱已注册，我们已发送一封包含重置链接的邮件。链接在 30 分钟内有效，且只能使用一次。
            </p>
            <Link to="/login" className="mt-5 inline-flex items-center gap-2 text-[0.8rem] font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-accent">
              <ArrowLeft className="size-4" aria-hidden="true" />
              返回登录
            </Link>
          </div>
        ) : (
          <>
            <p className="mt-4 max-w-md text-[0.84rem] leading-7 text-muted">
              输入注册时使用的邮箱。我们会发送一条 30 分钟内有效、只能使用一次的重置链接；为了账户安全，无论邮箱是否存在都会显示同一段提示。
            </p>
            <form className="mt-8 flex flex-col gap-5" onSubmit={handleSubmit} noValidate>
              <Field label="邮箱" htmlFor="forgot-email" error={error}>
                <Input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (error) setError("");
                  }}
                  placeholder="you@example.com"
                  leadingIcon={<AtSign aria-hidden="true" />}
                  invalid={Boolean(error)}
                />
              </Field>
              {notice ? (
                <div role="alert" className="flex items-start gap-3 rounded-[12px] border border-clay/25 bg-clay-wash px-4 py-3.5 text-[0.78rem] leading-6 text-clay">
                  <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
                  <span>{notice}</span>
                </div>
              ) : null}
              <Button type="submit" size="lg" full disabled={pending}>
                {pending ? "正在请求发送…" : "发送重置链接"}
                {!pending ? <Mail className="size-4" aria-hidden="true" /> : null}
              </Button>
            </form>
          </>
        )
      ) : (
        <>
          <p className="mt-4 max-w-md text-[0.84rem] leading-7 text-muted">
            {capabilities === null
              ? "正在确认邮件服务状态…"
              : "服务器尚未配置 SMTP 邮件服务，因此现在不能通过邮箱重置密码。这里不会提供一个看似可用却发送不了邮件的按钮。"}
          </p>
          <div className="paper-panel mt-8 rounded-[24px] px-5 pb-5 pt-4 sm:px-6">
            <EmptyStateArt className="mx-auto h-36 w-full max-w-[17rem]" />
            <div className="flex items-start gap-3 border-t border-line pt-5">
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-success-wash text-success">
                <Mail className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-[0.88rem] font-semibold text-ink">现在还能做什么？</h3>
                <p className="mt-1 text-[0.76rem] leading-6 text-muted">
                  返回登录页输入正确的密码；如果还记得密码但想更换，可以在登录后的“系统设置 → 账户与安全”里修改。若确实忘记了密码，需要等待服务器配置 SMTP 后再使用邮件重置。
                </p>
              </div>
            </div>
          </div>
        </>
      )}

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
