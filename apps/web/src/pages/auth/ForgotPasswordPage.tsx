import { ArrowLeft, Mail } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyStateArt } from "../../components/Illustrations";

export function ForgotPasswordPage() {
  return (
    <section aria-labelledby="forgot-heading" className="page-enter">
      <p className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-accent">PASSWORD RESET / 找回密码</p>
      <h2 id="forgot-heading" className="mt-4 font-serif text-[clamp(2.25rem,4vw,3rem)] font-semibold leading-[1.22] tracking-[-0.04em] text-ink">
        找回你的入口<span className="text-accent">。</span>
      </h2>
      <p className="mt-4 max-w-md text-[0.84rem] leading-7 text-muted">
        密码重置必须经过真实、限时、一次性的邮箱验证。目前邮件服务尚未接入，所以这里没有可以发送邮件的按钮。
      </p>

      <div className="paper-panel mt-8 rounded-[24px] px-5 pb-5 pt-4 sm:px-6">
        <EmptyStateArt className="mx-auto h-36 w-full max-w-[17rem]" />
        <div className="flex items-start gap-3 border-t border-line pt-5">
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-success-wash text-success">
            <Mail className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-[0.88rem] font-semibold text-ink">邮件重置将在第三阶段可用</h3>
            <p className="mt-1 text-[0.76rem] leading-6 text-muted">
              SMTP 未配置时，系统会明确提示不可用，不会伪造“邮件已发送”。接入后将只保存验证令牌的哈希，并设置短有效期。
            </p>
          </div>
        </div>
      </div>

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
