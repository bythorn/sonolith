import { Heart, LogOut } from "lucide-react";
import { useEffect } from "react";
import LoadMore from "../components/LoadMore";
import { EmptyState, ErrorBox, Loading } from "../components/Status";
import Thumb from "../components/Thumb";
import { usePaged } from "../hooks/useData";
import { useNav } from "../stores/nav";
import { myPlaylists } from "./api";
import { useSpotify } from "./store";

function SignIn() {
  const { login, status, error } = useSpotify();
  return (
    <div className="mx-auto mt-24 max-w-sm text-center">
      <h2 className="text-2xl font-bold tracking-tight">Connect Spotify</h2>
      <p className="mt-2 text-sm text-[var(--c-text-muted)]">
        Your Spotify playlists and liked songs, played from YouTube Music. A free Spotify account is enough; Spotify's sign-in opens in your browser.
      </p>
      <button onClick={() => void login()} disabled={status === "signingIn"}
        className="m3-btn m3-filled mt-6 h-10 rounded-full bg-button px-6 text-sm font-medium text-on-button disabled:opacity-60">
        {status === "signingIn" ? "Waiting for the browser…" : "Sign in with Spotify"}
      </button>
      {error && <p className="mt-3 text-sm text-[var(--c-error)]">{error}</p>}
    </div>
  );
}

function Tile({ title, subtitle, image, icon, onOpen }: { title: string; subtitle: string; image?: string; icon?: React.ReactNode; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="ui-card group min-w-0 text-left">
      {icon ? (
        <div className="m3-art flex aspect-square w-full items-center justify-center rounded-[var(--radius)] bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]">{icon}</div>
      ) : (
        <Thumb src={image} className="aspect-square w-full" />
      )}
      <span className="mt-2 block truncate text-sm font-medium">{title}</span>
      <span className="block truncate text-sm text-[var(--c-text-muted)]">{subtitle}</span>
    </button>
  );
}

function Playlists() {
  const go = useNav((s) => s.go);
  const { items, loading, error, hasMore, loadingMore, loadMore, reload } = usePaged("spotify:playlists", myPlaylists);
  if (error && !items) return <ErrorBox error={error} onRetry={reload} />;
  if (loading || !items) return <Loading variant="grid" />;
  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-x-6 gap-y-8">
        <Tile title="Liked songs" subtitle="Spotify" icon={<Heart size={48} fill="currentColor" aria-hidden />}
          onOpen={() => go({ name: "spotifyPlaylist", id: "liked" })} />
        {items.map((p) => (
          <Tile key={p.id} title={p.name} subtitle={[p.owner, p.count !== undefined ? `${p.count} songs` : ""].filter(Boolean).join(" • ")}
            image={p.image} onOpen={() => go({ name: "spotifyPlaylist", id: p.id })} />
        ))}
      </div>
      {items.length === 0 && <EmptyState title="No playlists" detail="Playlists you make or follow on Spotify show up here." />}
      <LoadMore active={hasMore && !error} loading={loadingMore} onVisible={loadMore} />
    </>
  );
}

export default function SpotifyView() {
  const { status, account, init, logout } = useSpotify();
  useEffect(init, [init]);
  if (status === "unknown" || status === "loading") return <Loading variant="grid" />;
  if (status !== "signedIn") return <SignIn />;
  return (
    <>
      <div className="mb-6 flex items-center gap-4">
        <h1 className="flex-1 text-3xl font-bold tracking-tight">Spotify</h1>
        {account && (
          <span className="flex items-center gap-2 text-sm text-[var(--c-text-muted)]">
            {account.image && <Thumb src={account.image} round className="h-8 w-8" />}
            {account.name}
          </span>
        )}
        <button onClick={() => void logout()} className="icon-btn" title="Sign out of Spotify" aria-label="Sign out of Spotify">
          <LogOut size={20} />
        </button>
      </div>
      <Playlists />
    </>
  );
}
