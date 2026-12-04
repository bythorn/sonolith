import { describe, expect, it } from "vitest";
import { isPendingSpotify, mapPlaylistPage, mapTrackPage, pickImage } from "./map";

const track = {
  type: "track",
  id: "4uLU6hMCjMI75M1A2tKUQC",
  name: "Never Gonna Give You Up",
  duration_ms: 213573,
  explicit: false,
  artists: [{ name: "Rick Astley" }],
  album: { name: "Whenever You Need Somebody", images: [{ url: "big", width: 640 }, { url: "mid", width: 300 }, { url: "small", width: 64 }] },
  external_ids: { isrc: "GBARL9300135" },
};

describe("mapTrackPage", () => {
  it("maps tracks and skips local files, episodes and nulls", () => {
    const page = mapTrackPage({
      items: [{ track }, { track: null }, { track: { ...track, is_local: true } }, { track: { type: "episode", id: "x", name: "E" } }, {}],
      offset: 0,
      next: "https://api.spotify.com/v1/…",
      total: 10,
    });
    expect(page.items).toHaveLength(1);
    const t = page.items[0];
    expect(t.id).toBe("sp:4uLU6hMCjMI75M1A2tKUQC");
    expect(t.durationSec).toBe(214);
    expect(t.thumbnail).toBe("mid");
    expect(t.spotify).toEqual({ id: "4uLU6hMCjMI75M1A2tKUQC", isrc: "GBARL9300135" });
    expect(isPendingSpotify(t)).toBe(true);
    expect(page.next).toBe(5);
  });
  it("never throws on odd shapes", () => {
    expect(mapTrackPage(null).items).toEqual([]);
    expect(mapTrackPage({ items: "x" }).next).toBeNull();
  });
});

describe("mapPlaylistPage", () => {
  it("maps playlists", () => {
    const page = mapPlaylistPage({ items: [{ id: "p1", name: "Mix", owner: { display_name: "Me" }, images: null, tracks: { total: 3 } }, null], next: null });
    expect(page.items).toEqual([{ id: "p1", name: "Mix", owner: "Me", image: undefined, count: 3 }]);
  });
});

describe("pickImage", () => {
  it("takes the first not below the size, else the largest", () => {
    expect(pickImage([{ url: "a", width: 64 }, { url: "b", width: 640 }], 300)).toBe("b");
    expect(pickImage([{ url: "a", width: 64 }], 300)).toBe("a");
    expect(pickImage([{ url: "a" }], 300)).toBe("a");
  });
});
