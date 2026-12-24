import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "accent";
export type ButtonSize = "sm" | "md" | "lg";

export function buttonStyles({
  variant = "primary",
  size = "md",
  full = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  full?: boolean;
  className?: string;
} = {}) {
  return cn(
    "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-[10px] font-semibold tracking-[0.01em] transition-colors duration-200 disabled:pointer-events-none disabled:opacity-45",
    variant === "primary" && "bg-primary text-on-primary hover:bg-primary-hover",
    variant === "secondary" && "border border-line-strong bg-transparent text-ink hover:bg-ink/[0.055]",
    variant === "ghost" && "text-ink-soft hover:bg-ink/[0.06]",
    variant === "accent" && "bg-accent text-on-accent hover:bg-accent-strong",
    size === "sm" && "h-9 px-3 text-[0.78rem]",
    size === "md" && "h-11 px-4 text-[0.84rem]",
    size === "lg" && "h-12 px-5 text-[0.9rem]",
    full && "w-full",
    className,
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  full?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, full, type = "button", ...props },
  ref,
) {
  return <button ref={ref} type={type} className={buttonStyles({ variant, size, full, className })} {...props} />;
});

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  tone?: "default" | "rail";
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { className, label, tone = "default", type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-grid size-10 shrink-0 place-items-center rounded-full transition-colors duration-200 disabled:pointer-events-none disabled:opacity-40",
        tone === "default" && "text-ink-soft hover:bg-ink/[0.065] hover:text-ink",
        tone === "rail" && "text-rail-muted hover:bg-rail-raised hover:text-rail-ink",
        className,
      )}
      {...props}
    />
  );
});
