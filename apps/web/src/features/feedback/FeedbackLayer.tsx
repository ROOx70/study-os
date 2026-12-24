import { useMemo, type CSSProperties } from "react";

export type CelebrationLevel = "small" | "medium" | "large";

export type BurstEffect = {
  id: number;
  kind: "burst";
  level: CelebrationLevel;
  combo: number;
  particleCount: number;
  emojiCount: number;
  seed: number;
  durationMs: number;
};

export type WrongEffect = {
  id: number;
  kind: "wrong";
  seed: number;
  durationMs: number;
};

export type ShakeEffect = {
  id: number;
  kind: "shake";
  seed: number;
  durationMs: number;
};

export type FeedbackEffect = BurstEffect | WrongEffect | ShakeEffect;

type Origin = { x: number; y: number };

type RadialParticle = {
  key: string;
  shape: "dot" | "spark";
  x: number;
  y: number;
  dx: number;
  dy: number;
  gravity: number;
  size: number;
  delay: number;
  duration: number;
  spin: number;
  color: string;
  peak: number;
};

type ConfettiParticle = {
  key: string;
  x: number;
  drift: number;
  width: number;
  height: number;
  delay: number;
  duration: number;
  spin: number;
  color: string;
};

type EmojiSpec = {
  key: string;
  emoji: string;
  x: number;
  y: number;
  size: number;
  rise: number;
  drift: number;
  delay: number;
  duration: number;
  spin: number;
};

type Scene = {
  radials: RadialParticle[];
  confetti: ConfettiParticle[];
  emojis: EmojiSpec[];
};

const PARTICLE_COLORS = ["#e86f38", "#f2b84b", "#5ba68c", "#efce75", "#d95829", "#8fcbb6", "#f7e4b4"] as const;
const EMOJI_POOL = ["✨", "🎉", "🌿", "⭐"] as const;

const BURST_ORIGINS: Record<CelebrationLevel, readonly Origin[]> = {
  small: [{ x: 50, y: 30 }],
  medium: [
    { x: 50, y: 29 },
    { x: 27, y: 36 },
    { x: 73, y: 36 },
  ],
  large: [
    { x: 16, y: 28 },
    { x: 39, y: 20 },
    { x: 63, y: 28 },
    { x: 84, y: 22 },
    { x: 27, y: 56 },
    { x: 73, y: 58 },
    { x: 50, y: 43 },
  ],
};

function cssVars(values: Record<string, string | number>): CSSProperties {
  return values as unknown as CSSProperties;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Small deterministic PRNG so a burst does not jump when React re-renders it. */
function createRng(seed: number): () => number {
  let state = seed >>> 0 || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: readonly [T, ...T[]], rng: () => number): T {
  return items[Math.floor(rng() * items.length)] ?? items[0];
}

function buildScene(effect: BurstEffect): Scene {
  const rng = createRng(effect.seed);
  const total = effect.particleCount;
  const confettiRatio = effect.level === "medium" ? 0.14 : effect.level === "large" ? 0.24 : 0;
  const confettiCount = Math.min(total, Math.round(total * confettiRatio));
  const radialCount = Math.max(0, total - confettiCount);
  const origins = BURST_ORIGINS[effect.level];
  const radials: RadialParticle[] = [];
  const confetti: ConfettiParticle[] = [];
  const emojis: EmojiSpec[] = [];

  const [minRadius, maxRadius] =
    effect.level === "small" ? [44, 118] : effect.level === "medium" ? [78, 250] : [66, 310];

  for (let index = 0; index < radialCount; index += 1) {
    const origin = origins[index % origins.length] ?? { x: 50, y: 30 };
    // Spread angles evenly but jitter them so each cluster reads as a round firework.
    const angle = (Math.PI * 2 * index) / Math.max(1, radialCount) + (rng() - 0.5) * 0.95;
    const radius = minRadius + (maxRadius - minRadius) * Math.sqrt(0.25 + rng() * 0.75);
    const delay = Math.round(rng() * (effect.level === "large" ? 260 : effect.level === "medium" ? 170 : 70));
    const available = Math.max(320, effect.durationMs - delay - 70);
    const isSpark = rng() < (effect.level === "large" ? 0.42 : 0.32);
    radials.push({
      key: `r-${index}`,
      shape: isSpark ? "spark" : "dot",
      x: clampNumber(origin.x + (rng() - 0.5) * 6, 2, 98),
      y: clampNumber(origin.y + (rng() - 0.5) * 6, 4, 96),
      dx: Math.cos(angle) * radius,
      dy: Math.sin(angle) * radius * 0.86,
      gravity: (effect.level === "large" ? 30 : 16) + rng() * 26,
      size: (effect.level === "small" ? 4.5 : 4) + rng() * (effect.level === "small" ? 4 : 6),
      delay,
      duration: Math.min(available, Math.round(560 + rng() * 430)),
      spin: (rng() > 0.5 ? 1 : -1) * (120 + rng() * 260),
      color: pick(PARTICLE_COLORS, rng),
      peak: 0.72 + rng() * 0.26,
    });
  }

  for (let index = 0; index < confettiCount; index += 1) {
    const delay = Math.round(rng() * effect.durationMs * 0.3);
    confetti.push({
      key: `c-${index}`,
      x: 4 + rng() * 92,
      drift: (rng() - 0.5) * (effect.level === "large" ? 190 : 110),
      width: 6 + rng() * 5,
      height: 11 + rng() * 9,
      delay,
      duration: Math.max(420, effect.durationMs - delay - 40),
      spin: (rng() > 0.5 ? 1 : -1) * (360 + rng() * 540),
      color: pick(PARTICLE_COLORS, rng),
    });
  }

  for (let index = 0; index < effect.emojiCount; index += 1) {
    const origin = origins[index % origins.length] ?? { x: 50, y: 30 };
    const x =
      effect.level === "large"
        ? 8 + rng() * 84
        : origin.x + (rng() - 0.5) * (effect.level === "medium" ? 34 : 12);
    const y =
      effect.level === "large"
        ? 22 + rng() * 54
        : origin.y + (rng() - 0.5) * (effect.level === "medium" ? 15 : 12);
    const delay = Math.round(rng() * (effect.level === "large" ? 330 : effect.level === "medium" ? 210 : 60));
    emojis.push({
      key: `e-${index}`,
      emoji: pick(EMOJI_POOL, rng),
      x: clampNumber(x, 4, 96),
      y: clampNumber(y, 10, 86),
      size: 18 + rng() * (effect.level === "large" ? 18 : effect.level === "medium" ? 12 : 6),
      rise: 46 + rng() * 70,
      drift: (rng() - 0.5) * 44,
      delay,
      duration: Math.max(420, effect.durationMs - delay - 50),
      spin: (rng() - 0.5) * 44,
    });
  }

  return { radials, confetti, emojis };
}

function Burst({ effect }: { effect: BurstEffect }) {
  const scene = useMemo(() => buildScene(effect), [effect]);
  const showBadge = effect.combo > 0 && effect.level !== "small";

  return (
    <div
      className={`feedback-burst feedback-burst--${effect.level}`}
      data-effect="burst"
      data-level={effect.level}
      data-particles={effect.particleCount}
      data-emojis={effect.emojiCount}
    >
      {effect.level === "large" && effect.particleCount > 0 ? (
        <span
          className="feedback-glow"
          style={cssVars({ "--fb-glow-dur": `${Math.max(760, effect.durationMs - 180)}ms` })}
        />
      ) : null}

      {scene.radials.map((particle) => (
        <span
          key={particle.key}
          className={`feedback-particle feedback-particle--${particle.shape}`}
          style={cssVars({
            "--fb-x": `${particle.x.toFixed(2)}%`,
            "--fb-y": `${particle.y.toFixed(2)}%`,
            "--fb-dx": `${particle.dx.toFixed(1)}px`,
            "--fb-dy": `${particle.dy.toFixed(1)}px`,
            "--fb-gravity": `${particle.gravity.toFixed(1)}px`,
            "--fb-size": `${particle.size.toFixed(1)}px`,
            "--fb-delay": `${particle.delay}ms`,
            "--fb-dur": `${particle.duration}ms`,
            "--fb-spin": `${particle.spin.toFixed(0)}deg`,
            "--fb-color": particle.color,
            "--fb-peak": particle.peak.toFixed(2),
          })}
        />
      ))}

      {scene.confetti.map((piece) => (
        <span
          key={piece.key}
          className="feedback-particle feedback-particle--confetti"
          style={cssVars({
            "--fb-x": `${piece.x.toFixed(2)}%`,
            "--fb-w": `${piece.width.toFixed(1)}px`,
            "--fb-h": `${piece.height.toFixed(1)}px`,
            "--fb-drift": `${piece.drift.toFixed(1)}px`,
            "--fb-delay": `${piece.delay}ms`,
            "--fb-dur": `${piece.duration}ms`,
            "--fb-spin": `${piece.spin.toFixed(0)}deg`,
            "--fb-color": piece.color,
          })}
        />
      ))}

      {scene.emojis.map((emoji) => (
        <span
          key={emoji.key}
          className="feedback-emoji"
          style={cssVars({
            "--fb-x": `${emoji.x.toFixed(2)}%`,
            "--fb-y": `${emoji.y.toFixed(2)}%`,
            "--fb-size": `${emoji.size.toFixed(0)}px`,
            "--fb-rise": `${emoji.rise.toFixed(1)}px`,
            "--fb-drift": `${emoji.drift.toFixed(1)}px`,
            "--fb-delay": `${emoji.delay}ms`,
            "--fb-dur": `${emoji.duration}ms`,
            "--fb-spin": `${emoji.spin.toFixed(0)}deg`,
          })}
        >
          {emoji.emoji}
        </span>
      ))}

      {showBadge ? (
        <span
          className={`feedback-combo feedback-combo--${effect.level}`}
          style={cssVars({ "--fb-combo-dur": `${Math.max(560, effect.durationMs - 180)}ms` })}
        >
          连击 ×{effect.combo}
        </span>
      ) : null}
    </div>
  );
}

function WrongFeedback({ effect }: { effect: WrongEffect }) {
  const dots = useMemo(() => {
    const rng = createRng(effect.seed);
    return Array.from({ length: 3 }, (_, index) => ({
      key: `d-${index}`,
      x: 50 + (rng() - 0.5) * 7,
      y: 34 + (rng() - 0.5) * 5,
      dx: (rng() - 0.5) * 62,
      dy: 14 + rng() * 26,
      delay: Math.round(rng() * 90),
      duration: 420 + Math.round(rng() * 170),
    }));
  }, [effect.seed]);

  return (
    <div className="feedback-wrong" data-effect="wrong">
      <span className="feedback-wrong-ring" />
      {dots.map((dot) => (
        <span
          key={dot.key}
          className="feedback-wrong-dot"
          style={cssVars({
            "--fb-x": `${dot.x.toFixed(2)}%`,
            "--fb-y": `${dot.y.toFixed(2)}%`,
            "--fb-dx": `${dot.dx.toFixed(1)}px`,
            "--fb-dy": `${dot.dy.toFixed(1)}px`,
            "--fb-delay": `${dot.delay}ms`,
            "--fb-dur": `${dot.duration}ms`,
          })}
        />
      ))}
    </div>
  );
}

/**
 * Fixed, non-interactive overlay. The provider owns the queue and unmounts effects with timers; this component is
 * purely presentational and never intercepts pointer input.
 */
export function FeedbackLayer({ effects }: { effects: readonly FeedbackEffect[] }) {
  return (
    <div
      className="feedback-layer pointer-events-none fixed inset-0 z-[70]"
      aria-hidden="true"
      data-testid="feedback-layer"
    >
      {effects.map((effect) => {
        if (effect.kind === "burst") return <Burst key={effect.id} effect={effect} />;
        if (effect.kind === "wrong") return <WrongFeedback key={effect.id} effect={effect} />;
        return <div key={effect.id} className="feedback-shake" data-effect="shake" />;
      })}
    </div>
  );
}
