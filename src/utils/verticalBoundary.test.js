import { describe, expect, it } from "vitest";
import {
  findBoundaryCrossings,
  isVisibleY,
  resolveBoundaryEnter,
  resolveBoundaryExit,
  stepContainsX,
} from "./verticalBoundary";

const views = [
  { xMin: -10, xMax: 10, yMin: -10, yMax: 10 },
  { xMin: -50, xMax: 50, yMin: -50, yMax: 50 },
  { xMin: -0.05, xMax: 0.05, yMin: -0.05, yMax: 0.05 },
  { xMin: 1000, xMax: 1000.1, yMin: -3, yMax: 3 },
  { xMin: -12.1, xMax: 12.1, yMin: -0.05, yMax: 0.05 },
  { xMin: -1.234, xMax: 23.456, yMin: -99, yMax: 1 },
];

const closeTo = (actual, expected, bounds) => {
  const xRange = Math.abs(bounds.xMax - bounds.xMin);
  expect(Math.abs(actual - expected)).toBeLessThan(xRange * 1e-6);
};

describe("findBoundaryCrossings", () => {
  it.each(views)("finds where a line leaves through the top and bottom for %o", (bounds) => {
    const midX = (bounds.xMin + bounds.xMax) / 2;
    const midY = (bounds.yMin + bounds.yMax) / 2;
    const slope =
      ((bounds.yMax - bounds.yMin) / (bounds.xMax - bounds.xMin)) * 1.2;
    const evaluateY = (x) => midY + slope * (x - midX);
    const { topXs, bottomXs } = findBoundaryCrossings(evaluateY, bounds);

    expect(topXs).toHaveLength(1);
    expect(bottomXs).toHaveLength(1);
    closeTo(evaluateY(topXs[0]), bounds.yMax, bounds);
    closeTo(evaluateY(bottomXs[0]), bounds.yMin, bounds);
  });

  it("records every crossing when a curve meets a border more than once", () => {
    const bounds = { xMin: -10, xMax: 10, yMin: -1, yMax: 1 };
    const evaluateY = (x) => Math.sin(x);
    const { topXs, bottomXs } = findBoundaryCrossings(evaluateY, bounds);

    expect(topXs.length).toBeGreaterThan(1);
    expect(bottomXs.length).toBeGreaterThan(1);
    topXs.forEach((x) => expect(Math.sin(x)).toBeCloseTo(1, 5));
    bottomXs.forEach((x) => expect(Math.sin(x)).toBeCloseTo(-1, 5));
  });

  it("returns empty lists when the function never meets the current top or bottom", () => {
    const bounds = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
    const { topXs, bottomXs } = findBoundaryCrossings(() => 0, bounds);

    expect(topXs).toEqual([]);
    expect(bottomXs).toEqual([]);
  });

  it("moves the recorded x values when the view is panned or zoomed", () => {
    const evaluateY = (x) => x;
    const first = findBoundaryCrossings(evaluateY, { xMin: -10, xMax: 10, yMin: -10, yMax: 10 });
    const zoomed = findBoundaryCrossings(evaluateY, { xMin: -2, xMax: 2, yMin: -2, yMax: 2 });
    const panned = findBoundaryCrossings(evaluateY, { xMin: -10, xMax: 10, yMin: -4, yMax: 6 });

    closeTo(first.topXs[0], 10, { xMin: -10, xMax: 10 });
    closeTo(zoomed.topXs[0], 2, { xMin: -2, xMax: 2 });
    closeTo(panned.topXs[0], 6, { xMin: -10, xMax: 10 });
    closeTo(panned.bottomXs[0], -4, { xMin: -10, xMax: 10 });
  });

  it("does not treat undefined samples as border hits", () => {
    const bounds = { xMin: -2, xMax: 2, yMin: -1, yMax: 1 };
    const evaluateY = (x) => (Math.abs(x) < 0.5 ? null : 0);
    const { topXs, bottomXs } = findBoundaryCrossings(evaluateY, bounds);

    expect(topXs).toEqual([]);
    expect(bottomXs).toEqual([]);
  });
});

describe("stepContainsX", () => {
  it("is true when the step straddles or lands on the boundary x", () => {
    expect(stepContainsX(4.9, 5.1, 5)).toBe(true);
    expect(stepContainsX(5.1, 4.9, 5)).toBe(true);
    expect(stepContainsX(4.9, 5, 5)).toBe(true);
    expect(stepContainsX(5, 5.1, 5)).toBe(true);
  });

  it("is false when the step misses the boundary x or does not move", () => {
    expect(stepContainsX(4, 4.5, 5)).toBe(false);
    expect(stepContainsX(5, 5, 5)).toBe(false);
    expect(stepContainsX(null, 5, 5)).toBe(false);
  });

  it("still counts a recorded crossing that sits a float hair before the step start", () => {
    expect(stepContainsX(9, 9.25, 8.999999999999773)).toBe(true);
    expect(stepContainsX(9.25, 9, 8.999999999999773)).toBe(true);
  });
});

describe("resolveBoundaryExit", () => {
  const bounds = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

  it("plays the matching edge when a visible step ends with no visible y and contains the border x", () => {
    expect(
      resolveBoundaryExit({
        prevX: 9.8,
        currX: 10.1,
        prevY: 9.8,
        currY: 10.1,
        bounds,
        topXs: [10],
        bottomXs: [-10],
      })
    ).toEqual({ top: true, bottom: false });

    expect(
      resolveBoundaryExit({
        prevX: -9.8,
        currX: -10.1,
        prevY: -9.8,
        currY: -10.1,
        bounds,
        topXs: [10],
        bottomXs: [-10],
      })
    ).toEqual({ top: false, bottom: true });
  });

  it("fires on the stepwise grid step that leaves y = yMax when the recorded x is a float hair below that grid point", () => {
    expect(
      resolveBoundaryExit({
        prevX: 9,
        currX: 9.25,
        prevY: 10,
        currY: 10.25,
        bounds,
        topXs: [8.999999999999773],
        bottomXs: [-10],
      })
    ).toEqual({ top: true, bottom: false });
  });

  it("does not fire when the step jumps to invisibility without containing a border x", () => {
    expect(
      resolveBoundaryExit({
        prevX: 0,
        currX: 0.25,
        prevY: 0,
        currY: null,
        bounds,
        topXs: [10],
        bottomXs: [-10],
      })
    ).toEqual({ top: false, bottom: false });
  });

  it("does not fire when the step starts already invisible or ends still visible", () => {
    expect(
      resolveBoundaryExit({
        prevX: 10.1,
        currX: 10.3,
        prevY: 10.1,
        currY: 10.3,
        bounds,
        topXs: [10],
        bottomXs: [-10],
      })
    ).toEqual({ top: false, bottom: false });

    expect(
      resolveBoundaryExit({
        prevX: 9.5,
        currX: 9.8,
        prevY: 9.5,
        currY: 9.8,
        bounds,
        topXs: [10],
        bottomXs: [-10],
      })
    ).toEqual({ top: false, bottom: false });
  });

  it("treats y on the closed visible interval as visible", () => {
    expect(isVisibleY(10, bounds)).toBe(true);
    expect(isVisibleY(-10, bounds)).toBe(true);
    expect(isVisibleY(10.0001, bounds)).toBe(false);
    expect(isVisibleY(null, bounds)).toBe(false);
  });
});

describe("resolveBoundaryEnter", () => {
  const bounds = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

  it("plays the matching edge when an invisible step ends with a visible y and contains the border x", () => {
    expect(
      resolveBoundaryEnter({
        prevX: 10.1,
        currX: 9.8,
        prevY: 10.1,
        currY: 9.8,
        bounds,
        topXs: [10],
        bottomXs: [-10],
      })
    ).toEqual({ top: true, bottom: false });

    expect(
      resolveBoundaryEnter({
        prevX: -10.1,
        currX: -9.8,
        prevY: -10.1,
        currY: -9.8,
        bounds,
        topXs: [10],
        bottomXs: [-10],
      })
    ).toEqual({ top: false, bottom: true });
  });

  it("also fires when the previous y was undefined and the step contains the border x", () => {
    expect(
      resolveBoundaryEnter({
        prevX: 10.1,
        currX: 9.8,
        prevY: null,
        currY: 9.8,
        bounds,
        topXs: [10],
        bottomXs: [-10],
      })
    ).toEqual({ top: true, bottom: false });
  });

  it("fires on the stepwise grid step that returns to y = yMax when the recorded x is a float hair below that grid point", () => {
    expect(
      resolveBoundaryEnter({
        prevX: 9.25,
        currX: 9,
        prevY: 10.25,
        currY: 10,
        bounds,
        topXs: [8.999999999999773],
        bottomXs: [-10],
      })
    ).toEqual({ top: true, bottom: false });
  });

  it("does not fire when the step becomes visible without containing a border x", () => {
    expect(
      resolveBoundaryEnter({
        prevX: 0,
        currX: 0.25,
        prevY: null,
        currY: 0.25,
        bounds,
        topXs: [10],
        bottomXs: [-10],
      })
    ).toEqual({ top: false, bottom: false });
  });

  it("does not fire when the step stays invisible or starts already visible", () => {
    expect(
      resolveBoundaryEnter({
        prevX: 10.1,
        currX: 10.3,
        prevY: 10.1,
        currY: 10.3,
        bounds,
        topXs: [10],
        bottomXs: [-10],
      })
    ).toEqual({ top: false, bottom: false });

    expect(
      resolveBoundaryEnter({
        prevX: 9.5,
        currX: 9.8,
        prevY: 9.5,
        currY: 9.8,
        bounds,
        topXs: [10],
        bottomXs: [-10],
      })
    ).toEqual({ top: false, bottom: false });
  });
});
