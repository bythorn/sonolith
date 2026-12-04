/** Spotify Web API calls, through Rust (`spotify_get`: allow-listed paths, the token never reaches the webview). */
import { invoke } from "@tauri-apps/api/core";
import type { Page, Track } from "../api/types";
import { mapAlbumTrackPage, mapPlaylist, mapPlaylistPage, mapTrackPage, type SpotifyPage, type SpotifyPlaylist } from "./map";

export interface SpotifyAccount {
  id: string;
  name: string;
  image?: string | null;
  product?: string | null;
}

const get = <T = unknown>(path: string, query: Record<string, string | number> = {}) =>
  invoke<T>("spotify_get", { path, query: Object.entries(query).map(([k, v]) => [k, String(v)]) });

export const spotifyAccount = () => invoke<SpotifyAccount | null>("spotify_account");
export const spotifyLogin = () => invoke<SpotifyAccount>("spotify_login");
export const spotifyLogout = () => invoke<void>("spotify_logout");

const PAGE = 50;
const PLAYLIST_PAGE = 100;

/** App-style paging (`loadMore`) over Spotify's offset paging. */
function paged<T>(fetch: (offset: number) => Promise<SpotifyPage<T>>, offset = 0): Promise<Page<T>> {
  return fetch(offset).then((p) => ({
    items: p.items,
    loadMore: p.next !== null ? () => paged(fetch, p.next!) : null,
  }));
}

export const myPlaylists = () => paged<SpotifyPlaylist>((offset) => get("/me/playlists", { limit: PAGE, offset }).then(mapPlaylistPage));

export const likedSongs = () => paged<Track>((offset) => get("/me/tracks", { limit: PAGE, offset }).then(mapTrackPage));

export async function playlist(id: string): Promise<{ info: SpotifyPlaylist | null; tracks: Page<Track> }> {
  const [info, tracks] = await Promise.all([
    get(`/playlists/${id}`, { fields: "id,name,owner(display_name,id),images,tracks(total)" }).then(mapPlaylist),
    paged<Track>((offset) =>
      get(`/playlists/${id}/tracks`, { limit: PLAYLIST_PAGE, offset, additional_types: "track" }).then(mapTrackPage),
    ),
  ]);
  return { info, tracks };
}

export async function album(id: string): Promise<Page<Track>> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const a = await get<any>(`/albums/${id}`);
  return paged<Track>((offset) => (offset === 0 ? Promise.resolve(a?.tracks) : get(`/albums/${id}/tracks`, { limit: PAGE, offset })).then((p) => mapAlbumTrackPage(p, a)));
}

/** Every track of a page, following `loadMore` (for Play / Shuffle of a whole playlist). */
export async function allTracks(first: Page<Track>, limit = 2000): Promise<Track[]> {
  const out = [...first.items];
  let more = first.loadMore;
  while (more && out.length < limit) {
    const p = await more();
    out.push(...p.items);
    more = p.loadMore;
  }
  return out;
}
