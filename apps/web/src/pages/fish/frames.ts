export type Motion = "idle" | "swim" | "happy" | "eat" | "sleep" | "play" | "spin" | "roll";
type Pose = "side" | "up" | "down" | "blink" | "sleep" | "open" | "bite" | "smile" |
  "quarter" | "front" | "rearQuarter" | "rear" | "narrow";
type Frame = { pose: Pose; ms: number; left?: boolean; food?: string };

function frame(pose: Pose, ms: number, left = false, food?: string): Frame {
  return { pose, ms, left, food };
}

// A turn has distinct foreshortened, head-on and rear views. The return
// leg uses the opposite profile so the fish keeps turning in one direction.
const turn: Frame[] = [
  frame("side", 140), frame("up", 120), frame("quarter", 120),
  frame("narrow", 110), frame("front", 190), frame("narrow", 110, true),
  frame("quarter", 120, true), frame("down", 120, true), frame("side", 180, true),
  frame("up", 120, true), frame("rearQuarter", 130, true), frame("rear", 180),
  frame("rearQuarter", 130), frame("down", 120), frame("side", 180),
];

function paddle(left: boolean, ms: number) {
  return [frame("up", ms, left), frame("side", ms, left), frame("down", ms, left), frame("side", ms, left)];
}

export const clips: Record<Motion, Frame[]> = {
  idle: [
    frame("side", 850), frame("up", 340), frame("side", 420),
    frame("blink", 130), frame("side", 750), frame("down", 390), frame("side", 610),
  ],
  sleep: [frame("sleep", 1800)],
  spin: turn,
  roll: [frame("up", 160), ...paddle(false, 125), ...paddle(false, 125), frame("blink", 130), frame("smile", 240)],
  swim: [
    ...paddle(false, 170), ...paddle(false, 170),
    frame("quarter", 130), frame("front", 180), frame("quarter", 130, true),
    ...paddle(true, 155), ...paddle(true, 155), ...paddle(true, 155),
    frame("rearQuarter", 130, true), frame("rear", 180), frame("rearQuarter", 130),
    ...paddle(false, 155), ...paddle(false, 155),
  ],
  play: [
    frame("blink", 110), frame("quarter", 160), frame("front", 280),
    frame("smile", 240), ...paddle(false, 120), frame("smile", 360),
  ],
  happy: [frame("smile", 220), ...paddle(false, 90), frame("smile", 250), ...paddle(false, 90)],
  eat: [
    frame("side", 180, false, "   •"), frame("up", 150, false, "  •"),
    frame("open", 190, false, " •"), frame("open", 140, false, "•"),
    frame("bite", 160), frame("open", 125), frame("bite", 155),
    frame("blink", 145), frame("smile", 360),
  ],
};

export function drawFish(frame: Frame, equipment: Record<string, string>) {
  const { pose, left } = frame;
  const eye = pose === "sleep" || pose === "blink" ? "-" : pose === "smile" ? "^" : equipment.eyes ? "◎" : "o";
  const tail = equipment.tail ? "≪" : ">";
  const stripe = equipment.skin ? "|||" : ")))";
  const mouth = pose === "open" ? "O" : pose === "bite" ? ">" : ")";
  const top = "       _/\\_";
  const bottom = "         \\/";
  const profile = [
    top,
    "  \\  .´    `-.",
    "   " + tail + "{ " + stripe + "  " + eye + "  " + mouth,
    "  /  `-.__  .´",
    bottom,
  ];
  const views: Partial<Record<Pose, string[]>> = {
    up: [top, " \\   .´    `-.", "  " + tail + "-{ " + stripe + "  " + eye + "  )", "   / `-.__  .´", "        \\/"],
    down: [top, "   \\ .´    `-.", "  " + tail + "-{ " + stripe + "  " + eye + "  )", " /   `-.__  .´", "          \\/"],
    quarter: ["       /\\", "   \\ .´  `-.", "    " + tail + "{ " + eye + "  " + eye + " )", "   / `-. v .´", "        \\/"],
    narrow: ["       /\\", "     .´  `-.", "   <( " + eye + "  " + eye + " )", "     `-.v.´", "       \\/"],
    front: ["       /\\", "     .´  `-.", "   <( " + eye + "  " + eye + " )>", "     `-.w.´", "       \\/"],
    rearQuarter: ["       /\\", "    .´  `-.", "   ( " + stripe + " }<", "    `-.__.´", "       \\/"],
    rear: ["       /\\", "     .´  `-.", "    (  " + (equipment.tail ? "≪≫" : "><") + "  )", "     `-.__.´", "       \\/"],
  };
  const lines = views[pose] ?? profile;
  const mirror: Record<string, string> = {
    "(": ")", ")": "(", "<": ">", ">": "<", "{": "}", "}": "{",
    "/": "\\", "\\": "/", "≪": "≫", "´": "`", "`": "´",
  };
  return lines.map(line => {
    const padded = line.padEnd(17);
    return left ? [...padded].reverse().map(char => mirror[char] ?? char).join("") : padded;
  }).join("\n");
}
