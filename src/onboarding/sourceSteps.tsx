import { AudioLines, CircleCheck, Headphones, Library, Link2, Loader2, LogIn, Users, User } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useSettings } from "../stores/settings";
import { normalizeSources, PLATFORMS, platformInfo, type Platform, type SourceSettings } from "../sources/settings";
import { useSpotify } from "../spotify/store";
import { StepTitle } from "./steps";

const setSources = (patch: Partial<SourceSettings>) => {
  const s = useSettings.getState();
  s.set({ sources: normalizeSources({ ...s.sources, ...patch }) });
};

const card = (on: boolean, disabled = false) =>
  `m3-choice flex flex-col gap-2 rounded-[var(--m3-corner-lg)] border-2 p-4 text-left ${
    disabled ? "cursor-not-allowed border-[var(--m3-outline-variant)] opacity-55"
      : on ? "border-[var(--m3-primary)] bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)]"
        : "border-[var(--m3-outline-variant)] hover:bg-[color-mix(in_srgb,var(--m3-on-surface)_6%,transparent)]"
  }`;

function Soon() {
  return <span className="type-label-medium rounded-full bg-[var(--m3-tertiary-container)] px-2 py-0.5 text-[var(--m3-on-tertiary-container)]">Coming soon</span>;
}

function Badge({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]" aria-hidden>
      {icon}
      <span className="sr-only">{children}</span>
    </span>
  );
}

export function HowItWorks() {
  const rows: [ReactNode, string, string][] = [
    [<Library size={20} />, "Library", "Your playlists, liked songs, names and covers. They can come from YouTube Music, or from another service you already use, like Spotify."],
    [<AudioLines size={20} />, "Sound", "What you actually hear. By default it's YouTube Music: every song, no ads, with or without Premium. Each song of your library is found there by its title, artists and length."],
    [<Users size={20} />, "One account or two", "Use YouTube Music for everything, or keep your library where it is and let YouTube Music play it. More services are on their way."],
  ];
  return (
    <div>
      <StepTitle sub="Sonolith splits music into two parts, and each can come from a different place.">How Sonolith works</StepTitle>
      <ul className="flex flex-col gap-4">
        {rows.map(([icon, title, text]) => (
          <li key={title} className="flex gap-4 rounded-[var(--m3-corner-lg)] bg-[var(--m3-surface-container)] p-4">
            <Badge icon={icon}>{title}</Badge>
            <div>
              <p className="type-title-medium-em">{title}</p>
              <p className="type-body-medium mt-1 text-[var(--m3-on-surface-variant)]">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ModeStep() {
  const mode = useSettings((s) => s.sources.mode);
  const pick = (m: "single" | "dual") =>
    setSources(m === "single" ? { mode: "single", playback: "ytm" } : { mode: "dual", library: "spotify", playback: "ytm" });
  return (
    <div>
      <StepTitle sub="You can switch any time in Settings.">One account or two?</StepTitle>
      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Accounts">
        <button type="button" role="radio" aria-checked={mode === "single"} className={card(mode === "single")} onClick={() => pick("single")}>
          <User size={28} aria-hidden />
          <span className="type-title-large-em">Single</span>
          <span className="type-body-medium opacity-80">One service does it all: your library and the sound. Today that's YouTube Music.</span>
        </button>
        <button type="button" role="radio" aria-checked={mode === "dual"} className={card(mode === "dual")} onClick={() => pick("dual")}>
          <Link2 size={28} aria-hidden />
          <span className="type-title-large-em">Dual</span>
          <span className="type-body-medium opacity-80">
            Your library from one service, the sound from YouTube Music. For example your Spotify playlists, even on a free Spotify account, played without ads.
          </span>
        </button>
      </div>
    </div>
  );
}

function SpotifyConnect() {
  const { status, account, error, login, init } = useSpotify();
  useEffect(init, [init]);
  return (
    <div className="mt-4 rounded-[var(--m3-corner-lg)] bg-[var(--m3-surface-container)] p-4">
      {status === "signedIn" ? (
        <p className="type-title-medium flex items-center gap-3"><CircleCheck size={22} aria-hidden /> Spotify connected{account ? `: ${account.name}` : ""}</p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="type-body-medium text-[var(--m3-on-surface-variant)]">Connect Spotify to bring in your playlists and liked songs. The sign-in opens in your browser.</p>
          <button className="m3-btn m3-filled h-11" onClick={() => void login()} disabled={status === "signingIn"}>
            {status === "signingIn" ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <LogIn size={18} aria-hidden />}
            {status === "signingIn" ? "Waiting for the browser…" : "Connect Spotify"}
          </button>
        </div>
      )}
      {error && status !== "signedIn" && <p className="type-body-medium mt-2 text-[var(--m3-error)]" role="alert">{error}</p>}
    </div>
  );
}

export function LibraryStep() {
  const sources = useSettings((s) => s.sources);
  const choices = PLATFORMS.filter((p) => sources.mode === "single" || p.id !== sources.playback);
  const pick = (id: Platform) => setSources(sources.mode === "single" ? { playback: id } : { library: id });
  return (
    <div>
      <StepTitle sub={sources.mode === "single" ? "In single mode your library and your music come from the same service." : "Names, covers, playlists and likes come from here. YouTube Music plays them."}>
        Where's your library?
      </StepTitle>
      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Library source">
        {choices.map((p) => {
          const ready = sources.mode === "single" ? p.playback : p.library;
          const on = sources.library === p.id;
          return (
            <button key={p.id} type="button" role="radio" aria-checked={on} aria-disabled={!ready} disabled={!ready} className={card(on, !ready)} onClick={() => pick(p.id)}>
              <span className="flex items-center justify-between gap-2">
                <span className="type-title-large-em">{p.name}</span>
                {!ready && <Soon />}
              </span>
              <span className="type-body-medium opacity-80">
                {p.id === "ytm" ? "Your YouTube Music library, mixes and history." : sources.mode === "single" ? `Everything from ${p.name}; needs a paid plan.` : `Your ${p.name} playlists and liked songs, a free account is enough.`}
              </span>
            </button>
          );
        })}
      </div>
      {sources.mode === "dual" && sources.library === "spotify" && <SpotifyConnect />}
    </div>
  );
}

export function PlaybackStep() {
  const playback = useSettings((s) => s.sources.playback);
  return (
    <div>
      <StepTitle sub="Where the songs you play are streamed from.">What plays the music?</StepTitle>
      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Playback source">
        <button type="button" role="radio" aria-checked={playback === "ytm"} className={card(playback === "ytm")} onClick={() => setSources({ playback: "ytm" })}>
          <Headphones size={28} aria-hidden />
          <span className="type-title-large-em">YouTube Music</span>
          <span className="type-body-medium opacity-80">
            Free for everyone: any song, no ads, with or without Premium. With Premium you get 256 kbps audio. Songs from another service's library are matched here.
          </span>
        </button>
        <button type="button" role="radio" aria-checked={false} aria-disabled disabled className={card(false, true)}>
          <span className="flex items-center justify-between gap-2"><AudioLines size={28} aria-hidden /><Soon /></span>
          <span className="type-title-large-em">Spotify Premium</span>
          <span className="type-body-medium opacity-80">
            Have Premium? Play straight from your Spotify account, the legal way: Spotify's own streams and quality, nothing matched.
          </span>
        </button>
      </div>
      <p className="type-body-medium mt-4 text-[var(--m3-on-surface-variant)]">
        {platformInfo(playback).name} plays your music. Tidal, Deezer and Apple Music come next.
      </p>
    </div>
  );
}
