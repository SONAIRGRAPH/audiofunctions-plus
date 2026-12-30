import { describe, expect, it } from "vitest";
import {
  SNAP_FLOOR,
  SNAP_RATIO,
  movementDirection,
  snapToNearestPoi,
  snapWindow,
} from "./snapGeometry";

// minBoundDifference / maxBoundDifference in graphSettings allow ranges from 0.1 to
// 100, so the sweep covers both extremes plus a few asymmetric and off-centre views.
const views = [
  { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
  { xMin: -50, xMax: 50, yMin: -50, yMax: 50 },
  { xMin: -0.05, xMax: 0.05, yMin: -0.05, yMax: 0.05 },
  { xMin: 1000, xMax: 1000.1, yMin: -3, yMax: 3 },
  { xMin: -12.1, xMax: 12.1, yMin: -0.05, yMax: 0.05 },
  { xMin: -1.234, xMax: 23.456, yMin: -99, yMax: 1 },
];

describe("snapWindow", () => {
  it.each(views)("scales with the visible x-range for %o", (bounds) => {
    const xRange = Math.abs(bounds.xMax - bounds.xMin);
    const snapX = snapWindow(bounds);

    expect(snapX).toBe(Math.max(xRange * SNAP_RATIO, SNAP_FLOOR));
    expect(snapX).toBeGreaterThanOrEqual(SNAP_FLOOR);
  });

  it("uses the floor when the visible range is zero", () => {
    expect(snapWindow({ xMin: 3, xMax: 3 })).toBe(SNAP_FLOOR);
  });

  it("stays safe when bounds are missing", () => {
    expect(snapWindow(undefined)).toBe(SNAP_FLOOR);
    expect(snapWindow({})).toBe(SNAP_FLOOR);
  });
});

describe("movementDirection", () => {
  it("reports right, left, and stationary travel", () => {
    expect(movementDirection(1, 2)).toBe(1);
    expect(movementDirection(2, 1)).toBe(-1);
    expect(movementDirection(2, 2)).toBe(0);
  });

  it("returns 0 when either x is missing or not finite", () => {
    expect(movementDirection(null, 1)).toBe(0);
    expect(movementDirection(1, undefined)).toBe(0);
    expect(movementDirection(NaN, 1)).toBe(0);
    expect(movementDirection(1, Infinity)).toBe(0);
  });
});

describe("snapToNearestPoi", () => {
  const bounds = { xMin: -10, xMax: 10 };
  const snapX = snapWindow(bounds);

  it.each(views)("snaps ahead inside the window and leaves points outside it for %o", (view) => {
    const window = snapWindow(view);
    const poiX = (view.xMin + view.xMax) / 2;

    expect(snapToNearestPoi(poiX, [poiX], window, 1)).toBe(poiX);
    expect(snapToNearestPoi(poiX - window * 0.5, [poiX], window, 1)).toBe(poiX);
    expect(snapToNearestPoi(poiX + window * 0.5, [poiX], window, -1)).toBe(poiX);
    expect(snapToNearestPoi(poiX - window, [poiX], window, 1)).toBe(poiX - window);
    expect(snapToNearestPoi(poiX + window * 2, [poiX], window, -1)).toBe(poiX + window * 2);
  });

  it("snaps to a POI on the right when moving right", () => {
    expect(snapToNearestPoi(3 - snapX * 0.5, [3], snapX, 1)).toBe(3);
  });

  it("does not snap back to a POI on the left when moving right", () => {
    const x = 3 + snapX * 0.5;
    expect(snapToNearestPoi(x, [3], snapX, 1)).toBe(x);
  });

  it("snaps to a POI on the left when moving left", () => {
    expect(snapToNearestPoi(3 + snapX * 0.5, [3], snapX, -1)).toBe(3);
  });

  it("does not snap back to a POI on the right when moving left", () => {
    const x = 3 - snapX * 0.5;
    expect(snapToNearestPoi(x, [3], snapX, -1)).toBe(x);
  });

  it("does not snap when direction is missing or stationary", () => {
    expect(snapToNearestPoi(3 - snapX * 0.5, [3], snapX, 0)).toBe(3 - snapX * 0.5);
    expect(snapToNearestPoi(3 - snapX * 0.5, [3], snapX)).toBe(3 - snapX * 0.5);
  });

  it("picks the nearer of two POIs ahead inside the window", () => {
    const x = 0;
    const nearer = snapX * 0.2;
    const farther = snapX * 0.6;

    expect(snapToNearestPoi(x, [farther, nearer], snapX, 1)).toBe(nearer);
    expect(snapToNearestPoi(x, [nearer, farther], snapX, 1)).toBe(nearer);
    expect(snapToNearestPoi(x, [-farther, -nearer], snapX, -1)).toBe(-nearer);
  });

  it("ignores a nearer POI that lies behind the movement", () => {
    const x = 0;
    expect(snapToNearestPoi(x, [-snapX * 0.1, snapX * 0.4], snapX, 1)).toBe(snapX * 0.4);
    expect(snapToNearestPoi(x, [snapX * 0.1, -snapX * 0.4], snapX, -1)).toBe(-snapX * 0.4);
  });

  it("returns the original x when the POI list is empty", () => {
    expect(snapToNearestPoi(1.25, [], snapX, 1)).toBe(1.25);
    expect(snapToNearestPoi(1.25, undefined, snapX, 1)).toBe(1.25);
  });

  it("returns the original x when x is not finite", () => {
    expect(snapToNearestPoi(NaN, [0], snapX, 1)).toBeNaN();
    expect(snapToNearestPoi(Infinity, [0], snapX, 1)).toBe(Infinity);
    expect(snapToNearestPoi(-Infinity, [0], snapX, -1)).toBe(-Infinity);
  });

  it("ignores non-finite POI coordinates", () => {
    expect(snapToNearestPoi(-snapX * 0.5, [NaN, Infinity, 0], snapX, 1)).toBe(0);
    expect(snapToNearestPoi(1, [NaN], snapX, -1)).toBe(1);
  });

  it("does not snap when the window is not a positive finite radius", () => {
    expect(snapToNearestPoi(0, [0], 0, 1)).toBe(0);
    expect(snapToNearestPoi(0.001, [0], -1, -1)).toBe(0.001);
    expect(snapToNearestPoi(0.001, [0], NaN, 1)).toBe(0.001);
  });
});
