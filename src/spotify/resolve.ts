/**
 * Spotify song → YouTube Music video, on demand: searched (songs filter), scored by match.ts, remembered in
 * localStorage so each song is searched once. Misses are retried after a day.
 */
import type { Track } from "../api/types";
import { searchSongs } from "../api/ytm";
import { bestMatch, matchQueries } from "./match";
import { isPendingSpotify } from "./map";

const KEY = "spotifyMatches";
const MISS_RETRY_MS = 24 * 3600 * 1000;
/** Searches at once: the player asks for the current song and a few ahead. */
const PARALLEL = 2;

type Entry = { v: string } | { miss: number };

let cache: Record<string, Entry> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function load(): Record<string, Entry> {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    cache = raw && typeof raw === "object" ? raw : {};
  } catch {
    cache = {};
  }
  return cache!;
}

function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      localStorage.setItem(KEY, JSON.stringify(cache ?? {}));
    } catch {
      /* full storage: matches are searched again next time */
    }
  }, 1000);
}

/** Forgets every match (Settings → Spotify). */
export function clearMatches() {
  cache = {};
  localStorage.removeItem(KEY);
}

const patched = (t: Track, videoId: string, found?: Track): Track => ({
  ...t,
  id: videoId,
  thumbnail: t.thumbnail ?? found?.thumbnail,
  // YouTube's menu (library, Save to playlist…) and rating act on the video that plays.
  menu: found?.menu,
  rating: found?.rating,
});

/** The cached match without searching: a resolved copy, `null` for a known miss, `undefined` when not tried. */
export function cachedMatch(t: Track): Track | null | undefined {
  if (!isPendingSpotify(t)) return t;
  const e = load()[t.spotify!.id];
  if (!e) return undefined;
  if ("v" in e) return patched(t, e.v);
  return Date.now() - e.miss < MISS_RETRY_MS ? null : undefined;
}

let running = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= PARALLEL) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

const inflight = new Map<string, Promise<Track | null>>();

/** The song as a playable track (YouTube video id, Spotify's names), or `null` when nothing on YouTube matches. */
export function resolveSpotify(t: Track): Promise<Track | null> {
  const known = cachedMatch(t);
  if (known !== undefined) return Promise.resolve(known);
  const id = t.spotify!.id;
  const running = inflight.get(id);
  if (running) return running;
  const p = slot(async () => {
    const src = { title: t.title, artists: t.artists, durationSec: t.durationSec };
    for (const q of matchQueries(src)) {
      let results: Track[];
      try {
        results = await searchSongs(q);
      } catch {
        // Network trouble isn't a miss: don't remember it.
        return null;
      }
      const best = bestMatch(src, results.map((r) => ({ ...r, video: !!r.video })));
      if (best) {
        load()[id] = { v: best.item.id };
        save();
        return patched(t, best.item.id, best.item);
      }
    }
    load()[id] = { miss: Date.now() };
    save();
    return null;
  }).finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}
