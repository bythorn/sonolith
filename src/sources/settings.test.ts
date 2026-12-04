import { describe, expect, it } from "vitest";
import { DEFAULT_SOURCES, normalizeSources } from "./settings";

describe("normalizeSources", () => {
  it("defaults to YouTube Music for everything", () => {
    expect(normalizeSources(undefined)).toEqual(DEFAULT_SOURCES);
    expect(normalizeSources("x")).toEqual(DEFAULT_SOURCES);
  });
  it("keeps a Spotify library played from YouTube Music", () => {
    expect(normalizeSources({ mode: "dual", library: "spotify", playback: "ytm" })).toEqual({ mode: "dual", library: "spotify", playback: "ytm" });
  });
  it("falls back from services that aren't ready", () => {
    expect(normalizeSources({ mode: "dual", library: "tidal", playback: "ytm" })).toEqual(DEFAULT_SOURCES);
    expect(normalizeSources({ mode: "single", playback: "spotify" })).toEqual(DEFAULT_SOURCES);
  });
  it("single mode uses one service for both", () => {
    expect(normalizeSources({ mode: "single", library: "spotify", playback: "ytm" })).toEqual(DEFAULT_SOURCES);
  });
});
