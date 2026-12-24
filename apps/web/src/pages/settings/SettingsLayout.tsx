import { Link, Outlet, useLocation } from "react-router-dom";
import { settingsOrder, settingsSections } from "../../app/navigation";
import { cn } from "../../lib/cn";

export function SettingsLayout() {
  const { pathname } = useLocation();
  const currentSection = pathname.split("/")[3] || "appearance";

  return (
    <div className="page-enter">
      <header className="border-b border-line pb-6">
        <p className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">SETTINGS / 让空间更像你的</p>
        <h1 className="mt-3 max-w-3xl text-balance font-serif text-[clamp(2.05rem,3.6vw,3.4rem)] font-semibold leading-[1.2] tracking-[-0.04em] text-ink">
          把空间，调成适合你的样子<span className="text-accent">。</span>
        </h1>
        <p className="mt-3 max-w-2xl text-[0.82rem] leading-7 text-muted">
          外观偏好即时生效。更多设置会随着账户、反馈、AI 与数据功能分阶段接入；尚未接通的页面会如实说明。
        </p>
      </header>

      <div className="mt-7 grid items-start gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] xl:gap-9">
        <aside className="min-w-0 lg:sticky lg:top-[calc(var(--header-height)+3.4rem)]">
          <nav aria-label="设置分区" className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-2 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
            {settingsOrder.map((key, index) => {
              const meta = settingsSections[key];
              if (!meta) return null;
              const active = currentSection === key;
              const upcoming = Boolean(meta.phaseLabel && key !== "appearance" && key !== "learning");
              return (
                <Link
                  key={key}
                  to={`/app/settings/${key}`}
                  aria-current={active ? "page" : undefined}
                  data-testid={`settings-tab-${key}`}
                  className={cn(
                    "group flex shrink-0 items-center gap-2.5 rounded-full border px-3.5 py-2 text-[0.76rem] font-medium transition-colors lg:w-full lg:rounded-[10px] lg:border-0 lg:px-3 lg:py-2.5",
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-line text-ink-soft hover:border-line-strong hover:bg-ink/[0.045] hover:text-ink",
                  )}
                >
                  <span className={cn("font-mono text-[0.54rem] tracking-[0.08em]", active ? "text-on-primary/55" : "text-muted/70")}>
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="truncate">{meta.label}</span>
                  {upcoming ? (
                    <span
                      className={cn(
                        "ml-auto hidden rounded-full px-1.5 py-0.5 font-mono text-[0.5rem] tracking-[0.04em] lg:inline",
                        active ? "bg-on-primary/10 text-on-primary/70" : "bg-ink/[0.055] text-muted",
                      )}
                    >
                      {meta.phase === 3 || meta.phase === 4 ? `P0${meta.phase}` : `P${meta.phase}`}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
          <div className="mt-5 hidden rounded-[14px] border border-line px-3.5 py-3.5 lg:block">
            <p className="font-mono text-[0.53rem] uppercase tracking-[0.15em] text-accent">SYNC NOTE</p>
            <p className="mt-2 text-[0.7rem] leading-6 text-muted">
              外观与学习偏好当前只保存在这个浏览器。第三阶段接入账户后，会改为随账户保存。
            </p>
          </div>
        </aside>

        <div className="min-w-0">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
