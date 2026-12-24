import { cn } from "../../lib/cn";

const avatarTones = [
  { background: "#dce8e1", color: "#174238" },
  { background: "#f0dfd4", color: "#883819" },
  { background: "#ebe4ca", color: "#4e4c2f" },
  { background: "#dbe4e4", color: "#2b4c53" },
  { background: "#eadfdd", color: "#753f49" },
] as const;

function getTone(name: string) {
  let hash = 0;
  for (const character of name) hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
  return avatarTones[hash % avatarTones.length] ?? avatarTones[0];
}

export function getInitial(name: string) {
  const trimmed = name.trim();
  if (!trimmed) return "学";
  return Array.from(trimmed)[0] ?? "学";
}

export function Avatar({
  name,
  src,
  className,
  alt,
}: {
  name: string;
  src?: string | null;
  className?: string;
  alt?: string;
}) {
  const tone = getTone(name || "学习者");
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[30%] font-serif font-semibold leading-none",
        className,
      )}
      style={src ? undefined : { backgroundColor: tone.background, color: tone.color }}
      role="img"
      aria-label={alt ?? `${name.trim() || "学习者"}的头像`}
    >
      {src ? (
        <img src={src} alt={alt ?? `${name.trim() || "学习者"}的头像`} className="size-full object-cover" draggable={false} />
      ) : (
        <span aria-hidden="true">{getInitial(name)}</span>
      )}
    </span>
  );
}
