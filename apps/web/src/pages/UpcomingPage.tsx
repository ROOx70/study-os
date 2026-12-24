import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { upcomingModules } from "../app/navigation";
import { EmptyStateArt } from "../components/Illustrations";
import { buttonStyles } from "../components/ui/Button";
import { NotFoundPage } from "./NotFoundPage";

export function UpcomingPage() {
  const { moduleKey = "" } = useParams();
  const meta = upcomingModules[moduleKey];
  if (!meta) return <NotFoundPage />;

  return (
    <div className="page-enter">
      <header className="grid gap-6 border-b border-line pb-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-10">
        <div className="min-w-0">
          <p className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">{meta.kicker}</p>
          <h1 className="mt-4 text-balance font-serif text-[clamp(2.4rem,4.8vw,4.8rem)] font-semibold leading-[1.1] tracking-[-0.045em] text-ink">
            {meta.title}<span className="text-accent">。</span>
          </h1>
          <p className="mt-4 max-w-2xl text-[0.88rem] leading-8 text-ink-soft">{meta.description}</p>
        </div>
        <div className="flex shrink-0 items-end gap-3 border-l border-line pl-6 lg:pb-1">
          <span className="font-serif text-[5.2rem] font-medium leading-[0.82] tracking-[-0.07em] text-ink/15">{String(meta.phase).padStart(2, "0")}</span>
          <span className="pb-1.5">
            <span className="block text-[0.68rem] text-muted">计划阶段</span>
            <span className="mt-1 block text-[0.82rem] font-semibold text-accent">{meta.phaseLabel}</span>
          </span>
        </div>
      </header>

      <div className="mt-7 grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.72fr)] xl:gap-10">
        <section aria-labelledby="upcoming-scope-heading">
          <p className="font-mono text-[0.58rem] uppercase tracking-[0.18em] text-muted">WHAT LANDS HERE / 这个模块会做什么</p>
          <h2 id="upcoming-scope-heading" className="mt-2 font-serif text-[1.6rem] font-semibold tracking-[-0.03em] text-ink">不是一张空头船票，而是一份明确的抵达清单。</h2>
          <ol className="mt-5 border-t border-line">
            {meta.bullets.map((bullet, index) => (
              <li key={bullet} className="flex items-start gap-4 border-b border-line py-4 sm:gap-6">
                <span className="mt-0.5 font-mono text-[0.6rem] tracking-[0.1em] text-accent">0{index + 1}</span>
                <span className="text-[0.84rem] leading-7 text-ink-soft">{bullet}</span>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link to="/app" className={buttonStyles({ variant: "primary", size: "md" })}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              回到学习首页
            </Link>
            <Link to="/app/profile" className={buttonStyles({ variant: "ghost", size: "md" })}>
              先完善本地资料
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>

        <aside className="paper-panel relative overflow-hidden rounded-[24px] p-5 sm:p-6" aria-label="当前阶段说明">
          <div className="flex items-center justify-between gap-3 border-b border-line pb-4">
            <p className="font-mono text-[0.56rem] uppercase tracking-[0.17em] text-accent">CURRENT REALITY / 当前真实状态</p>
            <span className="size-1.5 rounded-full bg-highlight" aria-hidden="true" />
          </div>
          <EmptyStateArt className="mx-auto mt-2 h-auto w-full max-w-[17rem]" />
          <h2 className="mt-1 text-center font-serif text-[1.35rem] font-semibold tracking-[-0.025em] text-ink">这一页还在准备中。</h2>
          <p className="mx-auto mt-2 max-w-[19rem] text-center text-[0.75rem] leading-7 text-muted">
            {meta.phaseLabel}。目前没有可操作的表单或虚假的成功状态。到那时，上面的每一项都会接入真实数据库、服务端规则和浏览器验收。
          </p>
          <div className="mt-5 rounded-[12px] bg-paper px-3.5 py-3 text-center text-[0.68rem] leading-6 text-muted">
            阶段 03 已完成真实账户、资料、偏好与头像；其余模块继续按阶段接入。
          </div>
        </aside>
      </div>
    </div>
  );
}
