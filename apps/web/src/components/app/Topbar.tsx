import { Bell, Check, ChevronDown, LogOut, Search, Settings, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAccount } from "../../app/AccountProvider";
import { useToast } from "../../app/ToastProvider";
import { promptGuestLogin } from "../../lib/guest";
import { getPageChrome } from "../../app/navigation";
import { Avatar } from "../ui/Avatar";
import { IconButton } from "../ui/Button";
import { EmptyStateArt } from "../Illustrations";

export function Topbar({ onOpenSearch }: { onOpenSearch: () => void }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const chrome = getPageChrome(pathname, search);
  const { account, logout, clearError, status } = useAccount();
  const guest = status === "guest";
  const profile = account?.profile;
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const notificationRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const displayName = profile?.nickname.trim() || account?.user.username || "学习者";

  useEffect(() => {
    setNotificationsOpen(false);
    setUserMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!notificationsOpen && !userMenuOpen) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (notificationsOpen && notificationRef.current && !notificationRef.current.contains(target)) {
        setNotificationsOpen(false);
      }
      if (userMenuOpen && userMenuRef.current && !userMenuRef.current.contains(target)) {
        setUserMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setNotificationsOpen(false);
        setUserMenuOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [notificationsOpen, userMenuOpen]);

  return (
    <header className="sticky top-0 z-30 flex h-[var(--header-height)] shrink-0 items-center gap-3 border-b border-line bg-paper px-4 sm:px-7 xl:px-10">
      <div className="min-w-0">
        <p className="hidden font-mono text-[0.52rem] uppercase tracking-[0.2em] text-muted sm:block">{chrome.eyebrow}</p>
        <p className="truncate text-[0.94rem] font-semibold tracking-[-0.01em] text-ink sm:mt-0.5">{chrome.title}</p>
      </div>

      <div className="ml-auto flex items-center gap-0.5 sm:gap-1.5">
        <button
          type="button"
          onClick={onOpenSearch}
          className="hidden h-10 w-56 items-center gap-2.5 rounded-full border border-line bg-surface px-4 text-left text-[0.76rem] text-muted transition hover:border-line-strong hover:text-ink md:flex xl:w-72"
          aria-label="搜索或跳转"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">搜索页面与功能</span>
          <kbd className="rounded-[5px] border border-line bg-paper px-1.5 py-0.5 font-mono text-[0.55rem] text-muted">Ctrl K</kbd>
        </button>
        <IconButton label="搜索或跳转" onClick={onOpenSearch} className="md:hidden">
          <Search className="size-[1.05rem]" aria-hidden="true" />
        </IconButton>

        {guest && <button type="button" onClick={() => promptGuestLogin("当前为游客模式，登录后可使用你的个人学习空间。")}
          className="rounded-full bg-surface px-3 py-2 text-xs font-semibold text-accent">
          游客模式 · 登录 / 注册
        </button>}
        {!guest && <div className="relative" ref={notificationRef}>
          <IconButton
            label="通知"
            onClick={() => {
              setNotificationsOpen((current) => !current);
              setUserMenuOpen(false);
            }}
            aria-expanded={notificationsOpen}
            aria-haspopup="true"
          >
            <Bell className="size-[1.05rem]" aria-hidden="true" />
          </IconButton>
          {notificationsOpen ? (
            <div
              role="dialog"
              aria-label="通知"
              className="paper-panel-raised pop-enter absolute right-0 top-12 z-50 w-[min(20rem,calc(100vw-2rem))] rounded-[18px] p-5"
            >
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-[0.88rem] font-semibold text-ink">通知</h2>
                <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[0.54rem] uppercase tracking-[0.12em] text-muted">
                  0 条
                </span>
              </div>
              <EmptyStateArt className="mx-auto mt-1 h-28 w-full max-w-[13rem]" />
              <p className="text-center text-[0.82rem] font-semibold text-ink">暂时没有通知</p>
              <p className="mx-auto mt-1.5 max-w-[15rem] text-center text-[0.72rem] leading-6 text-muted">
                考试评分完成、数据备份就绪或计划到期时，真实的通知会出现在这里。
              </p>
            </div>
          ) : null}
        </div>}

        <div className="relative" ref={userMenuRef}>
          <button
            type="button"
            onClick={() => {
              setUserMenuOpen((current) => !current);
              setNotificationsOpen(false);
            }}
            className="ml-1 flex items-center gap-2 rounded-full border border-transparent p-1 pr-1 transition hover:bg-ink/[0.055] xl:pr-2"
            aria-label="打开用户菜单"
            aria-expanded={userMenuOpen}
            aria-haspopup="true"
          >
            <Avatar name={displayName} src={profile?.avatarUrl} className="size-9 text-[0.82rem]" />
            <span className="hidden max-w-24 truncate text-[0.76rem] font-semibold text-ink xl:block">{displayName}</span>
            <ChevronDown className="hidden size-3.5 text-muted xl:block" aria-hidden="true" />
          </button>
          {userMenuOpen ? (
            <div
              role="dialog"
              aria-label="用户菜单"
              className="paper-panel-raised pop-enter absolute right-0 top-12 z-50 w-[min(17.5rem,calc(100vw-2rem))] rounded-[18px] p-2.5"
            >
              <div className="flex items-center gap-3 px-2.5 py-2.5">
                <Avatar name={displayName} src={profile?.avatarUrl} className="size-10 text-[0.86rem]" />
                <div className="min-w-0">
                  <p className="truncate text-[0.82rem] font-semibold text-ink">{displayName}</p>
                  <p className="mt-0.5 truncate text-[0.66rem] text-muted">
                    {guest ? "正在浏览示例内容" : account ? `@${account.user.username} · ${account.user.email}` : "未登录"}
                  </p>
                </div>
              </div>
              <div className="my-1.5 h-px bg-line" />
              {account?.user.role === "admin" && <Link to="/admin"
                className="flex items-center gap-3 rounded-[9px] px-2.5 py-2.5 text-[0.8rem] text-ink-soft hover:bg-ink/[0.055]">
                <Settings className="size-4" aria-hidden="true" /> 管理后台
              </Link>}
              <Link
                to="/app/profile"
                className="flex items-center gap-3 rounded-[9px] px-2.5 py-2.5 text-[0.8rem] text-ink-soft transition hover:bg-ink/[0.055] hover:text-ink"
              >
                <UserRound className="size-4" aria-hidden="true" />
                个人资料
              </Link>
              <Link
                to="/app/settings/appearance"
                className="flex items-center gap-3 rounded-[9px] px-2.5 py-2.5 text-[0.8rem] text-ink-soft transition hover:bg-ink/[0.055] hover:text-ink"
              >
                <Settings className="size-4" aria-hidden="true" />
                系统设置
              </Link>
              <div className="my-1.5 h-px bg-line" />
              <button
                type="button"
                onClick={async () => {
                  try {
                    await logout();
                    showToast(guest ? "已退出游客模式。" : "已退出登录。", "success");
                    navigate("/login", { replace: true });
                  } catch (error) {
                    showToast(clearError(error), "warning");
                  }
                }}
                className="flex w-full items-center gap-3 rounded-[9px] px-2.5 py-2.5 text-left text-[0.8rem] text-ink-soft transition hover:bg-ink/[0.055] hover:text-ink"
              >
                <LogOut className="size-4" aria-hidden="true" />
                {guest ? "退出游客模式" : "退出登录"}
              </button>
              <div className="mx-1 mt-2 flex items-center gap-2 rounded-[9px] bg-success-wash px-2.5 py-2 text-[0.66rem] leading-5 text-success">
                <Check className="size-3.5 shrink-0" aria-hidden="true" />
                {guest ? "登录后可同步个人资料与设置" : "资料与设置会安全同步到你的账户"}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
