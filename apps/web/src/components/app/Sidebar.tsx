import { ChevronLeft, ChevronRight } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useAccount } from "../../app/AccountProvider";
import { navGroups, primaryNav } from "../../app/navigation";
import { cn } from "../../lib/cn";
import { BrandLockup, LogoMark } from "../Brand";
import { Avatar } from "../ui/Avatar";

export function Sidebar({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  const { account } = useAccount();
  const profile = account?.profile;
  const displayName = profile?.nickname.trim() || account?.user.username || "学习者";

  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-screen shrink-0 flex-col bg-rail text-rail-ink transition-[width] duration-300 lg:flex",
        collapsed ? "w-20" : "w-[var(--rail-width)]",
      )}
      aria-label="主导航"
    >
      <div className={cn("flex h-[var(--header-height)] shrink-0 items-center border-b border-rail-line", collapsed ? "justify-center px-2" : "px-5")}>
        {collapsed ? (
          <NavLink to="/app" aria-label="STUDY OS 学习首页" title="STUDY OS 学习首页">
            <LogoMark variant="rail" className="size-10" />
          </NavLink>
        ) : (
          <BrandLockup />
        )}
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-5" aria-label="功能导航">
        {navGroups.map((group, groupIndex) => (
          <div key={group.label} className={cn(groupIndex > 0 && "mt-5 border-t border-rail-line/70 pt-5")}>
            {!collapsed ? (
              <p className="mb-2 px-3 font-mono text-[0.54rem] uppercase tracking-[0.22em] text-rail-muted/75">{group.label}</p>
            ) : groupIndex > 0 ? (
              <span className="sr-only">{group.label}</span>
            ) : null}
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === "/app"}
                      title={collapsed ? item.label : `${item.label} · ${item.caption}`}
                      aria-label={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        cn(
                          "group relative flex h-10 items-center rounded-[9px] text-[0.8rem] font-medium transition-colors duration-200",
                          collapsed ? "justify-center px-0" : "gap-3 px-3",
                          isActive
                            ? "bg-rail-raised text-rail-ink"
                            : "text-rail-muted hover:bg-rail-raised/55 hover:text-rail-ink",
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive ? (
                            <span
                              className={cn(
                                "absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-r-full bg-rail-accent",
                                collapsed && "left-1",
                              )}
                              aria-hidden="true"
                            />
                          ) : null}
                          <Icon className="size-[1.05rem] shrink-0" strokeWidth={1.7} aria-hidden="true" />
                          {!collapsed ? <span className="truncate">{item.label}</span> : null}
                        </>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-rail-line p-3">
        {!collapsed ? (
          <NavLink
            to="/app/profile"
            className="group mb-2 flex items-center gap-3 rounded-[12px] px-2.5 py-2 transition-colors hover:bg-rail-raised/65"
          >
            <Avatar name={displayName} src={profile?.avatarUrl} className="size-9 text-[0.84rem]" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.78rem] font-semibold text-rail-ink">{displayName}</span>
              <span className="mt-0.5 block truncate text-[0.62rem] text-rail-muted">
                {account?.user.role === "guest" ? "示例学习空间" : account ? `@${account.user.username}` : "个人学习空间"}
              </span>
            </span>
            <ChevronRight className="size-3.5 text-rail-muted transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </NavLink>
        ) : (
          <NavLink to="/app/profile" aria-label="个人资料预览" className="mb-2 flex justify-center py-1.5">
            <Avatar name={displayName} src={profile?.avatarUrl} className="size-9 text-[0.84rem]" />
          </NavLink>
        )}
        <button
          type="button"
          onClick={onToggle}
          className={cn(
            "flex h-9 w-full items-center rounded-[9px] text-[0.7rem] text-rail-muted transition-colors hover:bg-rail-raised/60 hover:text-rail-ink",
            collapsed ? "justify-center" : "gap-2.5 px-3",
          )}
          aria-label={collapsed ? "展开侧边导航" : "收起侧边导航"}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronRight className="size-4" aria-hidden="true" /> : <ChevronLeft className="size-4" aria-hidden="true" />}
          {!collapsed ? "收起导航" : null}
        </button>
      </div>
    </aside>
  );
}

export const navItemCount = primaryNav.length;
