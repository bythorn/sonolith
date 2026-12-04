import { create } from "zustand";
import { spotifyAccount, spotifyLogin, spotifyLogout, type SpotifyAccount } from "./api";

interface SpotifyState {
  status: "unknown" | "loading" | "signedIn" | "signedOut" | "signingIn";
  account: SpotifyAccount | null;
  error: string | null;
  init: () => void;
  login: () => Promise<void>;
  logout: () => Promise<void>;
}

let started = false;

export const useSpotify = create<SpotifyState>((set, get) => ({
  status: "unknown",
  account: null,
  error: null,
  init: () => {
    // StrictMode runs effects twice; the stored sign-in is read once.
    if (started) return;
    started = true;
    set({ status: "loading" });
    spotifyAccount().then(
      (account) => set({ account, status: account ? "signedIn" : "signedOut" }),
      (e) => set({ status: "signedOut", error: String(e) }),
    );
  },
  login: async () => {
    if (get().status === "signingIn") return;
    set({ status: "signingIn", error: null });
    try {
      const account = await spotifyLogin();
      set({ account, status: "signedIn" });
    } catch (e) {
      set({ status: "signedOut", error: String(e) });
    }
  },
  logout: async () => {
    await spotifyLogout().catch(() => {});
    set({ account: null, status: "signedOut", error: null });
  },
}));
