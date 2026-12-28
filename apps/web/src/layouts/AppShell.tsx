import { Suspense, useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { getPageChrome } from "../app/navigation";
import { useAccount } from "../app/AccountProvider";
import { GuestDialog } from "../app/GuestDialog";
import { promptGuestLogin } from "../lib/guest";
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
  const guest = useAccount().status === "guest";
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
    window.scrollTo({ top: 0, behavior: "auto" });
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
        <main id="main-content" className="app-main min-w-0 flex-1" tabIndex={-1}
          onClickCapture={event => {
            if (!guest || !(event.target instanceof Element)) return;
            const target = event.target.closest('input[type="file"], label[for], a[href="/app/questions/import"]');
            if (!target) return;
            if (target instanceof HTMLLabelElement && target.control?.getAttribute("type") !== "file") return;
            event.preventDefault();
            event.stopPropagation();
            promptGuestLogin("登录或注册后即可上传文件到你的账户。");
          }}
          onDropCapture={event => {
            if (guest && event.dataTransfer.files.length) {
              event.preventDefault();
              event.stopPropagation();
              promptGuestLogin("登录或注册后即可上传文件到你的账户。");
            }
          }}>
          <div className="mx-auto w-full max-w-[1540px]">
            <Suspense fallback={<BrandLoader label="正在翻到这一页…" />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
      <MobileNav moreOpen={moreOpen} onOpenMore={() => setMoreOpen(true)} onCloseMore={() => setMoreOpen(false)} />
      {guest && <GuestDialog />}
      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
