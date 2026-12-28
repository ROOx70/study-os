import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { guestPrompt } from "../lib/guest";
import { IconButton } from "../components/ui/Button";

const LoginPage = lazy(() => import("../pages/auth/LoginPage").then(module => ({ default: module.LoginPage })));
const RegisterPage = lazy(() => import("../pages/auth/RegisterPage").then(module => ({ default: module.RegisterPage })));

export function GuestDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [register, setRegister] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    function open(event: Event) {
      if (!dialog.current?.open) dialog.current?.showModal();
      setReason((event as CustomEvent<string>).detail);
      setRegister(false);
    }
    window.addEventListener(guestPrompt, open);
    return () => window.removeEventListener(guestPrompt, open);
  }, []);
  useEffect(() => { dialog.current?.close(); }, [pathname]);

  return <dialog ref={dialog} aria-label="登录或注册" onClose={() => setReason("")}
    className="m-auto max-h-[90dvh] w-[min(28rem,calc(100vw-2rem))] overflow-y-auto rounded-[20px] border border-line bg-paper p-5 text-ink shadow-xl backdrop:bg-black/40 sm:p-7"
    onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
    {reason && <div>
      <div className="mb-4 flex items-start gap-3">
        <p className="flex-1 text-sm leading-6 text-muted">{reason}</p>
        <IconButton label="关闭" onClick={() => dialog.current?.close()}><X className="size-5" /></IconButton>
      </div>
      <div className="mb-5 flex gap-5 border-b border-line">
        {["登录", "注册"].map((name, i) => <button key={name} type="button" aria-pressed={register === Boolean(i)}
          className={"pb-2 text-sm font-semibold " + (register === Boolean(i) ? "border-b-2 border-accent text-accent" : "text-muted")}
          onClick={() => setRegister(Boolean(i))}>{name}</button>)}
      </div>
      <Suspense fallback={<p>正在打开表单…</p>}>
        {register ? <RegisterPage embedded /> : <LoginPage embedded />}
      </Suspense>
    </div>}
  </dialog>;
}
