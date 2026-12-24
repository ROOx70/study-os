import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/cn";
import { IconButton } from "./Button";

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  size = "md",
  footer,
  showClose = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  size?: "md" | "lg" | "xl";
  footer?: ReactNode;
  showClose?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn(
        "fixed inset-0 m-auto w-[calc(100%-2rem)] overflow-hidden rounded-[24px] border border-line bg-surface p-0 text-ink shadow-[0_36px_90px_-24px_rgba(5,15,11,0.55)]",
        size === "md" && "max-w-lg",
        size === "lg" && "max-w-2xl",
        size === "xl" && "max-w-4xl",
      )}
    >
      <div className="flex max-h-[min(88vh,54rem)] flex-col">
        <header className="flex items-start justify-between gap-5 border-b border-line px-5 py-5 sm:px-6">
          <div>
            <h2 id={titleId} className="font-serif text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1.5 max-w-lg text-[0.78rem] leading-6 text-muted">
                {description}
              </p>
            ) : null}
          </div>
          {showClose ? (
            <IconButton label="关闭弹窗" onClick={onClose} className="-mr-1 -mt-1">
              <X className="size-4" aria-hidden="true" />
            </IconButton>
          ) : null}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer ? (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-paper/60 px-5 py-4 sm:px-6">
            {footer}
          </footer>
        ) : null}
      </div>
    </dialog>,
    document.body,
  );
}
