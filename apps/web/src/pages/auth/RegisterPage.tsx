import { ArrowUpRight, AtSign, CircleAlert, CircleCheck, LockKeyhole, UserRound } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useAccount } from "../../app/AccountProvider";
import { useToast } from "../../app/ToastProvider";
import { Button } from "../../components/ui/Button";
import { Field, Input, PasswordInput } from "../../components/ui/Form";
import { ApiError } from "../../lib/api";

type RegisterField = "username" | "email" | "password" | "confirm";
type RegisterErrors = Partial<Record<RegisterField, string>>;
type Notice = { tone: "success" | "warning" | "info"; text: string };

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

export function RegisterPage({ embedded = false }: { embedded?: boolean }) {
  const { register, capabilities, clearError } = useAccount();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const score = useMemo(() => getPasswordScore(password), [password]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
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
    setNotice(null);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      const result = await register({
        username: username.trim(),
        email: email.trim(),
        password,
        confirmPassword: confirm,
      });

      if (result.account) {
        if (capabilities?.emailDeliveryAvailable && !result.verificationEmailSent) {
          showToast("账户已创建，但验证邮件暂时没有发出，可在账户设置中重发。", "warning");
        } else {
          showToast("账户创建成功，欢迎来到 STUDY OS。", "success");
        }
        if (embedded) window.location.replace("/app");
        else navigate("/app", { replace: true });
        return;
      }

      if (result.requiresEmailVerification && result.verificationEmailSent) {
        setNotice({
          tone: "success",
          text: `验证邮件已发送到 ${email.trim()}。请在 24 小时内完成验证，再回来登录。`,
        });
        setPassword("");
        setConfirm("");
      } else if (result.requiresEmailVerification) {
        setNotice({ tone: "warning", text: "验证邮件暂时无法发送，账户尚未完成注册流程，请稍后再试。" });
      }
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        const serverErrors: RegisterErrors = {};
        for (const key of ["username", "email", "password", "confirmPassword", "confirm"]) {
          const message = error.fieldErrors[key];
          if (!message) continue;
          serverErrors[key === "confirmPassword" ? "confirm" : (key as RegisterField)] = message;
        }
        setErrors(serverErrors);
      }
      setNotice({ tone: "warning", text: clearError(error) });
    } finally {
      setSubmitting(false);
    }
  }

  function updateField(field: RegisterField, value: string) {
    if (field === "username") setUsername(value);
    if (field === "email") setEmail(value);
    if (field === "password") setPassword(value);
    if (field === "confirm") setConfirm(value);
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  }

  return (
    <section aria-labelledby="register-heading" className="page-enter">
      <p className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-accent">CREATE YOUR SPACE / 创建空间</p>
      <h2 id="register-heading" className="mt-4 font-serif text-[clamp(2.25rem,4vw,3rem)] font-semibold leading-[1.22] tracking-[-0.04em] text-ink">
        从第一页开始<span className="text-accent">。</span>
      </h2>
      <p className="mt-4 max-w-md text-[0.84rem] leading-7 text-muted">
        注册后会得到真实的个人学习空间与安全账户；头像可以稍后在个人资料里设置。
      </p>

      <form className="mt-8 flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="用户名" htmlFor="register-username" error={errors.username}>
            <Input
              id="register-username"
              name="username"
              value={username}
              onChange={(event) => updateField("username", event.target.value)}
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
              onChange={(event) => updateField("email", event.target.value)}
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
            onChange={(event) => updateField("password", event.target.value)}
            placeholder="至少 10 位，包含字母与数字"
            autoComplete="new-password"
            leadingIcon={<LockKeyhole aria-hidden="true" />}
            invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? "register-password-error" : undefined}
          />
        </Field>

        <div className="-mt-1 flex items-center gap-3" aria-live="polite">
          <div className="grid flex-1 grid-cols-4 gap-1.5">
            {[0, 1, 2, 3].map((bar) => {
              const strengthIndex = Math.max(score, password ? 1 : 0);
              return (
                <span
                  key={bar}
                  className={`h-1 rounded-full transition-colors ${bar < strengthIndex ? strengthColors[strengthIndex] : "bg-line"}`}
                />
              );
            })}
          </div>
          <span className="w-12 text-right text-[0.68rem] text-muted">{strengthLabels[score]}</span>
        </div>

        <Field label="确认密码" htmlFor="register-confirm" error={errors.confirm}>
          <PasswordInput
            id="register-confirm"
            name="confirm-password"
            value={confirm}
            onChange={(event) => updateField("confirm", event.target.value)}
            placeholder="再次输入密码"
            autoComplete="new-password"
            leadingIcon={<LockKeyhole aria-hidden="true" />}
            invalid={Boolean(errors.confirm)}
            aria-describedby={errors.confirm ? "register-confirm-error" : undefined}
          />
        </Field>

        {notice ? (
          <div
            role={notice.tone === "warning" ? "alert" : "status"}
            data-testid="auth-notice"
            className={
              notice.tone === "success"
                ? "flex items-start gap-3 rounded-[12px] border border-success/25 bg-success-wash px-4 py-3.5 text-[0.78rem] leading-6 text-success"
                : "flex items-start gap-3 rounded-[12px] border border-clay/25 bg-clay-wash px-4 py-3.5 text-[0.78rem] leading-6 text-clay"
            }
          >
            {notice.tone === "success" ? (
              <CircleCheck className="mt-1 size-4 shrink-0" aria-hidden="true" />
            ) : (
              <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
            )}
            <span>{notice.text}</span>
          </div>
        ) : null}

        <Button type="submit" size="lg" full className="mt-1" disabled={submitting}>
          {submitting ? "正在创建账户…" : "创建我的学习空间"}
          {!submitting ? <ArrowUpRight className="size-4" aria-hidden="true" /> : null}
        </Button>
      </form>

      {capabilities && !capabilities.emailDeliveryAvailable ? (
        <p className="mt-5 text-[0.72rem] leading-6 text-muted">
          当前邮件服务尚未配置：注册仍可正常完成，但邮箱验证与通过邮箱找回密码暂不可用。系统不会伪造邮件已发送。
        </p>
      ) : (
        <p className="mt-5 text-[0.72rem] leading-6 text-muted">
          密码只会以不可逆哈希保存；邮箱验证与密码重置按服务器配置安全执行。
        </p>
      )}
    </section>
  );
}
