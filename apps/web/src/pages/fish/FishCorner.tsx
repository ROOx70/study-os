import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { FishState } from "../../lib/fish-api";
import { createSchool, type Motion, type Point } from "./school";
import "./fish.css";

export type { Motion } from "./school";

export function FishCorner({ state, motion = "idle", compact = false }: {
  state: FishState; motion?: Motion; compact?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const school = useRef<ReturnType<typeof createSchool> | null>(null);
  const pointer = useRef<Point | null>(null);
  const [paused, setPaused] = useState(document.hidden);
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const animate = state.fish.animation && !compact && !reduced && !paused;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const visibility = () => setPaused(document.hidden);
    const preference = () => setReduced(query.matches);
    query.addEventListener("change", preference);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      query.removeEventListener("change", preference);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  useEffect(() => {
    const surface = canvas.current!;
    const ctx = surface.getContext("2d");
    if (!ctx) return;
    const group = school.current ??= createSchool();
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      surface.width = Math.max(1, Math.round(surface.clientWidth * ratio));
      surface.height = Math.max(1, Math.round(surface.clientHeight * ratio));
      group.draw(ctx, state, compact, motion);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    resize();
    let id = 0;
    let last = 0;
    function frame(now: number) {
      if (now - last >= 1000 / 30) {
        group.advance(motion, motion === "sleep" ? null : pointer.current);
        group.draw(ctx!, state, compact, motion);
        last = now;
      }
      id = requestAnimationFrame(frame);
    }
    if (animate) id = requestAnimationFrame(frame);
    else pointer.current = null;
    return () => {
      observer.disconnect();
      cancelAnimationFrame(id);
    };
  }, [state, compact, motion, animate]);

  function guide(event: PointerEvent<HTMLCanvasElement>) {
    if (!animate || motion === "sleep") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const scale = 720 / Math.min(bounds.width, bounds.height);
    pointer.current = {
      x: (event.clientX - bounds.left - bounds.width / 2) * scale,
      y: (event.clientY - bounds.top - bounds.height / 2) * scale,
    };
  }
  const release = () => { pointer.current = null; };
  const symbol = (slot: string) => state.items.find(item => item.id === state.equipment[slot])?.preview ?? "";
  return <div className={"tank " + state.fish.environment + (compact ? " compact" : "") + (paused ? " paused" : "")}>
    <canvas className={"fish-art fish-track " + (animate ? motion : "")} ref={canvas}
      role="img" aria-label={state.fish.name + " · 光点鱼群"}
      onPointerMove={guide} onPointerDown={event => {
        if (animate && event.pointerType !== "mouse") event.currentTarget.setPointerCapture(event.pointerId);
        guide(event);
      }}
      onPointerLeave={release} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release} />
    {!compact && <>
      <span className="tank-sky" aria-hidden>{symbol("sky")}</span>
      <span className="tank-floor" aria-hidden>{symbol("plant")}　{symbol("floor")}</span>
      <span className="tank-water" aria-hidden>{symbol("water")}</span>
    </>}
  </div>;
}
