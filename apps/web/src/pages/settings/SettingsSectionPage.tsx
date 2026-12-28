import { isGuest, promptGuestLogin } from "../../lib/guest";
import { ArrowUpRight } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { settingsSections } from "../../app/navigation";
import { EmptyStateArt } from "../../components/Illustrations";
import { buttonStyles } from "../../components/ui/Button";
import { AppearanceSettingsPage } from "./AppearanceSettingsPage";
import { LearningPreferencesPage } from "./LearningPreferencesPage";
import { AccountSettingsPage } from "./AccountSettingsPage";
import { FeedbackSettingsPage } from "./FeedbackSettingsPage";
import { AiSettingsPage } from "./AiSettingsPage";

export function SettingsSectionPage() {
  const { section = "appearance" } = useParams();

  if (isGuest() && ["ai", "account", "feedback"].includes(section)) return <section className="space-y-4">
    <h2 className="font-serif text-2xl">{settingsSections[section]?.label}</h2>
    <p className="text-muted">{settingsSections[section]?.caption}</p>
    <button className={buttonStyles({ variant: "primary" })} onClick={() => promptGuestLogin("登录或注册后可管理个人设置。")}>登录或注册</button>
  </section>;
  if (section === "appearance") return <AppearanceSettingsPage />;
  if (section === "learning") return <LearningPreferencesPage />;
  if (section === "feedback") return <FeedbackSettingsPage />;
  if (section === "ai") return <AiSettingsPage />;
  if (section === "account") return <AccountSettingsPage />;

  const meta = settingsSections[section];
  if (!meta) return <SettingsMissing />;

  return (
    <section className="paper-panel overflow-hidden rounded-[24px]" data-testid="settings-upcoming">
      <div className="grid gap-6 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(13rem,0.7fr)] lg:items-center">
        <div>
          <p className="font-mono text-[0.58rem] uppercase tracking-[0.18em] text-accent">{meta.kicker}</p>
          <h2 className="mt-3 font-serif text-[clamp(1.8rem,2.7vw,2.5rem)] font-semibold leading-tight tracking-[-0.035em] text-ink">{meta.title}</h2>
          <p className="mt-3 max-w-xl text-[0.82rem] leading-7 text-ink-soft">{meta.description}</p>
          {meta.bullets ? (
            <ul className="mt-6 border-t border-line">
              {meta.bullets.map((bullet, index) => (
                <li key={bullet} className="flex items-center gap-3 border-b border-line py-3 text-[0.77rem] text-ink-soft">
                  <span className="font-mono text-[0.56rem] text-accent">0{index + 1}</span>
                  {bullet}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <span className="rounded-full border border-clay/25 bg-clay-wash px-3 py-1.5 text-[0.68rem] text-clay">{meta.phaseLabel}</span>
            <Link to="/app/settings/appearance" className={buttonStyles({ variant: "ghost", size: "sm" })}>
              回到外观设置
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div className="relative">
          <span className="pointer-events-none absolute right-2 top-0 font-serif text-[5.8rem] leading-none tracking-[-0.07em] text-line">
            {String(meta.phase ?? 0).padStart(2, "0")}
          </span>
          <EmptyStateArt className="relative mx-auto h-auto w-full max-w-[16rem]" />
          <p className="relative mx-auto mt-1 max-w-[15rem] text-center text-[0.7rem] leading-6 text-muted">
            本阶段没有可操作的表单，也不会保存看似已生效的偏好。
          </p>
        </div>
      </div>
    </section>
  );
}

function SettingsMissing() {
  return (
    <div className="paper-panel rounded-[22px] px-6 py-12 text-center">
      <p className="font-mono text-[0.58rem] uppercase tracking-[0.18em] text-accent">404 / SETTINGS</p>
      <h2 className="mt-3 font-serif text-[1.7rem] font-semibold text-ink">这个设置分区不存在</h2>
      <p className="mt-2 text-[0.8rem] text-muted">请从左侧或上方选择一个已有的设置分区。</p>
      <Link to="/app/settings/appearance" className={buttonStyles({ variant: "primary", className: "mt-5" })}>
        前往外观设置
      </Link>
    </div>
  );
}
