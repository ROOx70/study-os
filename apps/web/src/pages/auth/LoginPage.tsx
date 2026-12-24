import { ArrowUpRight, CircleAlert, LockKeyhole, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button, buttonStyles } from "../../components/ui/Button";
import { Checkbox, Field, Input, PasswordInput } from "../../components/ui/Form";

type LoginErrors = Partial<Record<"identifier" | "password", string>>;

export function LoginPage() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<LoginErrors>({});
  const [notice, setNotice] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: LoginErrors = {};
    if (!identifier.trim()) next.identifier = "请输入用户名或邮箱。";
    if (!password) next.password = "请输入密码。";
    setErrors(next);
    setNotice("");
    if (Object.keys(next).length > 0) return;
    setNotice("账户服务将在第三阶段接入。本次没有登录或创建账户，输入内容也不会离开这个页面。");
  }

  return (
    <section aria-labelledby="login-heading" className="page-enter">
      <p className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-accent">WELCOME BACK / 欢迎回来</p>
      <h2 id="login-heading" className="mt-4 font-serif text-[clamp(2.25rem,4vw,3rem)] font-semibold leading-[1.22] tracking-[-0.04em] text-ink">
        继续今天的学习<span className="text-accent">。</span>
      </h2>
      <p className="mt-4 max-w-sm text-[0.84rem] leading-7 text-muted">登录后回到你的题库、计划与真实学习记录。</p>

      <form className="mt-9 flex flex-col gap-5" onSubmit={handleSubmit} noValidate>
        <Field label="用户名或邮箱" htmlFor="login-identifier" error={errors.identifier}>
          <Input
            id="login-identifier"
            name="identifier"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            placeholder="输入用户名或邮箱"
            autoComplete="username"
            leadingIcon={<UserRound aria-hidden="true" />}
            invalid={Boolean(errors.identifier)}
            aria-describedby={errors.identifier ? "login-identifier-error" : undefined}
          />
        </Field>
        <Field label="密码" htmlFor="login-password" error={errors.password}>
          <PasswordInput
            id="login-password"
            name="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="输入密码"
            autoComplete="current-password"
            leadingIcon={<LockKeyhole aria-hidden="true" />}
            invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? "login-password-error" : undefined}
          />
        </Field>

        <div className="flex items-center justify-between gap-4">
          <Checkbox id="remember-me" checked={remember} onChange={setRemember} label="在这台设备上记住我" />
          <Link
            to="/forgot-password"
            className="shrink-0 text-[0.78rem] font-medium text-ink-soft underline decoration-line-strong underline-offset-4 transition hover:decoration-accent"
          >
            忘记密码？
          </Link>
        </div>

        {notice ? (
          <div
            id="login-preview-notice"
            role="status"
            data-testid="auth-notice"
            className="flex items-start gap-3 rounded-[12px] border border-clay/25 bg-clay-wash px-4 py-3.5 text-[0.78rem] leading-6 text-clay"
          >
            <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        ) : null}

        <Button type="submit" size="lg" full>
          登录学习空间
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </Button>
      </form>

      <div className="mt-5">
        <Link to="/app" className={buttonStyles({ variant: "secondary", size: "md", full: true })}>
          先进入界面预览
          <span className="rounded-full bg-ink/[0.06] px-2 py-0.5 font-mono text-[0.58rem] uppercase tracking-[0.1em] text-muted">
            无需登录
          </span>
        </Link>
      </div>

      <p className="mt-7 border-t border-line pt-5 text-[0.72rem] leading-6 text-muted">
        当前是阶段 02 的界面预览。提交不会登录或创建账户，也不会把输入发送到服务器。
      </p>
    </section>
  );
}
