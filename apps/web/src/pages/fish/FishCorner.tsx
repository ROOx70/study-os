import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { FishState } from "../../lib/fish-api";
import { clips, drawFish, type Motion } from "./frames";
import "./fish.css";

export type { Motion } from "./frames";

export function FishCorner({ state, motion = "idle", compact = false, onFinish }: {
  state: FishState;
  motion?: Motion;
  compact?: boolean;
  onFinish?: () => void;
}) {
  const [hidden, setHidden] = useState(document.hidden);
  const [reduced, setReduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [index, setIndex] = useState(0);
  const finish = useRef(onFinish);
  finish.current = onFinish;
  const animate = state.fish.animation && !compact && !reduced;
  const clip = clips[motion];
  const current = clip[index] ?? clip[0]!;
  const duration = clip.reduce((total, frame) => total + frame.ms, 0);

  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const visibility = () => setHidden(document.hidden);
    const preference = () => setReduced(query.matches);
    query.addEventListener("change", preference);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      query.removeEventListener("change", preference);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  useEffect(() => {
    if (hidden || compact) return;
    if (!animate) {
      if (motion !== "sleep" && motion !== "idle") finish.current?.();
      return;
    }
    const timer = window.setTimeout(() => {
      if (index + 1 < clip.length) setIndex(index + 1);
      else if (motion === "idle" || motion === "sleep") setIndex(0);
      else finish.current?.();
    }, current.ms);
    return () => window.clearTimeout(timer);
  }, [animate, hidden, compact, clip, current, index, motion]);

  const { fish, equipment, items } = state;
  const symbol = (slot: string) => items.find(item => item.id === equipment[slot])?.preview ?? "";
  const pose = animate ? current : (motion === "sleep" ? clips.sleep[0]! : clips.idle[0]!);
  return <div className={"tank " + fish.environment + (compact ? " compact" : "") + (hidden ? " paused" : "")}>
    <span className="tank-sky" aria-hidden>{symbol("sky")}</span>
    <span className="tank-floor" aria-hidden>{symbol("plant")}　{symbol("floor")}</span>
    <span className="tank-water" aria-hidden>{symbol("water")}</span>
    <div className={"fish-track " + (animate ? motion : "")} style={{ "--clip-time": duration + "ms" } as CSSProperties}>
      <div className={"fish-art " + (equipment.color ?? "")} role="img" aria-label={fish.name}>
        <span className="fish-hat" aria-hidden>{symbol("head")}</span>
        <pre aria-hidden>{drawFish(pose, equipment)}</pre>
        {pose.food && <span className="fish-food" aria-hidden>{pose.food}</span>}
        {motion === "sleep" && <span className="bubbles" aria-hidden>z Z</span>}
        {animate && motion === "eat" && <span className="bubbles" aria-hidden>° ○ ·</span>}
      </div>
    </div>
  </div>;
}
