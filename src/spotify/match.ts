/**
 * Matching a Spotify track to a YouTube Music song: pure scoring of search results by title, artists and length.
 * Spotify only names the song; it plays from YouTube Music (see resolve.ts).
 */

export interface MatchSource {
  title: string;
  artists: string[];
  durationSec?: number;
}

export interface MatchCandidate {
  title: string;
  artists: string[];
  durationSec?: number;
  /** A music video rather than the song itself. */
  video?: boolean;
}

/** Below this, a song is rather skipped than played wrong. */
export const MATCH_THRESHOLD = 0.62;

/** Words that make a different recording when only one side has them. */
const VARIANT_WORDS = [
  "remix", "live", "acoustic", "instrumental", "karaoke", "cover", "sped", "slowed", "reverb", "nightcore", "8d",
  "acapella", "a cappella", "demo", "orchestral", "piano", "lofi", "lo-fi", "mashup", "bass boosted", "extended",
];

export function fold(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/&/g, " and ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The title without what Spotify and YouTube write differently: featured artists, remaster and "original mix" notes,
 * official video / audio tags.
 */
export function coreTitle(title: string): string {
  let t = fold(title);
  // "Song - Remastered 2011", "Song - 2015 Remaster", "Song - From "Film"", "Song - Radio Edit" keep only the song.
  t = t.replace(/\s+-\s+.*\b(remaster(ed)?|version|edit|from|mono|stereo|original mix|single)\b.*$/, "");
  // Bracketed notes that don't change the recording.
  t = t.replace(/[([](feat\.?|ft\.?|featuring|with|prod\.?)\s[^)\]]*[)\]]/g, " ");
  t = t.replace(/[([][^)\]]*\b(remaster(ed)?|official|video|audio|lyrics?|visuali[sz]er|hd|hq|4k|mv|explicit|clean)\b[^)\]]*[)\]]/g, " ");
  // Unbracketed "feat. X" at the end.
  t = t.replace(/\s(feat\.?|ft\.?|featuring)\s.*$/, "");
  return t.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

const tokens = (s: string) => new Set(s.split(" ").filter(Boolean));

/** Dice coefficient of the two strings' word sets. */
function overlap(a: string, b: string): number {
  const x = tokens(a);
  const y = tokens(b);
  if (!x.size || !y.size) return 0;
  let common = 0;
  for (const w of x) if (y.has(w)) common++;
  return (2 * common) / (x.size + y.size);
}

function titleScore(src: string, cand: string): number {
  const a = coreTitle(src);
  const b = coreTitle(cand);
  if (!a || !b) return 0;
  if (a === b) return 1;
  // One contains the other ("song" vs "song pt 1" is still close, a word or two of difference).
  return Math.max(overlap(a, b), a.length > 3 && b.length > 3 && (a.includes(b) || b.includes(a)) ? 0.8 : 0);
}

const artistKey = (a: string) => fold(a).replace(/[^\p{L}\p{N}]/gu, "");

function artistScore(src: string[], cand: string[], candTitle: string): number {
  if (!src.length) return 0.5;
  const have = cand.map(artistKey).filter(Boolean);
  // YouTube often puts featured artists into the title.
  const titleKey = artistKey(candTitle);
  const found = (a: string) => {
    const k = artistKey(a);
    return !!k && (have.some((h) => h === k || (k.length > 3 && (h.includes(k) || k.includes(h)))) || (k.length > 3 && titleKey.includes(k)));
  };
  if (found(src[0])) return 1;
  const hits = src.filter(found).length;
  return hits ? 0.6 + 0.3 * (hits / src.length) : 0;
}

function durationScore(src?: number, cand?: number): number {
  if (!src || !cand) return 0.5;
  const d = Math.abs(src - cand);
  if (d <= 3) return 1;
  if (d <= 8) return 0.7;
  if (d <= 20) return 0.3;
  return 0;
}

function variantPenalty(src: string, cand: string): number {
  const a = fold(src);
  const b = fold(cand);
  let p = 0;
  for (const w of VARIANT_WORDS) {
    const re = new RegExp(`\\b${w.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}\\b`);
    if (re.test(a) !== re.test(b)) p += 0.25;
  }
  return Math.min(p, 0.5);
}

/** 0–1: how surely `cand` is the same recording as `src`. */
export function matchScore(src: MatchSource, cand: MatchCandidate): number {
  const title = titleScore(src.title, cand.title);
  const artist = artistScore(src.artists, cand.artists, cand.title);
  const duration = durationScore(src.durationSec, cand.durationSec);
  let score = 0.45 * title + 0.35 * artist + 0.2 * duration;
  score -= variantPenalty(src.title, cand.title);
  if (cand.video) score -= 0.05;
  // A clearly different length is a different cut whatever the names say.
  if (src.durationSec && cand.durationSec && Math.abs(src.durationSec - cand.durationSec) > 30) score -= 0.25;
  return Math.max(0, Math.min(1, score));
}

/** The best candidate at or above the threshold, or null. */
export function bestMatch<T extends MatchCandidate>(src: MatchSource, cands: T[]): { item: T; score: number } | null {
  let best: { item: T; score: number } | null = null;
  for (const c of cands) {
    const score = matchScore(src, c);
    if (!best || score > best.score) best = { item: c, score };
  }
  return best && best.score >= MATCH_THRESHOLD ? best : null;
}

/** Search queries to try in order: main artist + title first, then the title with every artist. */
export function matchQueries(src: MatchSource): string[] {
  const title = coreTitle(src.title) || fold(src.title);
  const first = [src.artists[0], title].filter(Boolean).join(" ");
  const all = [title, ...src.artists].filter(Boolean).join(" ");
  return first === all ? [first] : [first, all];
}
