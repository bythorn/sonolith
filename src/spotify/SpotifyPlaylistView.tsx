import type { Track } from "../api/types";
import PageHeader from "../components/PageHeader";
import { EmptyState, ErrorBox, Loading } from "../components/Status";
import TrackList from "../components/TrackList";
import { useAsync } from "../hooks/useData";
import { allTracks, likedSongs, playlist } from "./api";

interface Loaded {
  title: string;
  subtitle: string;
  image?: string;
  tracks: Track[];
}

/** Whole lists are loaded (100 a request) so Play and Shuffle cover all of them. */
async function loadList(id: string): Promise<Loaded> {
  if (id === "liked") {
    const tracks = await allTracks(await likedSongs());
    return { title: "Liked songs", subtitle: `Spotify • ${tracks.length} songs`, tracks };
  }
  const { info, tracks } = await playlist(id);
  const all = await allTracks(tracks);
  return {
    title: info?.name ?? "Playlist",
    subtitle: ["Spotify", info?.owner, `${all.length} songs`].filter(Boolean).join(" • "),
    image: info?.image,
    tracks: all,
  };
}

export default function SpotifyPlaylistView({ id }: { id: string }) {
  const { data, error, reload } = useAsync<Loaded>(`spotify:list:${id}`, () => loadList(id));
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading variant="list" />;
  return (
    <>
      <PageHeader title={data.title} subtitle={data.subtitle} thumbnail={data.image ?? data.tracks[0]?.thumbnail} tracks={data.tracks} />
      {data.tracks.length ? (
        <TrackList tracks={data.tracks} context={{ title: data.title }} />
      ) : (
        <EmptyState title="Nothing here yet" detail="Songs you add on Spotify show up here." />
      )}
    </>
  );
}
