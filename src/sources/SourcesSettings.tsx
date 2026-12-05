import { useEffect } from "react";
import { Segmented, SettingCard, SettingRow } from "../views/settings/kit";
import { useSettings } from "../stores/settings";
import { useSpotify } from "../spotify/store";
import { normalizeSources, PLATFORMS, platformInfo, type Platform, type SourceSettings } from "./settings";

const setSources = (patch: Partial<SourceSettings>) => {
  const s = useSettings.getState();
  s.set({ sources: normalizeSources({ ...s.sources, ...patch }) });
};

const soon = (names: string[]) => (names.length ? ` ${names.join(", ")}: coming soon.` : "");

function SpotifyRow() {
  const { status, account, error, init, login, logout } = useSpotify();
  useEffect(init, [init]);
  const signedIn = status === "signedIn";
  return (
    <SettingRow id="spotify" title="Spotify account"
      detail={signedIn ? `Connected${account ? ` as ${account.name}` : ""}.` : error ?? "Not connected. The sign-in opens in your browser; a free account is enough."}>
      {signedIn ? (
        <button className="m3-btn m3-outlined h-10" onClick={() => void logout()}>Disconnect</button>
      ) : (
        <button className="m3-btn m3-filled h-10" onClick={() => void login()} disabled={status === "signingIn"}>
          {status === "signingIn" ? "Waiting for the browser…" : "Connect"}
        </button>
      )}
    </SettingRow>
  );
}

/** Settings → Accounts & sources: single or dual, where the library comes from, what plays it. */
export default function SourcesSettings() {
  const sources = useSettings((s) => s.sources);
  const libraryChoices = PLATFORMS.filter((p) => p.library && p.id !== sources.playback);
  const playbackChoices = PLATFORMS.filter((p) => p.playback);
  return (
    <>
      <SettingCard>
        <SettingRow id="mode" title="Accounts"
          detail={sources.mode === "single"
            ? "Single: one service gives you both the library and the sound."
            : "Dual: your library from one service, the sound from another. Songs are matched by title, artists and length."}>
          <Segmented value={sources.mode} label="Accounts" options={[["single", "Single"], ["dual", "Dual"]] as const}
            onChange={(m) => setSources(m === "single" ? { mode: "single", library: sources.playback } : { mode: "dual", library: "spotify" })} />
        </SettingRow>
        {sources.mode === "dual" && (
          <SettingRow id="library" title="Library from"
            detail={`Playlists, liked songs, names and covers.${soon(PLATFORMS.filter((p) => !p.library).map((p) => p.name))}`}>
            <Segmented value={sources.library} label="Library from" options={libraryChoices.map((p) => [p.id, p.name] as const)}
              onChange={(id: Platform) => setSources({ library: id })} />
          </SettingRow>
        )}
        <SettingRow id="playback" title="Music plays from"
          detail={`${platformInfo(sources.playback).name}: every song, no ads, with or without Premium.${soon(["Spotify Premium (straight from your Spotify account)"])}`}>
          <Segmented value={sources.playback} label="Music plays from" options={playbackChoices.map((p) => [p.id, p.name] as const)}
            onChange={(id: Platform) => setSources({ playback: id })} />
        </SettingRow>
      </SettingCard>
      {sources.mode === "dual" && sources.library === "spotify" && (
        <SettingCard title="Spotify">
          <SpotifyRow />
        </SettingCard>
      )}
    </>
  );
}
