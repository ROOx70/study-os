import { LayoutGrid } from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAccount } from "../../app/AccountProvider";
import { mobileTabItems, navGroups, primaryNav } from "../../app/navigation";
import { cn } from "../../lib/cn";
import { Avatar } from "../ui/Avatar";
import { Modal } from "../ui/Modal";

export function MobileNav({ moreOpen, onOpenMore, onCloseMore }: { moreOpen: boolean; onOpenMore: () => void; onCloseMore: () => void }) {
  const { pathname } = useLocation();
  const { account } = useAccount();
  const profile = account?.profile;
  const displayName = profile?.nickname.trim() || account?.user.username || "学习者";
  const isInMore = !mobileTabItems.some((item) => (item.to === "/app" ? pathname === "/app" : pathname.startsWith(item.to)));

  return (
    <>
      <nav
        aria-label="移动端主导航"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface px-2 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-16px_45px_-32px_rgba(15,25,20,0.45)] lg:hidden"
      >
        <ul className="mx-auto grid max-w-xl grid-cols-5">
          {mobileTabItems.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === "/app"}
                  className={({ isActive }) =>
                    cn(
                      "relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-[11px] px-1 py-1.5 text-[0.66rem] font-medium transition-colors",
                      isActive ? "text-accent" : "text-muted",
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive ? <span className="absolute top-0 h-[2px] w-5 rounded-full bg-highlight" aria-hidden="true" /> : null}
                      <Icon className="size-[1.18rem]" strokeWidth={isActive ? 2.2 : 1.7} aria-hidden="true" />
                      <span>{item.label}</span>
                    </>
                  )}
                </NavLink>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={onOpenMore}
              className={cn(
                "relative flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-[11px] px-1 py-1.5 text-[0.66rem] font-medium transition-colors",
                moreOpen || isInMore ? "text-accent" : "text-muted",
              )}
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
            >
              {moreOpen ? <span className="absolute top-0 h-[2px] w-5 rounded-full bg-highlight" aria-hidden="true" /> : null}
              <LayoutGrid className="size-[1.18rem]" strokeWidth={moreOpen ? 2.2 : 1.7} aria-hidden="true" />
              <span>更多</span>
            </button>
          </li>
        </ul>
      </nav>

      <Modal
        open={moreOpen}
        onClose={onCloseMore}
        title="全部功能"
        description="当前为界面预览。未接入的模块会明确说明接入阶段。"
        size="lg"
      >
        <div className="px-5 py-5 sm:px-6">
          <Link
            to="/app/profile"
            onClick={onCloseMore}
            className="mb-5 flex items-center gap-3 rounded-[16px] bg-success-wash px-3.5 py-3 text-ink transition hover:bg-success-wash/80"
          >
            <Avatar name={displayName} src={profile?.avatarUrl} className="size-11 text-[0.95rem]" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.86rem] font-semibold">{displayName}</span>
              <span className="mt-0.5 block text-[0.68rem] text-muted">个人资料 · 账户已登录</span>
            </span>
            <span className="text-[0.7rem] font-semibold text-success">查看</span>
          </Link>
          <div className="flex flex-col gap-5">
            {navGroups.map((group) => (
              <div key={group.label}>
                <p className="mb-2 px-1 font-mono text-[0.54rem] uppercase tracking-[0.2em] text-muted">{group.label}</p>
                <div className="grid grid-cols-2 gap-2">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={onCloseMore}
                        className={cn(
                          "flex items-center gap-2.5 rounded-[11px] border border-line px-3 py-3 text-[0.78rem] font-medium transition hover:border-line-strong hover:bg-raised",
                          pathname === item.to ? "border-accent/40 bg-clay-wash text-accent" : "text-ink-soft",
                        )}
                      >
                        <Icon className="size-4 shrink-0" strokeWidth={1.7} aria-hidden="true" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-6 border-t border-line pt-4 text-[0.7rem] leading-6 text-muted">
            侧栏共有 {primaryNav.length} 个入口。资料、头像与偏好会保存在你的账户中，仅你本人可访问。
          </p>
        </div>
      </Modal>
    </>
  );
}
