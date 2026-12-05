import { describe, expect, it } from "vitest";
import { ARM_REST, armAngleFor, armTarget, CENTER, GROOVE_IN, GROOVE_OUT, grooveRings, needleAt, RECORD_R, SPEED, stepSpin } from "./turntable";

const distance = (p: { x: number; y: number }) => Math.hypot(p.x - CENTER.x, p.y - CENTER.y);

describe("armAngleFor", () => {
  it("puts the needle on the asked groove", () => {
    for (const r of [GROOVE_OUT, (GROOVE_OUT + GROOVE_IN) / 2, GROOVE_IN]) expect(distance(needleAt(armAngleFor(r)))).toBeCloseTo(r, 3);
  });
  it("swings inwards as the song plays, and parks clear of the record", () => {
    expect(armTarget({ hasTrack: true, ended: false, progress: 0.5 })).toBeGreaterThan(armTarget({ hasTrack: true, ended: false, progress: 0 }));
    expect(armTarget({ hasTrack: true, ended: false, progress: 1 })).toBeCloseTo(armAngleFor(GROOVE_IN));
    expect(distance(needleAt(ARM_REST))).toBeGreaterThan(RECORD_R);
    expect(ARM_REST).toBeLessThan(armAngleFor(GROOVE_OUT));
  });
  it("parks without a song or once it ended; unknown progress is the lead-in", () => {
    expect(armTarget({ hasTrack: false, ended: false, progress: 0.3 })).toBe(ARM_REST);
    expect(armTarget({ hasTrack: true, ended: true, progress: 1 })).toBe(ARM_REST);
    expect(armTarget({ hasTrack: true, ended: false, progress: null })).toBeCloseTo(armAngleFor(GROOVE_OUT));
    expect(armTarget({ hasTrack: true, ended: false, progress: NaN })).toBeCloseTo(armAngleFor(GROOVE_OUT));
  });
});

describe("stepSpin", () => {
  it("gets up to 33⅓ rpm within a second and runs down slower", () => {
    let v = 0;
    for (let t = 0; t < 1; t += 1 / 60) v = stepSpin(v, true, 1 / 60);
    expect(v).toBe(SPEED);
    let up = 0, down = SPEED;
    for (let t = 0; t < 0.5; t += 1 / 60) {
      up = stepSpin(up, true, 1 / 60);
      down = stepSpin(down, false, 1 / 60);
    }
    expect(SPEED - up).toBeLessThan(down);
  });
  it("comes to a full stop", () => {
    let v = SPEED;
    for (let t = 0; t < 6; t += 1 / 30) v = stepSpin(v, false, 1 / 30);
    expect(v).toBe(0);
  });
});

describe("grooveRings", () => {
  it("covers the playable area with brighter gaps between tracks", () => {
    const rings = grooveRings(4);
    expect(rings[0].r).toBe(GROOVE_OUT);
    expect(rings[rings.length - 1].r).toBeGreaterThan(GROOVE_IN);
    expect(rings.filter((g) => g.light > 0.1).length).toBeGreaterThan(4);
    expect(grooveRings(4)).toEqual(rings);
  });
});
