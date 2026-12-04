import { describe, expect, it } from "vitest";
import { bestMatch, coreTitle, matchQueries, matchScore } from "./match";

describe("coreTitle", () => {
  it("drops remaster, feat and video notes", () => {
    expect(coreTitle("Here Comes The Sun - Remastered 2009")).toBe("here comes the sun");
    expect(coreTitle("Bohemian Rhapsody - 2011 Remaster")).toBe("bohemian rhapsody");
    expect(coreTitle("Stay (with Justin Bieber)")).toBe("stay");
    expect(coreTitle("Blinding Lights (Official Video)")).toBe("blinding lights");
    expect(coreTitle("Song feat. Someone")).toBe("song");
    expect(coreTitle("Příliš žluťoučký kůň")).toBe("prilis zlutoucky kun");
  });
  it("keeps what changes the recording", () => {
    expect(coreTitle("Song (Remix)")).toBe("song remix");
  });
});

describe("matchScore", () => {
  const src = { title: "Bohemian Rhapsody - Remastered 2011", artists: ["Queen"], durationSec: 354 };
  it("accepts the same song", () => {
    expect(matchScore(src, { title: "Bohemian Rhapsody", artists: ["Queen"], durationSec: 355 })).toBeGreaterThan(0.9);
  });
  it("rejects a live version and another artist", () => {
    expect(matchScore(src, { title: "Bohemian Rhapsody (Live Aid)", artists: ["Queen"], durationSec: 360 })).toBeLessThan(0.75);
    expect(matchScore(src, { title: "Bohemian Rhapsody", artists: ["Some Cover Band"], durationSec: 354 })).toBeLessThan(0.7);
  });
  it("finds a featured artist in the title", () => {
    const s = { title: "Stay (with Justin Bieber)", artists: ["The Kid LAROI", "Justin Bieber"], durationSec: 141 };
    expect(matchScore(s, { title: "STAY", artists: ["The Kid LAROI", "Justin Bieber"], durationSec: 142 })).toBeGreaterThan(0.9);
  });
  it("penalises a very different length", () => {
    expect(matchScore(src, { title: "Bohemian Rhapsody", artists: ["Queen"], durationSec: 600 })).toBeLessThan(0.62);
  });
});

describe("bestMatch", () => {
  it("prefers the song over the video and live cut", () => {
    const src = { title: "Blinding Lights", artists: ["The Weeknd"], durationSec: 200 };
    const r = bestMatch(src, [
      { title: "Blinding Lights (Live)", artists: ["The Weeknd"], durationSec: 230 },
      { title: "Blinding Lights", artists: ["The Weeknd"], durationSec: 263, video: true },
      { title: "Blinding Lights", artists: ["The Weeknd"], durationSec: 201 },
    ]);
    expect(r?.item.durationSec).toBe(201);
  });
  it("returns null without a good candidate", () => {
    expect(bestMatch({ title: "A", artists: ["B"], durationSec: 100 }, [{ title: "Something else", artists: ["C"], durationSec: 300 }])).toBeNull();
  });
});

describe("matchQueries", () => {
  it("tries main artist + title, then all artists", () => {
    expect(matchQueries({ title: "Stay (with Justin Bieber)", artists: ["The Kid LAROI", "Justin Bieber"] })).toEqual([
      "The Kid LAROI stay",
      "stay The Kid LAROI Justin Bieber",
    ]);
  });
});
