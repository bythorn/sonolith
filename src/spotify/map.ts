/**
 * Spotify Web API JSON → app types. Defensive like the YouTube parsers: unknown or missing fields are skipped, never
 * thrown on (local files, removed tracks and podcast episodes in playlists come back as nulls or other shapes).
 */
import type { Track } from "../api/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

export const PENDING_PREFIX = "sp:";

/** A Spotify song not yet matched to a YouTube Music video. */
export const isPendingSpotify = (t: Track | undefined): boolean => !!t?.spotify && t.id.startsWith(PENDING_PREFIX);

export interface SpotifyPlaylist {
  id: string;
  name: string;
  owner: string;
  image?: string;
  count?: number;
}

export interface SpotifyPage<T> {
  items: T[];
  /** Offset of the next page, or null at the end. */
  next: number | null;
  total?: number;
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

/** The image closest to (and not below) `px`, else the largest. */
export function pickImage(images: unknown, px = 300): string | undefined {
  if (!Array.isArray(images)) return undefined;
  const list = images.filter((i: J) => str(i?.url)) as J[];
  if (!list.length) return undefined;
  const sized = list.filter((i) => typeof i.width === "number").sort((a, b) => a.width - b.width);
  return (sized.find((i) => i.width >= px) ?? sized[sized.length - 1] ?? list[0]).url;
}

export function mapTrack(t: J): Track | null {
  if (!t || t.type !== "track" || t.is_local) return null;
  const id = str(t.id);
  const title = str(t.name);
  if (!id || !title) return null;
  const artists = Array.isArray(t.artists) ? t.artists.map((a: J) => str(a?.name)).filter(Boolean) as string[] : [];
  const album = str(t.album?.name);
  return {
    type: "track",
    id: `${PENDING_PREFIX}${id}`,
    title,
    subtitle: [artists.join(", "), album].filter(Boolean).join(" • "),
    thumbnail: pickImage(t.album?.images, 120),
    artists,
    album: album ? { title: album } : undefined,
    durationSec: typeof t.duration_ms === "number" ? Math.round(t.duration_ms / 1000) : undefined,
    explicit: t.explicit === true || undefined,
    spotify: { id, isrc: str(t.external_ids?.isrc) },
  };
}

function nextOffset(page: J): number | null {
  if (!page?.next) return null;
  const offset = Number(page.offset ?? 0) + (Array.isArray(page.items) ? page.items.length : 0);
  return Number.isFinite(offset) ? offset : null;
}

/** A page of playlist entries or saved tracks (`{ added_at, track }` items). */
export function mapTrackPage(page: J): SpotifyPage<Track> {
  const items = Array.isArray(page?.items) ? page.items : [];
  return {
    items: items.map((i: J) => mapTrack(i?.track ?? i?.item)).filter((t: Track | null): t is Track => !!t),
    next: nextOffset(page),
    total: typeof page?.total === "number" ? page.total : undefined,
  };
}

/** A page of an album's tracks: they come without the album, so it's given. */
export function mapAlbumTrackPage(page: J, album: J): SpotifyPage<Track> {
  const items = Array.isArray(page?.items) ? page.items : [];
  return {
    items: items.map((t: J) => mapTrack(t && { ...t, album: t.album ?? album })).filter((t: Track | null): t is Track => !!t),
    next: nextOffset(page),
    total: typeof page?.total === "number" ? page.total : undefined,
  };
}

export function mapPlaylist(p: J): SpotifyPlaylist | null {
  const id = str(p?.id);
  const name = str(p?.name);
  if (!id || !name) return null;
  const count = p?.tracks?.total ?? p?.items?.total;
  return {
    id,
    name,
    owner: str(p?.owner?.display_name) ?? str(p?.owner?.id) ?? "",
    image: pickImage(p?.images, 300),
    count: typeof count === "number" ? count : undefined,
  };
}

export function mapPlaylistPage(page: J): SpotifyPage<SpotifyPlaylist> {
  const items = Array.isArray(page?.items) ? page.items : [];
  return {
    items: items.map(mapPlaylist).filter((p: SpotifyPlaylist | null): p is SpotifyPlaylist => !!p),
    next: nextOffset(page),
    total: typeof page?.total === "number" ? page.total : undefined,
  };
}
