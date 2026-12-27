import { useEffect, useRef } from "react";
import type { Motion } from "./frames";

type Bubble = [delay: number, startHz: number, endHz: number, duration: number];
const cues: Record<Motion, Bubble[]> = {
  idle: [[0, 340, 690, 0.18]],
  play: [[0, 510, 850, 0.12], [0.13, 670, 950, 0.14]],
  spin: [[0, 390, 720, 0.25], [0.23, 720, 410, 0.24]],
  roll: [[0, 420, 1020, 0.25], [0.3, 540, 300, 0.2]],
  swim: [[0, 260, 530, 0.24], [0.2, 430, 770, 0.23]],
  sleep: [[0, 410, 220, 0.36]],
  eat: [[0, 680, 310, 0.13], [0.14, 520, 270, 0.12], [0.29, 390, 750, 0.2]],
  happy: [[0, 580, 840, 0.18]],
};

export function useFishSound(onBlocked: () => void) {
  const context = useRef<AudioContext | null>(null);
  const playing = useRef<GainNode | null>(null);

  function stop() {
    playing.current?.disconnect();
    playing.current = null;
  }

  useEffect(() => () => {
    stop();
    void context.current?.close().catch(() => undefined);
    context.current = null;
  }, []);

  // Call from the click itself, before awaiting a purchase or feeding request.
  function prepare() {
    try {
      const Audio = window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) throw new Error("Audio unavailable");
      const ctx = context.current ??= new Audio();
      if (ctx.state !== "running") void ctx.resume().catch(onBlocked);
    } catch {
      onBlocked();
    }
  }

  function play(motion: Motion) {
    const ctx = context.current;
    if (!ctx) return;
    stop();
    const output = ctx.createGain();
    output.connect(ctx.destination);
    playing.current = output;
    const start = ctx.currentTime + 0.01;
    const bubbles = cues[motion];
    for (const [i, [delay, startHz, endHz, duration]] of bubbles.entries()) {
      const at = start + delay;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.frequency.setValueAtTime(startHz, at);
      oscillator.frequency.exponentialRampToValueAtTime(endHz, at + duration);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.19, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      oscillator.connect(gain).connect(output);
      oscillator.start(at);
      oscillator.stop(at + duration);
      oscillator.onended = () => {
        gain.disconnect();
        if (i === bubbles.length - 1 && playing.current === output) stop();
      };
    }
    if (ctx.state !== "running") {
      window.setTimeout(() => {
        if (playing.current === output && ctx.state !== "running") {
          stop();
          onBlocked();
        }
      }, 350);
    }
  }
  return { prepare, play, stop };
}
