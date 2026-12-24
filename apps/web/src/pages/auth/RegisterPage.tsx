import { ArrowUpRight, AtSign, CircleAlert, LockKeyhole, UserRound } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Button } from "../../components/ui/Button";
import { Field, Input, PasswordInput } from "../../components/ui/Form";

type RegisterField = "username" | "email" | "password" | "confirm";
type RegisterErrors = Partial<Record<RegisterField, string>>;

function getPasswordScore(password: string) {
  let score = 0;
  if (password.length >= 10) score += 1;
  if (/[A-Za-z]/.test(password) && /\d/.test(password)) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 16) score += 1;
  return Math.min(score, 4);
}

const strengthLabels = ["尚未输入", "较弱", "一般", "良好", "强"] as const;
const strengthColors = ["bg-line", "bg-clay", "bg-[#b68a3e]", "bg-success", "bg-primary"] as const;

export function RegisterPage() {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [notice, setNotice] = useState("");
  const score = useMemo(() => getPasswordScore(password), [password]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: RegisterErrors = {};
    if (!/^[A-Za-z0-9_\u4e00-\u9fff]{3,20}$/.test(username.trim())) {
      next.username = "用户名需为 3–20 位，可使用中文、字母、数字和下划线。";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = "请输入有效的邮箱地址。";
    if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      next.password = "密码至少 10 位，并同时包含字母和数字。";
    }
    if (!confirm) next.confirm = "请再次输入密码。";
    else if (confirm !== password) next.confirm = "两次输入的密码不一致。";
    setErrors(next);
    setNotice("");
    if (Object.keys(next).length > 0) return;
    setNotice("账户服务将在第三阶段接入。本次没有创建账户，输入内容也不会离开这个页面。");
  }

  return (
    <section aria-labelledby="register-heading" className="page-enter">
      <p className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-accent">CREATE YOUR SPACE / 创建空间</p>
      <h2 id="register-heading" className="mt-4 font-serif text-[clamp(2.25rem,4vw,3rem)] font-semibold leading-[1.22] tracking-[-0.04em] text-ink">
        从第一页开始<span className="text-accent">。</span>
      </h2>
      <p className="mt-4 max-w-md text-[0.84rem] leading-7 text-muted">
        注册后会得到个人学习空间与四门初始科目模板；头像可以稍后在个人资料里设置。
      </p>

      <form className="mt-8 flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="用户名" htmlFor="register-username" error={errors.username}>
            <Input
              id="register-username"
              name="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="3–20 位"
              autoComplete="username"
              leadingIcon={<UserRound aria-hidden="true" />}
              invalid={Boolean(errors.username)}
              aria-describedby={errors.username ? "register-username-error" : undefined}
            />
          </Field>
          <Field label="邮箱" htmlFor="register-email" error={errors.email}>
            <Input
              id="register-email"
              name="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              leadingIcon={<AtSign aria-hidden="true" />}
              invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? "register-email-error" : undefined}
            />
          </Field>
        </div>
        <Field label="密码" htmlFor="register-password" error={errors.password}>
          <PasswordInput
            id="register-password"
            name="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="至少 10 位，包含字母与数字"
            autoComplete="new-password"
            leadingIcon={<LockKeyhole aria-hidden="true" />}
            invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? "register-password-error" : undefined}
          />
        </Field>

        <div className="-mt-1 flex items-center gap-3" aria-live="polite">
          <div className="grid flex-1 grid-cols-4 gap-1.5">
            {[0, 1, 2, 3].map((bar) => (
              <span
                key={bar}
                className={`h-1 rounded-full transition-colors ${bar < Math.max(score, password ? 1 : 0) ? strengthColors[Math.max(score, password ? 1 : 0)] : "bg-line"}`}
              />
            ))}
          </div>
          <span className="w-12 text-right text-[0.68rem] text-muted">{strengthLabels[score]}</span>
        </div>

        <Field label="确认密码" htmlFor="register-confirm" error={errors.confirm}>
          <PasswordInput
            id="register-confirm"
            name="confirm-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            placeholder="再次输入密码"
            autoComplete="new-password"
            leadingIcon={<LockKeyhole aria-hidden="true" />}
            invalid={Boolean(errors.confirm)}
            aria-describedby={errors.confirm ? "register-confirm-error" : undefined}
          />
        </Field>

        {notice ? (
          <div
            id="register-preview-notice"
            role="status"
            data-testid="auth-notice"
            className="flex items-start gap-3 rounded-[12px] border border-clay/25 bg-clay-wash px-4 py-3.5 text-[0.78rem] leading-6 text-clay"
          >
            <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        ) : null}

        <Button type="submit" size="lg" full className="mt-1">
          创建我的学习空间
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </Button>
      </form>

      <p className="mt-5 text-[0.72rem] leading-6 text-muted">
        当前是阶段 02 的界面预览。用户名唯一性、邮箱验证与密码安全校验会在第三阶段由服务端真实执行。
      </p>
    </section>
  );
}
