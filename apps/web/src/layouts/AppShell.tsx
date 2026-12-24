import { Suspense, useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { getPageChrome } from "../app/navigation";
import { useDocumentTitle } from "../app/useDocumentTitle";
import { BrandLoader } from "../components/Brand";
import { CommandPalette } from "../components/app/CommandPalette";
import { MobileNav } from "../components/app/MobileNav";
import { Sidebar } from "../components/app/Sidebar";
import { Topbar } from "../components/app/Topbar";

const SIDEBAR_KEY = "study-os.sidebar.v1";

export function AppShell() {
  const { pathname, search } = useLocation();
  const chrome = getPageChrome(pathname, search);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_KEY) === "collapsed";
    } catch {
      return false;
    }
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useDocumentTitle(chrome.title);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_KEY, collapsed ? "collapsed" : "expanded");
    } catch {
      // Sidebar state is a convenience; the interface remains usable without storage.
    }
  }, [collapsed]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((current) => !current);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  return (
    <div className="flex min-h-screen bg-paper text-ink">
      <a
        href="#main-content"
        className="fixed left-3 top-3 z-[100] -translate-y-24 rounded-[9px] bg-primary px-4 py-2 text-[0.8rem] text-on-primary focus:translate-y-0"
      >
        跳到主要内容
      </a>
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((current) => !current)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onOpenSearch={() => setSearchOpen(true)} />
        <div className="border-b border-line bg-clay-wash/70 px-4 py-2 text-clay sm:px-7 xl:px-10">
          <div className="mx-auto flex max-w-[1540px] flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="rounded-full border border-clay/25 px-2 py-0.5 font-mono text-[0.52rem] uppercase tracking-[0.14em]">
              Phase 02
            </span>
            <p className="text-[0.68rem] leading-5 sm:text-[0.72rem]">
              界面预览：账户与学习数据尚未接入。个人资料和设置只保存在此浏览器。
            </p>
          </div>
        </div>
        <main id="main-content" className="app-main min-w-0 flex-1" tabIndex={-1}>
          <div className="mx-auto w-full max-w-[1540px]">
            <Suspense fallback={<BrandLoader label="正在翻到这一页…" />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
      <MobileNav moreOpen={moreOpen} onOpenMore={() => setMoreOpen(true)} onCloseMore={() => setMoreOpen(false)} />
      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
