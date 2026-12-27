// Browser adaptation of OpenGhost's boids.py and boids_finger_tracking.py.
// Copyright (c) 2025 Alexander Chin. See OpenGhost.LICENSE.txt.
import type { FishState } from "../../lib/fish-api";

export type Motion = "idle" | "swim" | "happy" | "eat" | "sleep" | "play";
export type Point = { x: number; y: number };
type Dot = Point & { vx: number; vy: number };

const count = 100;
const sight = 50;
const spacing = 20;
const maxSpeed = 10;
const dotSize = 10;
const colors = 32;

function palette(tint?: string) {
  return Array.from({ length: colors }, (_, i) => {
    const speed = i / (colors - 1);
    const red = Math.round(255 * Math.min(1, speed * 2));
    const green = Math.round(255 * Math.min(1, 2 - speed * 2));
    const color = tint === "mint" ? "91,255,206" : tint === "coral" ? "255,112,105" :
      tint === "gold" ? "255,190,60" : red + "," + green + ",0";
    const light = document.createElement("canvas");
    light.width = light.height = 64;
    const ctx = light.getContext("2d")!;
    const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, "rgb(" + color + ")");
    glow.addColorStop(0.29, "rgb(" + color + ")");
    glow.addColorStop(0.34, "rgba(" + color + ",.52)");
    glow.addColorStop(0.55, "rgba(" + color + ",.15)");
    glow.addColorStop(1, "rgba(" + color + ",0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 64, 64);
    return light;
  });
}

export function createSchool() {
  const dots: Dot[] = Array.from({ length: count }, (_, i) => {
    const angle = i * 2.4;
    const radius = Math.sqrt(i / count);
    return {
      x: Math.cos(angle) * radius * 255,
      y: Math.sin(angle) * radius * 190,
      vx: Math.random() * 6 - 3,
      vy: Math.random() * 6 - 3,
    };
  });
  const velocities = new Float32Array(count * 2);
  let tick = 0;
  let halfWidth = 360;
  let halfHeight = 360;
  let tint: string | undefined;
  let lights = palette();

  function advance(motion: Motion, pointer: Point | null) {
    tick += 1;
    const fast = motion === "swim" || motion === "play" || motion === "happy";
    const limit = motion === "sleep" ? 1.1 : fast ? maxSpeed : 7.6;
    const target = pointer ?? (motion === "eat" ? { x: 0, y: -halfHeight * 0.32 } :
      motion === "swim" ? { x: Math.cos(tick / 26) * halfWidth * 0.52, y: Math.sin(tick / 26) * halfHeight * 0.48 } : null);

    // Read the previous frame for every neighbor before updating positions.
    for (let i = 0; i < count; i++) {
      const dot = dots[i]!;
      let vx = dot.vx, vy = dot.vy;
      let neighbors = 0, dx = 0, dy = 0, alignX = 0, alignY = 0;
      const avoid = target ? 0.015 : 0.23;
      for (const other of dots) {
        const x = other.x - dot.x, y = other.y - dot.y;
        const d2 = x * x + y * y;
        if (d2 === 0 || d2 >= sight * sight) continue;
        if (d2 < spacing * spacing) {
          vx -= x * avoid;
          vy -= y * avoid;
        }
        neighbors++;
        dx += x;
        dy += y;
        alignX += other.vx;
        alignY += other.vy;
      }
      if (neighbors) {
        vx += dx / neighbors * 0.01 + (alignX / neighbors - dot.vx) * 0.2;
        vy += dy / neighbors * 0.01 + (alignY / neighbors - dot.vy) * 0.2;
      }
      if (target) {
        const x = target.x - dot.x, y = target.y - dot.y;
        const force = x * x + y * y < 2500 ? -0.05 : 0.05;
        vx += force * x;
        vy += force * y;
      } else if (motion === "play" || motion === "happy") {
        const sign = motion === "play" ? -1 : 1;
        vx -= sign * dot.y * 0.009;
        vy += sign * dot.x * 0.009;
      } else if (motion === "sleep") {
        vx = vx * 0.83 - dot.x * 0.006;
        vy = vy * 0.83 - (dot.y - halfHeight * 0.35) * 0.006;
      } else {
        vx += Math.sin(tick * 0.024 + i) * 0.22;
        vy += Math.cos(tick * 0.018 + i) * 0.22;
      }
      // Turn gradually near the edges, with extra room for the leader's accessories.
      const edgeX = halfWidth - Math.min(200, halfWidth * 0.43);
      const edgeY = halfHeight - Math.min(200, halfHeight * 0.43);
      if (Math.abs(dot.x) > edgeX) vx -= Math.sign(dot.x) * 1.1;
      if (Math.abs(dot.y) > edgeY) vy -= Math.sign(dot.y) * 1.1;
      const scale = Math.min(1, limit / Math.max(0.001, Math.hypot(vx, vy)));
      velocities[2 * i] = vx * scale;
      velocities[2 * i + 1] = vy * scale;
    }
    for (let i = 0; i < count; i++) {
      const dot = dots[i]!;
      dot.vx = velocities[2 * i]!;
      dot.vy = velocities[2 * i + 1]!;
      dot.x = Math.max(-halfWidth + 40, Math.min(halfWidth - 40, dot.x + dot.vx));
      dot.y = Math.max(-halfHeight + 40, Math.min(halfHeight - 40, dot.y + dot.vy));
    }
  }

  function draw(ctx: CanvasRenderingContext2D, state: FishState, compact: boolean, motion: Motion) {
    const { width, height } = ctx.canvas;
    const scale = Math.min(width, height) / 720;
    halfWidth = width / scale / 2;
    halfHeight = height / scale / 2;
    ctx.setTransform(scale, 0, 0, scale, width / 2, height / 2);
    ctx.clearRect(-halfWidth, -halfHeight, 2 * halfWidth, 2 * halfHeight);
    const equipment = state.equipment;
    if (tint !== equipment.color) {
      tint = equipment.color;
      lights = palette(tint);
    }
    ctx.globalCompositeOperation = "lighter";
    for (let i = count - 1; i >= 0; i--) {
      const dot = dots[i]!;
      const speed = Math.hypot(dot.vx, dot.vy) / maxSpeed;
      const image = lights[Math.min(colors - 1, Math.round(speed * (colors - 1)))]!;
      const size = compact ? 17 : dotSize;
      const radius = size * 1.6;
      ctx.drawImage(image, dot.x - radius, dot.y - radius, 2 * radius, 2 * radius);
    }
    ctx.globalCompositeOperation = "source-over";
    if (compact) return;
    const leader = dots[0]!;
    const { x, y } = leader;
    const accessory = state.items.find(item => item.id === equipment.head);
    ctx.fillStyle = "#ebfff6";
    ctx.strokeStyle = "#ebfff6";
    ctx.lineWidth = 2.5;
    ctx.textAlign = "center";
    ctx.font = "32px sans-serif";
    if (accessory) ctx.fillText(accessory.preview, x, y - 15);
    if (equipment.eyes) ctx.fillText("◎", x, y + 10);
    if (equipment.skin) {
      for (const offset of [-7, 0, 7]) ctx.fillRect(x + offset, y - 8, 2, 16);
    }
    if (equipment.tail) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(leader.vy, leader.vx));
      ctx.fillText("≪", -24, 9);
      ctx.restore();
    }
    if (motion === "sleep") ctx.fillText("z Z", x + 26, y - 27);
    if (motion === "eat") {
      ctx.fillStyle = "#ffdd7c";
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(16 * (i - 2), -halfHeight * 0.32 + Math.sin(tick / 6 + i) * 8, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  return { advance, draw };
}
