import { ArrowLeft, CircleAlert, CircleCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAccount } from "../../app/AccountProvider";
import { BrandLoader } from "../../components/Brand";
import { buttonStyles } from "../../components/ui/Button";

function readTokenFromHash(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.hash.replace(/^#/, "")).get("token") ?? "";
}

export function VerifyEmailPage() {
  const { account, verifyEmail, refresh, clearError } = useAccount();
  const [token] = useState(readTokenFromHash);
  const [status, setStatus] = useState<"verifying" | "success" | "error">("verifying");
  const [notice, setNotice] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    if (!token) {
      setStatus("error");
      setNotice("验证链接不完整，请重新打开邮件中的完整链接。");
      return;
    }

    void (async () => {
      try {
        await verifyEmail(token);
        window.history.replaceState(null, "", window.location.pathname);
        await refresh().catch(() => undefined);
        setStatus("success");
      } catch (error) {
        setStatus("error");
        setNotice(clearError(error));
      }
    })();
    // The verification token is consumed once; this effect deliberately runs only for the initial token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (status === "verifying") {
    return (
      <section role="status" aria-live="polite">
        <BrandLoader label="正在验证邮箱…" />
      </section>
    );
  }

  return (
    <section aria-labelledby="verify-heading" className="page-enter" role="status">
      <p className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-accent">EMAIL VERIFICATION / 验证邮箱</p>
      <span
        className={`mt-6 grid size-12 place-items-center rounded-full ${
          status === "success" ? "bg-success-wash text-success" : "bg-clay-wash text-clay"
        }`}
      >
        {status === "success" ? (
          <CircleCheck className="size-6" aria-hidden="true" />
        ) : (
          <CircleAlert className="size-6" aria-hidden="true" />
        )}
      </span>
      <h2 id="verify-heading" className="mt-4 font-serif text-[clamp(2.25rem,4vw,3rem)] font-semibold leading-[1.22] tracking-[-0.04em] text-ink">
        {status === "success" ? "邮箱已验证。" : "验证没有完成。"}
      </h2>
      <p className="mt-4 max-w-md text-[0.84rem] leading-7 text-muted">
        {status === "success"
          ? "谢谢确认。现在可以回到自己的学习空间，继续今天的一页。"
          : notice || "这个验证链接可能已过期或已经使用过。"}
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        {status === "success" ? (
          <Link to={account ? "/app" : "/login"} className={buttonStyles({ variant: "primary", size: "lg" })}>
            {account ? "回到学习空间" : "前往登录"}
          </Link>
        ) : (
          <>
            <Link to="/login" className={buttonStyles({ variant: "primary", size: "lg" })}>
              前往登录
            </Link>
            <Link to="/register" className={buttonStyles({ variant: "ghost", size: "lg" })}>
              返回注册
            </Link>
          </>
        )}
      </div>
      {status === "error" ? (
        <Link to="/login" className="mt-6 inline-flex items-center gap-2 text-[0.8rem] font-semibold text-ink-soft underline decoration-line-strong underline-offset-4 hover:decoration-accent">
          <ArrowLeft className="size-4" aria-hidden="true" />
          返回登录
        </Link>
      ) : null}
    </section>
  );
}
