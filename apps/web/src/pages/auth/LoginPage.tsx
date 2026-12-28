import { ArrowUpRight, CircleAlert, LockKeyhole, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAccount } from "../../app/AccountProvider";
import { useToast } from "../../app/ToastProvider";
import { Button } from "../../components/ui/Button";
import { Checkbox, Field, Input, PasswordInput } from "../../components/ui/Form";

type LoginErrors = Partial<Record<"identifier" | "password", string>>;

export function LoginPage({ embedded = false, admin = false }: { embedded?: boolean; admin?: boolean }) {
  const { login, clearError, enterGuest } = useAccount();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<LoginErrors>({});
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: LoginErrors = {};
    if (!identifier.trim()) next.identifier = "请输入用户名或邮箱。";
    if (!password) next.password = "请输入密码。";
    setErrors(next);
    setNotice("");
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      await login({ identifier: identifier.trim(), password, rememberMe: !admin && remember }, admin);
      if (admin) {
        navigate("/admin", { replace: true });
        return;
      }
      if (embedded) {
        window.location.replace("/app");
        return;
      }
      showToast("已登录，欢迎回来。", "success");
      const from = (location.state as { from?: unknown } | null)?.from;
      const destination = typeof from === "string" && from.startsWith("/app") ? from : "/app";
      navigate(destination, { replace: true });
    } catch (error) {
      setNotice(clearError(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="login-heading" className="page-enter">
      {!embedded && <p className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-accent">{admin ? "ADMIN / 管理后台" : "WELCOME BACK / 欢迎回来"}</p>}
      <h2 id="login-heading" className="mt-4 font-serif text-[clamp(2.25rem,4vw,3rem)] font-semibold leading-[1.22] tracking-[-0.04em] text-ink">
        {admin ? "管理员登录" : embedded ? "登录学习空间" : "继续今天的学习"}<span className="text-accent">。</span>
      </h2>
      {!embedded && <p className="mt-4 max-w-sm text-[0.84rem] leading-7 text-muted">{admin ? "请使用已授权的账号和原密码登录。管理会话有效期为 1 小时。" : "登录后回到你的题库、计划与真实学习记录。"}</p>}

      <form className="mt-6 flex flex-col gap-5" onSubmit={handleSubmit} noValidate>
        <Field label="用户名或邮箱" htmlFor="login-identifier" error={errors.identifier}>
          <Input
            id="login-identifier"
            name="identifier"
            value={identifier}
            onChange={(event) => {
              setIdentifier(event.target.value);
              if (errors.identifier) setErrors((current) => ({ ...current, identifier: undefined }));
            }}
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
            onChange={(event) => {
              setPassword(event.target.value);
              if (errors.password) setErrors((current) => ({ ...current, password: undefined }));
            }}
            placeholder="输入密码"
            autoComplete="current-password"
            leadingIcon={<LockKeyhole aria-hidden="true" />}
            invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? "login-password-error" : undefined}
          />
        </Field>

        {!admin && <div className="flex items-center justify-between gap-4">
          <Checkbox id="remember-me" checked={remember} onChange={setRemember} label="在这台设备上记住我" />
          <Link
            to="/forgot-password"
            className="shrink-0 text-[0.78rem] font-medium text-ink-soft underline decoration-line-strong underline-offset-4 transition hover:decoration-accent"
          >
            忘记密码？
          </Link>
        </div>}

        {notice ? (
          <div
            role="alert"
            data-testid="auth-notice"
            className="flex items-start gap-3 rounded-[12px] border border-clay/25 bg-clay-wash px-4 py-3.5 text-[0.78rem] leading-6 text-clay"
          >
            <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        ) : null}

        <Button type="submit" size="lg" full disabled={submitting}>
          {submitting ? "正在登录…" : admin ? "进入管理后台" : "登录学习空间"}
          {!submitting ? <ArrowUpRight className="size-4" aria-hidden="true" /> : null}
        </Button>
      </form>
      {!embedded && !admin && <Button type="button" variant="secondary" full className="mt-3" onClick={() => {
        enterGuest();
        navigate("/app", { replace: true });
      }}>游客体验</Button>}

      {!embedded && !admin && <p className="mt-7 border-t border-line pt-5 text-[0.72rem] leading-6 text-muted">
        <Link to="/admin/login" className="font-semibold text-ink-soft underline underline-offset-4">管理员登录</Link>
      </p>}
    </section>
  );
}
