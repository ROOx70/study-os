import { useEffect, useState } from "react";
import type { FishState } from "../../lib/fish-api";
import "./fish.css";

export type Motion = "idle" | "swim" | "happy" | "eat" | "sleep" | "play";

export function FishCorner({ state, motion = "idle", compact = false }: {
  state: FishState; motion?: Motion; compact?: boolean;
}) {
  const [hidden, setHidden] = useState(document.hidden);
  useEffect(() => {
    const update = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  const { fish, equipment, items } = state;
  const symbol = (slot: string) => items.find(item => item.id === equipment[slot])?.preview ?? "";
  const eye = motion === "sleep" ? "-" : equipment.eyes ? "◎" : "o";
  const fin = equipment.tail ? "≪" : ">";
  const pattern = equipment.skin ? "|||" : ")))";
  const mouth = motion === "eat" ? "O" : ")";
  const art = [
    "       " + symbol("head"),
    "       _/\\_",
    "  \\  .´    `-.",
    "   " + fin + "{ " + pattern + "  " + eye + "  " + mouth,
    "  /  `-.__  .´",
    "         \\/",
  ].join("\n");
  const animate = fish.animation && !compact;
  return <div className={"tank " + fish.environment + (compact ? " compact" : "") + (hidden ? " paused" : "")}>
    <span className="tank-sky" aria-hidden>{symbol("sky")}</span>
    <span className="tank-floor" aria-hidden>{symbol("plant")}　{symbol("floor")}</span>
    <span className="tank-water" aria-hidden>{symbol("water")}</span>
    <div className={"fish-track " + (animate ? motion : "")}>
      <pre aria-label={fish.name} className={"fish-art " + (equipment.color ?? "")}>{art}</pre>
      {motion === "eat" && <span className="bubbles" aria-hidden>° ○ ·</span>}
      {motion === "sleep" && <span className="bubbles" aria-hidden>z Z</span>}
    </div>
  </div>;
}
