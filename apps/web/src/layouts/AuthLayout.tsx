import { ArrowUpRight } from "lucide-react";
import { Suspense } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { BrandLoader, BrandLockup, LogoMark } from "../components/Brand";
import { AuthPosterArt } from "../components/Illustrations";
import { useDocumentTitle } from "../app/useDocumentTitle";

export function AuthLayout() {
  const { pathname } = useLocation();
  const isRegister = pathname === "/register";
  const isForgot = pathname === "/forgot-password";

  useDocumentTitle(isRegister ? "创建账户" : isForgot ? "找回密码" : "登录");

  return (
    <div className="min-h-screen bg-paper lg:grid lg:grid-cols-[minmax(27rem,0.9fr)_minmax(0,1.1fr)]">
      <aside className="relative isolate hidden min-h-screen flex-col justify-between overflow-hidden bg-rail px-10 py-10 text-rail-ink lg:flex xl:px-14 xl:py-12">
        <div className="dot-grid pointer-events-none absolute inset-0 opacity-45" aria-hidden="true" />
        <div className="relative z-10">
          <BrandLockup />
        </div>

        <div className="relative z-10 max-w-[35rem] pb-8 pt-16">
          <p className="flex items-center gap-3 font-mono text-[0.64rem] uppercase tracking-[0.23em] text-rail-muted">
            <span className="h-px w-8 bg-rail-accent" />
            {isForgot ? "A WAY BACK IN" : isRegister ? "A CLEAN FIRST PAGE" : "BACK TO YOUR DESK"}
          </p>
          <h1 className="mt-7 whitespace-pre-line font-serif text-[clamp(3.1rem,4.6vw,5rem)] font-semibold leading-[1.16] tracking-[-0.045em] text-rail-ink">
            {isForgot ? "别急，\n我们一步一步来。" : isRegister ? "从第一页，\n开始积累。" : "把目标，\n拆成今天的一页。"}
            <span className="text-rail-accent">.</span>
          </h1>
          <p className="mt-7 max-w-md text-[0.94rem] leading-8 text-rail-muted">
            {isForgot
              ? "找回密码必须经过真实可验证的邮箱流程。在邮件服务接入之前，我们不会假装已经发送了一封信。"
              : "题库、练习、考试、计划与复盘，会沿着你的学习轨迹慢慢长在一起。先做好今天这一页。"}
          </p>
          <div className="mt-10 flex flex-wrap gap-x-7 gap-y-3 text-[0.76rem] text-rail-muted">
            {["真实记录", "专注练习", "清晰反馈"].map((item, index) => (
              <span key={item} className="inline-flex items-center gap-2.5">
                <span className="font-mono text-[0.6rem] text-rail-accent">0{index + 1}</span>
                {item}
              </span>
            ))}
          </div>
        </div>

        <AuthPosterArt className="pointer-events-none absolute -bottom-4 -right-36 w-[39rem] max-w-[92%] text-rail-ink/20 sm:w-[46rem] xl:-right-24 xl:w-[48rem]" />

        <div className="relative z-10 flex items-center justify-between gap-6 border-t border-rail-line pt-5 font-mono text-[0.58rem] uppercase tracking-[0.17em] text-rail-muted">
          <span>STUDY OS / Personal learning space</span>
          <span>把今天，学扎实</span>
        </div>
      </aside>

      <main className="relative flex min-h-screen flex-col">
        <header className="flex items-center justify-between gap-4 px-6 pt-6 sm:px-10 lg:px-14 lg:pt-8 xl:px-20">
          <Link to="/login" className="inline-flex items-center gap-2.5 lg:hidden" aria-label="STUDY OS 登录">
            <LogoMark className="size-9" />
            <span className="text-[1.06rem] font-extrabold tracking-[-0.045em] text-ink">
              STUDY<span className="font-light text-accent">OS</span>
            </span>
          </Link>
          <p className="ml-auto text-[0.78rem] text-muted">
            {isForgot ? (
              <Link to="/login" className="font-semibold text-ink underline decoration-line-strong underline-offset-4 transition hover:decoration-accent">
                返回登录
              </Link>
            ) : (
              <>
                {isRegister ? "已经有账户？" : "还没有账户？"}{" "}
                <Link
                  to={isRegister ? "/login" : "/register"}
                  className="font-semibold text-ink underline decoration-line-strong underline-offset-4 transition hover:decoration-accent"
                >
                  {isRegister ? "直接登录" : "创建一个"}
                </Link>
              </>
            )}
          </p>
        </header>

        <div className="flex flex-1 items-start px-6 pb-8 pt-12 sm:px-10 sm:pt-16 lg:items-center lg:px-14 lg:py-10 xl:px-20">
          <div className="w-full max-w-[27rem] lg:ml-[7%] xl:ml-[13%]">
            <Suspense fallback={<BrandLoader label="正在打开入口…" />}>
              <Outlet />
            </Suspense>
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-6 pb-6 text-[0.68rem] text-muted sm:px-10 lg:px-14 xl:px-20">
          <span className="inline-flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-highlight" aria-hidden="true" />
            阶段 02 · 品牌与前端基础预览
          </span>
          <span>账户服务将在第三阶段接入</span>
        </footer>
      </main>
    </div>
  );
}

export function AuthSwitchLink({
  to,
  children,
  caption,
}: {
  to: string;
  children: string;
  caption: string;
}) {
  return (
    <Link
      to={to}
      className="group flex items-center justify-between gap-4 rounded-[14px] border border-line px-4 py-3.5 text-left transition hover:border-line-strong hover:bg-surface"
    >
      <span>
        <span className="block text-[0.7rem] leading-5 text-muted">{caption}</span>
        <span className="block text-[0.84rem] font-semibold text-ink">{children}</span>
      </span>
      <ArrowUpRight className="size-4 text-muted transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden="true" />
    </Link>
  );
}
