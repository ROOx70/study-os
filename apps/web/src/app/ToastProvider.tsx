import { Check, CircleAlert, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type ToastTone = "success" | "info" | "warning";
type ToastState = { id: number; message: string; tone: ToastTone };
type ToastContextValue = { showToast: (message: string, tone?: ToastTone) => void };

const ToastContext = createContext<ToastContextValue | null>(null);

const toneStyles: Record<ToastTone, { icon: typeof Check; label: string }> = {
  success: { icon: Check, label: "已完成" },
  info: { icon: Info, label: "提示" },
  warning: { icon: CircleAlert, label: "注意" },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<number | null>(null);
  const idRef = useRef(0);

  const dismiss = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    setToast(null);
  }, []);

  const showToast = useCallback((message: string, tone: ToastTone = "info") => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    idRef.current += 1;
    setToast({ id: idRef.current, message, tone });
    timerRef.current = window.setTimeout(() => setToast(null), 3800);
  }, []);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
  }, []);

  const Icon = toast ? toneStyles[toast.tone].icon : Info;

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[80] flex justify-center px-4 lg:bottom-8 lg:justify-end lg:px-8"
      >
        {toast ? (
          <div
            key={toast.id}
            role="status"
            className="toast-enter pointer-events-auto flex max-w-md items-start gap-3 rounded-[14px] bg-primary px-4 py-3.5 text-on-primary shadow-2xl shadow-black/20"
          >
            <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-on-primary/15">
              <Icon className="size-3.5" aria-hidden="true" />
            </span>
            <p className="text-[0.84rem] leading-6">{toast.message}</p>
            <button
              type="button"
              onClick={dismiss}
              className="ml-1 mt-0.5 rounded-full p-1 opacity-70 transition hover:bg-white/10 hover:opacity-100"
              aria-label="关闭提示"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}
