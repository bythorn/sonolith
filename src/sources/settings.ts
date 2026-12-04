/**
 * Where music comes from: one account that does everything (single), or the library (names, playlists, likes) from
 * one service and the sound from another (dual). Pure shape + normalizer; the setup and Settings edit it.
 */

export type Platform = "ytm" | "spotify" | "tidal" | "deezer" | "apple";

export interface PlatformInfo {
  id: Platform;
  name: string;
  /** Can be a library source today. */
  library: boolean;
  /** Can play today. */
  playback: boolean;
  /** Plays only with a paid plan. */
  needsPremium?: boolean;
}

export const PLATFORMS: PlatformInfo[] = [
  { id: "ytm", name: "YouTube Music", library: true, playback: true },
  { id: "spotify", name: "Spotify", library: true, playback: false, needsPremium: true },
  { id: "tidal", name: "Tidal", library: false, playback: false, needsPremium: true },
  { id: "deezer", name: "Deezer", library: false, playback: false, needsPremium: true },
  { id: "apple", name: "Apple Music", library: false, playback: false, needsPremium: true },
];

export const platformInfo = (id: Platform) => PLATFORMS.find((p) => p.id === id)!;

export interface SourceSettings {
  mode: "single" | "dual";
  /** Names, playlists and likes. */
  library: Platform;
  /** The sound. */
  playback: Platform;
}

export const DEFAULT_SOURCES: SourceSettings = { mode: "single", library: "ytm", playback: "ytm" };

const isPlatform = (v: unknown): v is Platform => PLATFORMS.some((p) => p.id === v);

/**
 * Stored → valid. Single mode is one service for both; dual mode is two different ones. Only what works today is
 * kept (a choice of a service that isn't ready falls back to YouTube Music).
 */
export function normalizeSources(stored: unknown): SourceSettings {
  const s = (stored && typeof stored === "object" ? stored : {}) as Partial<Record<keyof SourceSettings, unknown>>;
  const mode = s.mode === "dual" ? "dual" : "single";
  const playback = isPlatform(s.playback) && platformInfo(s.playback).playback ? s.playback : "ytm";
  if (mode === "single") return { mode, library: playback, playback };
  const library = isPlatform(s.library) && platformInfo(s.library).library && s.library !== playback ? s.library : null;
  return library ? { mode, library, playback } : { mode: "single", library: playback, playback };
}
