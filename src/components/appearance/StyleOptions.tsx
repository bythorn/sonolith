import { setAppearance, useSettings } from "../../stores/settings";
import type { NowPlayingLayout, UiStyle } from "../../theme/appearance";
import Switch from "../Switch";

export const LAYOUTS: { id: NowPlayingLayout; label: string }[] = [
  { id: "material", label: "Material" },
  { id: "bento", label: "Bento" },
  { id: "turntable", label: "Turntable" },
  { id: "classic", label: "Classic" },
];

export const STYLES: { id: UiStyle; label: string; detail: string }[] = [
  { id: "material", label: "Material", detail: "Material 3 Expressive: soft shapes, tonal colors." },
  { id: "neon", label: "Neon", detail: "Dark and lit from within: thin glowing lines, sharp corners, a monospace edge." },
];

/** A tiny schematic of an app style. Drawn by hand, so each card shows its style whatever style is on now. */
export function StylePreview({ id }: { id: UiStyle }) {
  if (id === "neon") {
    const ink = "color-mix(in oklab, var(--c-accent) 5%, var(--c-scrim))";
    const line = "color-mix(in srgb, var(--c-accent-2) 14%, transparent)";
    return (
      <div className="flex h-full" style={{ background: `linear-gradient(${line} 1px, transparent 1px) 0 0 / 12px 12px, linear-gradient(90deg, ${line} 1px, transparent 1px) 0 0 / 12px 12px, radial-gradient(120% 60% at 50% 120%, color-mix(in srgb, var(--c-accent) 35%, transparent), transparent 70%), ${ink}` }}>
        <div className="flex w-[30%] flex-col gap-1.5 p-2" style={{ borderRight: "1px solid color-mix(in srgb, var(--c-accent) 25%, transparent)" }}>
          <div className="h-2 rounded-[1px]" style={{ background: "color-mix(in srgb, var(--c-accent) 18%, transparent)", boxShadow: "inset 2px 0 0 var(--c-accent), 0 0 8px -2px var(--c-accent)" }} />
          <div className="h-1 w-3/4 rounded-[1px]" style={{ background: "color-mix(in srgb, var(--c-on-scrim) 30%, transparent)" }} />
          <div className="h-1 w-2/3 rounded-[1px]" style={{ background: "color-mix(in srgb, var(--c-on-scrim) 30%, transparent)" }} />
        </div>
        <div className="flex flex-1 flex-col gap-1.5 p-2">
          <div className="h-2.5 w-2/3 rounded-[1px]" style={{ background: "var(--c-on-scrim)", boxShadow: "0 0 8px color-mix(in srgb, var(--c-accent) 70%, transparent)" }} />
          <div className="flex gap-1">
            {[0, 1, 2].map((i) => <div key={i} className="aspect-square flex-1 rounded-[1px]" style={{ boxShadow: `0 0 0 1px color-mix(in srgb, var(--c-accent) ${i === 1 ? 90 : 35}%, transparent)${i === 1 ? ", 0 0 8px -1px var(--c-accent)" : ""}` }} />)}
          </div>
          <div className="mt-auto h-3 w-10 rounded-[1px]" style={{ background: "var(--c-accent)", boxShadow: "0 0 10px -1px var(--c-accent)" }} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-full bg-[var(--m3-surface)]">
      <div className="flex w-[30%] flex-col gap-1.5 p-2">
        <div className="h-3 rounded-full bg-[var(--m3-secondary-container)]" />
        <div className="h-1.5 w-3/4 rounded-full bg-[var(--m3-on-surface-variant)] opacity-50" />
        <div className="h-1.5 w-2/3 rounded-full bg-[var(--m3-on-surface-variant)] opacity-50" />
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-2">
        <div className="h-2.5 w-2/3 rounded-full bg-[var(--m3-on-surface)]" />
        <div className="flex gap-1">
          {[0, 1, 2].map((i) => <div key={i} className="aspect-square flex-1 rounded-[6px] bg-[var(--m3-surface-container-highest)]" />)}
        </div>
        <div className="mt-auto h-3.5 w-10 rounded-full bg-[var(--m3-primary)]" />
      </div>
    </div>
  );
}

/** The app style cards, each with a schematic. */
export function StylePicker() {
  const style = useSettings((s) => s.appearance.uiStyle);
  return (
    <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="App style">
      {STYLES.map((st) => (
        <button key={st.id} type="button" role="radio" aria-checked={style === st.id} onClick={() => setAppearance({ uiStyle: st.id })} title={st.detail}
          className={`m3-choice flex w-48 flex-col overflow-hidden rounded-[var(--radius)] border text-left ${style === st.id ? "border-[var(--c-accent)]" : "border-[var(--c-outline)] hover:bg-[var(--c-hover)]"}`}>
          <span className="block h-24" aria-hidden><StylePreview id={st.id} /></span>
          <span className={`px-3 pt-2 text-sm ${style === st.id ? "font-semibold" : ""}`}>{st.label}</span>
          <span className="px-3 pb-2 text-xs text-[var(--c-text-muted)]">{st.detail}</span>
        </button>
      ))}
    </div>
  );
}

/** A tiny schematic of a Now Playing layout, drawn with the theme's own colors. */
export function LayoutPreview({ id }: { id: NowPlayingLayout }) {
  const tile = "rounded-[3px] bg-[var(--m3-surface-container-highest)]";
  const art = "rounded-[6px] bg-[var(--m3-primary-container)]";
  if (id === "material")
    return (
      <div className="flex h-full items-center gap-2 p-2">
        <div className={`${art} aspect-square h-[78%]`} />
        <div className="flex flex-1 flex-col gap-1">
          <div className="h-2 w-4/5 rounded-full bg-[var(--m3-on-surface)]" />
          <div className="h-1.5 w-1/2 rounded-full bg-[var(--m3-on-surface-variant)]" />
          <div className="mt-1 h-1 w-full rounded-full bg-[var(--m3-primary)]" />
          <div className="mt-1 flex gap-0.5"><div className="h-2.5 w-3 rounded-l-full bg-[var(--m3-secondary-container)]" /><div className="h-2.5 w-4 rounded-full bg-[var(--m3-primary)]" /><div className="h-2.5 w-3 rounded-r-full bg-[var(--m3-secondary-container)]" /></div>
        </div>
      </div>
    );
  if (id === "bento")
    return (
      <div className="grid h-full grid-cols-[1.2fr_1fr_0.8fr] grid-rows-3 gap-1 p-2">
        <div className={`${art} row-span-3`} />
        <div className={tile} />
        <div className={`${tile} row-span-3`} />
        <div className="rounded-[3px] bg-[var(--m3-secondary-container)]" />
        <div className="rounded-[3px] bg-[var(--m3-tertiary-container)]" />
      </div>
    );
  if (id === "turntable")
    return (
      <div className="flex h-full items-center gap-2 p-2">
        <div className="relative aspect-[1.2] h-[86%] rounded-[4px] bg-[var(--m3-surface-container-highest)]">
          <div className="absolute left-[7%] top-[8%] aspect-square h-[84%] rounded-full bg-[var(--m3-scrim)]">
            <div className="absolute inset-[33%] rounded-full bg-[var(--m3-primary)]" />
          </div>
          <div className="absolute right-[10%] top-[16%] h-[2px] w-[42%] origin-right rotate-[-62deg] rounded-full bg-[var(--m3-on-surface-variant)]" />
        </div>
        <div className="flex flex-1 flex-col gap-1">
          <div className="h-2 w-4/5 rounded-full bg-[var(--m3-on-surface)]" />
          <div className="h-1.5 w-1/2 rounded-full bg-[var(--m3-on-surface-variant)]" />
          <div className="mt-1 h-1 w-full rounded-full bg-[var(--m3-primary)]" />
        </div>
      </div>
    );
  return (
    <div className="flex h-full items-center gap-2 p-2">
      <div className="flex flex-1 justify-center"><div className="h-[34px] w-[34px] rounded-[2px] bg-[var(--c-surface-2)]" /></div>
      <div className="flex w-[42%] flex-col gap-1">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-1.5 rounded-full bg-[var(--c-text-subtle)]" />)}
      </div>
    </div>
  );
}

/** The Now Playing layout cards, each with a schematic. */
export function LayoutPicker() {
  const layout = useSettings((s) => s.appearance.nowPlayingLayout);
  return (
    <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="Now Playing layout">
      {LAYOUTS.map((l) => (
        <button key={l.id} type="button" role="radio" aria-checked={layout === l.id} onClick={() => setAppearance({ nowPlayingLayout: l.id })}
          className={`m3-choice flex w-40 flex-col overflow-hidden rounded-[var(--radius)] border text-left ${layout === l.id ? "border-[var(--c-accent)]" : "border-[var(--c-outline)] hover:bg-[var(--c-hover)]"}`}>
          <span className="block h-20 bg-[var(--c-bg)]" aria-hidden><LayoutPreview id={l.id} /></span>
          <span className={`px-3 py-2 text-sm ${layout === l.id ? "font-semibold" : ""}`}>{l.label}</span>
        </button>
      ))}
    </div>
  );
}

export function AnimationsSwitch() {
  const animations = useSettings((s) => s.appearance.animations);
  return <Switch on={animations} onChange={(on) => setAppearance({ animations: on })} label="Animations" />;
}
