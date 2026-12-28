import { ArrowUpRight } from "lucide-react";
import { Suspense } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { BrandLoader, BrandLockup, LogoMark } from "../components/Brand";
import { AuthPosterArt } from "../components/Illustrations";
import { useDocumentTitle } from "../app/useDocumentTitle";

export function AuthLayout() {
  const { pathname } = useLocation();
  const isAdmin = pathname === "/admin/login";
  const isRegister = pathname === "/register";
  const isForgot = pathname === "/forgot-password";
  const isReset = pathname === "/reset-password";
  const isVerify = pathname === "/verify-email";
  const isUtilityFlow = isAdmin || isForgot || isReset || isVerify;

  useDocumentTitle(isAdmin ? "管理员登录" : isRegister ? "创建账户" : isForgot ? "找回密码" : isReset ? "重置密码" : isVerify ? "验证邮箱" : "登录");

  const kicker = isAdmin ? "ADMINISTRATION" : isForgot
    ? "A WAY BACK IN"
    : isRegister
      ? "A CLEAN FIRST PAGE"
      : isReset
        ? "A NEW KEY"
        : isVerify
          ? "ONE SMALL CONFIRMATION"
          : "BACK TO YOUR DESK";
  const poleTitle = isAdmin ? "管理学习空间，\n守护每一份记录" : isForgot
    ? "别急，\n我们一步一步来。"
    : isRegister
      ? "从第一页，\n开始积累。"
      : isReset
        ? "重新设好，\n继续向前。"
        : isVerify
          ? "确认是你，\n再一起开始。"
          : "把目标，\n拆成今天的一页。";
  const poleCopy = isAdmin ? "查看站点运行情况，管理用户和积分，追溯重要操作。" : isForgot
    ? "找回密码需要经过真实可验证的邮箱流程。如果邮件服务尚未配置，页面会直接说明不可用，而不是假装邮件已经寄出。"
    : isReset
      ? "设置新的密码后，其他设备上的旧会话会被退出。每一条重置链接只可使用一次，并且很快会过期。"
      : isVerify
        ? "这一步只为确认这封邮箱属于你。确认之后，就可以安心回到自己的学习空间。"
        : "题库、练习、考试、计划与复盘，会沿着你的学习轨迹慢慢长在一起。先做好今天这一页。";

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
            {kicker}
          </p>
          <h1 className="mt-7 whitespace-pre-line font-serif text-[clamp(3.1rem,4.6vw,5rem)] font-semibold leading-[1.16] tracking-[-0.045em] text-rail-ink">
            {poleTitle}
            <span className="text-rail-accent">.</span>
          </h1>
          <p className="mt-7 max-w-md text-[0.94rem] leading-8 text-rail-muted">
            {poleCopy}
          </p>
          <div className="mt-10 flex flex-wrap gap-x-7 gap-y-3 text-[0.76rem] text-rail-muted">
            {(isAdmin ? ["用户管理", "积分调整", "操作记录"] : ["真实记录", "专注练习", "清晰反馈"]).map((item, index) => (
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
            {isUtilityFlow ? (
              <Link to="/login" className="font-semibold text-ink underline decoration-line-strong underline-offset-4 transition hover:decoration-accent">
                {isAdmin ? "返回用户登录" : "返回登录"}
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
            STUDY OS · 个人学习空间
          </span>
          <span>数据只属于你</span>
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
