/**
 * The Turntable layout's mechanics, pure: deck geometry (in deck units, the SVG viewBox), where the tonearm points so
 * its needle sits in the groove that matches the song's progress, and the platter's spin-up and run-down.
 */

/** Deck units: the plinth is 1200 × 1000; everything else is laid out in them (CSS mirrors it in percent). */
export const DECK = { w: 1200, h: 1000 } as const;
/** Platter center and radius. */
export const CENTER = { x: 504, y: 500 } as const;
export const PLATTER_R = 420;
export const RECORD_R = PLATTER_R * 0.97;
/** The playable area: the lead-in groove and the last groove before the run-out. */
export const GROOVE_OUT = PLATTER_R * 0.95;
export const GROOVE_IN = PLATTER_R * 0.47;
export const LABEL_R = PLATTER_R * 0.33;
/** Tonearm pivot and effective length (pivot to needle). */
export const PIVOT = { x: 1062, y: 200 } as const;
export const ARM_LENGTH = 600;
/** Parked: pointing down, the needle clear of the record's right edge. Degrees, SVG orientation (y down). */
export const ARM_REST = 85;

const DEG = 180 / Math.PI;

/** The arm angle (degrees) that puts the needle `r` deck units from the spindle, on the side towards the arm. */
export function armAngleFor(r: number): number {
  const dx = CENTER.x - PIVOT.x;
  const dy = CENTER.y - PIVOT.y;
  const d = Math.hypot(dx, dy);
  const cos = (ARM_LENGTH ** 2 + d ** 2 - r ** 2) / (2 * ARM_LENGTH * d);
  const alpha = Math.acos(Math.min(1, Math.max(-1, cos))) * DEG;
  return Math.atan2(dy, dx) * DEG - alpha;
}

/** Where the needle is for an arm angle (for tests and the needle's shadow). */
export function needleAt(angle: number): { x: number; y: number } {
  const a = angle / DEG;
  return { x: PIVOT.x + ARM_LENGTH * Math.cos(a), y: PIVOT.y + ARM_LENGTH * Math.sin(a) };
}

/**
 * The arm's target: parked without a song (or once it ended), else on the groove for `progress` (0–1, the outer
 * groove while it isn't known yet). A paused song keeps the arm where it is, as on a real deck.
 */
export function armTarget(s: { hasTrack: boolean; ended: boolean; progress: number | null }): number {
  if (!s.hasTrack || s.ended) return ARM_REST;
  const p = s.progress === null || !Number.isFinite(s.progress) ? 0 : Math.min(1, Math.max(0, s.progress));
  return armAngleFor(GROOVE_OUT - p * (GROOVE_OUT - GROOVE_IN));
}

/** 33⅓ rpm in degrees per second. */
export const SPEED = (100 / 3) * 6;
/** Time constants: a direct-drive motor gets up to speed quickly; the platter's mass runs down slowly. */
const SPIN_UP = 0.16;
const RUN_DOWN = 0.75;

/** The platter's angular velocity after `dt` seconds, motor on or off; exactly 0 once it's (nearly) stopped. */
export function stepSpin(velocity: number, motorOn: boolean, dt: number): number {
  const target = motorOn ? SPEED : 0;
  const tau = motorOn ? SPIN_UP : RUN_DOWN;
  const v = target + (velocity - target) * Math.exp(-dt / tau);
  if (!motorOn && v < 1.5) return 0;
  if (motorOn && SPEED - v < 1) return SPEED;
  return v;
}

/**
 * The grooves as rings, outside in: radius and how much light each catches. Fine grooves vary a little; the gaps
 * between tracks (`gaps`, evenly spread, like an album side) are smooth, so they shine as brighter bands.
 */
export function grooveRings(gaps: number, step = 1.6): { r: number; light: number }[] {
  const out: { r: number; light: number }[] = [];
  const bands = Array.from({ length: gaps }, (_, i) => GROOVE_OUT - ((i + 1) / (gaps + 1)) * (GROOVE_OUT - GROOVE_IN));
  for (let r = GROOVE_OUT, i = 0; r > GROOVE_IN; r -= step, i++) {
    const gap = bands.some((b) => Math.abs(b - r) < 2.4);
    // A deterministic shimmer (no Math.random: the same record looks the same on every redraw).
    const shimmer = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
    out.push({ r, light: gap ? 0.16 : 0.035 + shimmer * 0.035 });
  }
  return out;
}
