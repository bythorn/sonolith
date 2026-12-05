import { useEffect, useRef, type CSSProperties } from "react";
import { hiResArt } from "../../api/art";
import PodcastSpeed from "../../components/PodcastSpeed";
import VolumeControl from "../../components/VolumeControl";
import { Spring, ticker } from "../../motion";
import { usePlayer } from "../../stores/player";
import { useProgress } from "../../stores/progress";
import { CloseNowPlaying, PlaybackStatus, SeekBar, TrackActions, TrackLinks, Transport, useCurrentTrack } from "./parts";
import {
  ARM_LENGTH, ARM_REST, armTarget, CENTER, DECK, GROOVE_IN, grooveRings, LABEL_R, PIVOT, PLATTER_R, RECORD_R, stepSpin,
} from "./turntable";

/** A box at deck units, as percent of the plinth (the canvases and CSS layers follow the SVG's geometry). */
const at = (cx: number, cy: number, r: number): CSSProperties => ({
  left: `${((cx - r) / DECK.w) * 100}%`,
  top: `${((cy - r) / DECK.h) * 100}%`,
  width: `${((2 * r) / DECK.w) * 100}%`,
  height: `${((2 * r) / DECK.h) * 100}%`,
});

/** Frames per second for the label while it turns (the visualizer's budget; WebKitGTK often renders in software). */
const FPS = 30;

/** Each song gets its own pressing: 3–7 tracks' worth of gaps in the grooves, from its id. */
function gapsFor(id: string | undefined): number {
  let h = 0;
  for (const c of id ?? "") h = (h * 31 + c.charCodeAt(0)) | 0;
  return 3 + (Math.abs(h) % 5);
}

const cssVar = (el: Element, name: string) => getComputedStyle(el).getPropertyValue(name).trim();

/** The record without its label: vinyl, grooves, run-out. Drawn once per size and song, it doesn't turn. */
function drawRecord(canvas: HTMLCanvasElement, scale: number, gaps: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const vinyl = cssVar(canvas, "--tt-vinyl");
  const edge = cssVar(canvas, "--tt-vinyl-edge");
  const groove = cssVar(canvas, "--tt-groove-rgb");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, RECORD_R * scale, RECORD_R * scale);
  // The disc, a touch lighter at the rim where the edge is rounded.
  const disc = ctx.createRadialGradient(0, 0, LABEL_R, 0, 0, RECORD_R);
  disc.addColorStop(0, vinyl);
  disc.addColorStop(0.92, vinyl);
  disc.addColorStop(1, edge);
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(0, 0, RECORD_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.1;
  for (const g of grooveRings(gaps)) {
    ctx.strokeStyle = `rgb(${groove} / ${g.light})`;
    ctx.beginPath();
    ctx.arc(0, 0, g.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Run-out: smooth vinyl down to the label, with the locked groove's single wide loop.
  ctx.strokeStyle = `rgb(${groove} / 0.08)`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, (GROOVE_IN + LABEL_R) / 2 + 6, 0, Math.PI * 2);
  ctx.stroke();
}

/** The label (the cover art, printed round), turned by `angle` degrees. */
function drawLabel(canvas: HTMLCanvasElement, scale: number, angle: number, art: HTMLImageElement | null) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const r = LABEL_R;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, r * scale, r * scale);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  if (art && art.complete && art.naturalWidth > 0) {
    // Cover-fit a square crop.
    const s = Math.min(art.naturalWidth, art.naturalHeight);
    ctx.drawImage(art, (art.naturalWidth - s) / 2, (art.naturalHeight - s) / 2, s, s, -r, -r, 2 * r, 2 * r);
  } else {
    ctx.fillStyle = cssVar(canvas, "--tt-label");
    ctx.fillRect(-r, -r, 2 * r, 2 * r);
  }
  ctx.restore();
  // Printed rim and a registration mark: they show the label turning even when the cover is one flat color.
  const ink = cssVar(canvas, "--tt-groove-rgb");
  ctx.strokeStyle = `rgb(${ink} / 0.35)`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, r - 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = `rgb(${ink} / 0.7)`;
  ctx.beginPath();
  ctx.arc(0, -(r - 16), 4, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * The deck: plinth, platter with strobe dots, the record (its grooves drawn once, the label turning on a small
 * canvas), a fixed light reflection over it, and the tonearm (SVG) that follows the song from the lead-in towards the
 * label. The platter spins up when a song plays and runs down when it's paused; the arm swings in on a slow spring
 * and parks when nothing is loaded. With animations off everything jumps to where it would be.
 */
function Deck() {
  const track = useCurrentTrack();
  const status = usePlayer((s) => s.status);
  const togglePlay = usePlayer((s) => s.togglePlay);
  const deck = useRef<HTMLDivElement>(null);
  const record = useRef<HTMLCanvasElement>(null);
  const label = useRef<HTMLCanvasElement>(null);
  const arm = useRef<SVGGElement>(null);
  const shadow = useRef<SVGGElement>(null);
  // Everything the frame loop reads, without re-rendering.
  const live = useRef({ angle: 0, velocity: 0, motor: false, scale: 1, art: null as HTMLImageElement | null, stop: null as null | (() => void), acc: 0 });
  const armSpring = useRef<Spring | null>(null);

  const motor = status === "playing" || status === "loading";
  const hasTrack = !!track;
  const art = hiResArt(track?.thumbnail, track?.id) ?? track?.thumbnail;
  const gaps = gapsFor(track?.id);

  // Sizes: canvases at device pixels for the plinth's current size.
  useEffect(() => {
    const el = deck.current!;
    const resize = () => {
      const k = (el.clientWidth / DECK.w) * (window.devicePixelRatio || 1);
      live.current.scale = k;
      for (const [c, r] of [[record.current!, RECORD_R], [label.current!, LABEL_R]] as const) {
        const px = Math.max(1, Math.round(2 * r * k));
        if (c.width !== px) c.width = c.height = px;
      }
      drawRecord(record.current!, k, gaps);
      drawLabel(label.current!, k, live.current.angle, live.current.art);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    return () => ro.disconnect();
  }, [gaps]);

  // The cover, loaded for the label.
  useEffect(() => {
    live.current.art = null;
    if (label.current) drawLabel(label.current, live.current.scale, live.current.angle, null);
    if (!art) return;
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.decoding = "async";
    img.onload = () => {
      live.current.art = img;
      if (label.current) drawLabel(label.current, live.current.scale, live.current.angle, img);
    };
    img.src = art;
    return () => {
      img.onload = null;
    };
  }, [art]);

  // The platter: one ticker while it turns (motor on or still running down), none while it stands still.
  useEffect(() => {
    const s = live.current;
    s.motor = motor;
    if (s.stop || (!motor && s.velocity === 0)) return;
    s.stop = ticker((dt) => {
      s.velocity = stepSpin(s.velocity, s.motor, dt);
      s.angle = (s.angle + s.velocity * dt) % 360;
      s.acc += dt;
      if (s.acc >= 1 / FPS || s.velocity === 0) {
        s.acc = 0;
        if (label.current) drawLabel(label.current, s.scale, s.angle, s.art);
      }
      if (s.velocity === 0 && !s.motor) {
        s.stop?.();
        s.stop = null;
      }
    });
  }, [motor]);
  // Unmount (and StrictMode's rehearsal of it): the next mount starts its own ticker.
  useEffect(() => () => {
    live.current.stop?.();
    live.current.stop = null;
  }, []);

  // The tonearm: a slow spring towards the groove for the song's progress (checked on the 1 Hz clock).
  useEffect(() => {
    const paint = (deg: number) => {
      arm.current?.setAttribute("transform", `translate(${PIVOT.x} ${PIVOT.y}) rotate(${deg})`);
      // Lifted while it travels: its shadow falls further away the faster it swings.
      const lift = Math.min(1, Math.abs(armSpring.current?.velocity ?? 0) / 40);
      shadow.current?.setAttribute("transform", `translate(${PIVOT.x + 10 + 16 * lift} ${PIVOT.y + 14 + 22 * lift}) rotate(${deg})`);
    };
    armSpring.current ??= new Spring(ARM_REST, { damping: 0.92, stiffness: 26 }, paint, { precision: 0.01 });
    paint(armSpring.current.value);
    const aim = () => {
      const { position, duration } = useProgress.getState();
      armSpring.current!.to(armTarget({ hasTrack, ended: false, progress: duration > 0 ? position / duration : null }));
    };
    aim();
    return useProgress.subscribe(aim);
  }, [hasTrack, track?.id]);
  useEffect(() => () => armSpring.current?.stop(), []);

  const needleTip = ARM_LENGTH;
  return (
    <div className="tt-wrap flex justify-center">
      <div ref={deck} className="tt-deck relative" data-on={motor ? "" : undefined}>
        <div className="tt-platter absolute rounded-full" style={at(CENTER.x, CENTER.y, PLATTER_R)} aria-hidden />
        <div className="tt-strobe absolute rounded-full" style={at(CENTER.x, CENTER.y, PLATTER_R)} aria-hidden />
        <canvas ref={record} className="tt-record absolute" style={at(CENTER.x, CENTER.y, RECORD_R)} aria-hidden />
        <button type="button" onClick={togglePlay} disabled={!hasTrack}
          className="tt-label-btn absolute rounded-full" style={at(CENTER.x, CENTER.y, LABEL_R)}
          aria-label={status === "playing" ? "Pause" : "Play"} title={status === "playing" ? "Pause" : "Play"}>
          <canvas ref={label} className="h-full w-full" aria-hidden />
        </button>
        <div className="tt-sheen pointer-events-none absolute rounded-full" style={at(CENTER.x, CENTER.y, RECORD_R)} aria-hidden />
        <div className="tt-spindle pointer-events-none absolute rounded-full" style={at(CENTER.x, CENTER.y, 9)} aria-hidden />

        <svg className="tt-arm pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${DECK.w} ${DECK.h}`} aria-hidden>
          {/* Arm rest, where the parked arm lies. */}
          <g transform={`translate(${PIVOT.x} ${PIVOT.y}) rotate(${ARM_REST})`}>
            <circle className="tt-post-shadow" cx={ARM_LENGTH * 0.58 + 5} cy={7} r={17} />
            <circle className="tt-metal-dark" cx={ARM_LENGTH * 0.58} cy={0} r={16} />
            <path className="tt-rubber" d={`M ${ARM_LENGTH * 0.58 - 11} -10 a 11 11 0 0 0 0 20 h 22 a 11 11 0 0 0 0 -20 z`} />
          </g>
          {/* Base plate under the pivot. */}
          <circle className="tt-metal-dark" cx={PIVOT.x} cy={PIVOT.y} r={78} />
          <circle className="tt-ring" cx={PIVOT.x} cy={PIVOT.y} r={62} fill="none" />
          <g ref={shadow} className="tt-arm-shadow">
            <line x1={-90} y1={0} x2={needleTip - 96} y2={0} strokeWidth={16} strokeLinecap="round" />
            <path d={`M ${needleTip - 112} -20 L ${needleTip + 6} -14 L ${needleTip + 6} 14 L ${needleTip - 112} 20 Z`} />
          </g>
          <g ref={arm}>
            {/* Counterweight behind the pivot. */}
            <rect className="tt-metal-dark" x={-168} y={-30} width={80} height={60} rx={12} />
            <rect className="tt-ring-fill" x={-150} y={-30} width={6} height={60} />
            <rect className="tt-ring-fill" x={-130} y={-30} width={6} height={60} />
            {/* Tube with a highlight along its top. */}
            <line className="tt-tube" x1={-88} y1={0} x2={needleTip - 96} y2={0} strokeWidth={13} strokeLinecap="round" />
            <line className="tt-tube-light" x1={-80} y1={-3} x2={needleTip - 104} y2={-3} strokeWidth={3} strokeLinecap="round" />
            {/* Gimbal over the pivot. */}
            <circle className="tt-metal" cx={0} cy={0} r={36} />
            <circle className="tt-metal-dark" cx={0} cy={0} r={14} />
            {/* Headshell (in the accent color), finger lift and cartridge; the needle is at the tip. */}
            <path className="tt-headshell" d={`M ${needleTip - 112} -20 L ${needleTip + 4} -15 L ${needleTip + 4} 15 L ${needleTip - 112} 20 Z`} />
            <line className="tt-metal-stroke" x1={needleTip - 60} y1={-18} x2={needleTip - 40} y2={-46} strokeWidth={6} strokeLinecap="round" />
            <rect className="tt-cartridge" x={needleTip - 30} y={-11} width={32} height={22} rx={3} />
          </g>
        </svg>

        {/* Controls on the plinth: start/stop, speed (33 is the one that's lit), the power light. */}
        <button type="button" className="tt-start absolute" onClick={togglePlay} disabled={!hasTrack} aria-label={status === "playing" ? "Stop" : "Start"}>
          <span>Start · Stop</span>
        </button>
        <div className="tt-speeds absolute flex" aria-hidden><span data-lit="">33</span><span>45</span></div>
        <span className="tt-led absolute rounded-full" aria-hidden />
      </div>
    </div>
  );
}

/**
 * Turntable layout: the deck on one side (a record with the cover as its label, spinning while the song plays, the
 * tonearm tracking its progress), title, seek bar and transport on the other; status, volume and close below.
 */
export default function TurntableLayout() {
  const track = useCurrentTrack();
  const podcast = usePlayer((s) => !!s.queue[s.index]?.podcast);
  const position = usePlayer((s) => (s.queue.length ? `${String(s.index + 1).padStart(2, "0")} / ${String(s.queue.length).padStart(2, "0")}` : ""));
  const side = usePlayer((s) => (s.queue.length > 1 && s.index >= Math.ceil(s.queue.length / 2) ? "B" : "A"));
  return (
    <div className="np-turntable relative flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="mx-auto flex min-h-0 w-full max-w-[1500px] flex-1 items-center justify-center gap-14 px-12 pb-2 pt-16 max-lg:flex-col max-lg:gap-6 max-lg:px-8">
        <Deck />
        {track && (
          <div className="np-info tt-info flex min-w-0 shrink-0 flex-col gap-6">
            <p className="tt-readout" aria-hidden>33⅓ rpm · side {side} · {position}</p>
            <div className="min-w-0">
              <h1 className="type-display-small-em line-clamp-3 max-lg:type-headline-large-em" title={track.title}>{track.title}</h1>
              <TrackLinks track={track} className="type-title-large mt-2 text-[var(--m3-on-surface-variant)]" />
              <div className="-ml-2 mt-2"><TrackActions track={track} /></div>
            </div>
            <SeekBar />
            <Transport split />
          </div>
        )}
      </div>
      <div className="flex h-16 shrink-0 items-center gap-3 pl-12 pr-4 max-lg:pl-8">
        <div className="min-w-0 flex-1"><PlaybackStatus /></div>
        {podcast && <PodcastSpeed />}
        <VolumeControl />
        <CloseNowPlaying />
      </div>
    </div>
  );
}
