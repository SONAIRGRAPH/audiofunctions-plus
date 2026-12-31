/**
 * Where a function meets the top or bottom of the current chart.
 *
 * These x values belong to the visible y-range: pan, zoom, or a new definition
 * moves the edges, so the lists are rebuilt from the current bounds. Exploration
 * then asks whether a step from a visible y to no visible y contains one of them.
 */

/** Sample spacing as a fraction of the visible x-range. */
export const SAMPLE_RATIO = 0.001;
/** Absolute floor so tiny ranges do not collapse the sample step to 0. */
export const SAMPLE_FLOOR = 1e-9;
/** Equality window as a fraction of the visible y-range. */
export const Y_TOLERANCE_RATIO = 1e-8;
/** Absolute floor for the y equality window. */
export const Y_TOLERANCE_FLOOR = 1e-12;
/** Bisection steps used to refine a straddled border crossing. */
export const BISECT_ITERATIONS = 40;

const finiteY = (value) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const yTolerance = (bounds) => {
  const yRange = Math.abs((bounds?.yMax ?? 0) - (bounds?.yMin ?? 0));
  return Math.max(yRange * Y_TOLERANCE_RATIO, Y_TOLERANCE_FLOOR);
};

const sampleStep = (bounds) => {
  const xRange = Math.abs((bounds?.xMax ?? 0) - (bounds?.xMin ?? 0));
  return Math.max(xRange * SAMPLE_RATIO, SAMPLE_FLOOR);
};

const readY = (evaluateY, x) => {
  try {
    return finiteY(evaluateY(x));
  } catch {
    return null;
  }
};

const near = (y, target, tolerance) =>
  y !== null && Math.abs(y - target) <= tolerance;

const straddles = (y0, y1, target, tolerance) => {
  if (y0 === null || y1 === null) return false;
  if (near(y0, target, tolerance) || near(y1, target, tolerance)) return false;
  return (y0 - target) * (y1 - target) < 0;
};

const refineExtremum = (evaluateY, left, right, maximize) => {
  let lo = left;
  let hi = right;

  for (let i = 0; i < BISECT_ITERATIONS; i += 1) {
    const third = (hi - lo) / 3;
    const x1 = lo + third;
    const x2 = hi - third;
    const y1 = readY(evaluateY, x1);
    const y2 = readY(evaluateY, x2);
    if (y1 === null || y2 === null) {
      return null;
    }
    if (maximize ? y1 < y2 : y1 > y2) {
      lo = x1;
    } else {
      hi = x2;
    }
  }

  const x = (lo + hi) / 2;
  const y = readY(evaluateY, x);
  return y === null ? null : { x, y };
};

const bisectCrossing = (evaluateY, left, right, target, tolerance) => {
  let lo = left;
  let hi = right;
  let yLo = readY(evaluateY, lo);

  for (let i = 0; i < BISECT_ITERATIONS; i += 1) {
    const mid = (lo + hi) / 2;
    const yMid = readY(evaluateY, mid);
    if (yMid === null) {
      return null;
    }
    if (near(yMid, target, tolerance)) {
      return mid;
    }
    if (yLo === null) {
      return null;
    }
    if ((yLo - target) * (yMid - target) <= 0) {
      hi = mid;
    } else {
      lo = mid;
      yLo = yMid;
    }
  }

  const x = (lo + hi) / 2;
  return near(readY(evaluateY, x), target, tolerance) ? x : null;
};

const pushUnique = (xs, x, minDistance) => {
  if (!Number.isFinite(x)) return;
  if (xs.some((existing) => Math.abs(existing - x) <= minDistance)) return;
  xs.push(x);
};

/**
 * Every x in the current view where `evaluateY` equals yMax or yMin.
 *
 * @param {(x: number) => number | null | undefined} evaluateY
 * @param {{ xMin: number, xMax: number, yMin: number, yMax: number }} bounds
 * @returns {{ topXs: number[], bottomXs: number[] }}
 */
export function findBoundaryCrossings(evaluateY, bounds) {
  const topXs = [];
  const bottomXs = [];

  if (typeof evaluateY !== "function" || !bounds) {
    return { topXs, bottomXs };
  }

  const { xMin, xMax, yMin, yMax } = bounds;
  if (![xMin, xMax, yMin, yMax].every(Number.isFinite) || xMax === xMin) {
    return { topXs, bottomXs };
  }

  const step = sampleStep(bounds);
  const tolerance = yTolerance(bounds);
  const mergeDistance = step / 2;
  const start = Math.min(xMin, xMax);
  const end = Math.max(xMin, xMax);

  let prevX = start;
  let prevY = readY(evaluateY, prevX);
  let prevPrevY = null;
  let prevPrevX = null;

  const considerExact = (x, y) => {
    if (near(y, yMax, tolerance)) pushUnique(topXs, x, mergeDistance);
    if (near(y, yMin, tolerance)) pushUnique(bottomXs, x, mergeDistance);
  };

  const considerTouch = (left, right) => {
    const peak = refineExtremum(evaluateY, left, right, true);
    if (peak && peak.y <= yMax + tolerance && near(peak.y, yMax, tolerance)) {
      pushUnique(topXs, peak.x, mergeDistance);
    }
    const trough = refineExtremum(evaluateY, left, right, false);
    if (trough && trough.y >= yMin - tolerance && near(trough.y, yMin, tolerance)) {
      pushUnique(bottomXs, trough.x, mergeDistance);
    }
  };

  considerExact(prevX, prevY);

  for (let x = start + step; x < end + step / 2; x += step) {
    const sampleX = x > end ? end : x;
    const y = readY(evaluateY, sampleX);
    considerExact(sampleX, y);

    if (straddles(prevY, y, yMax, tolerance)) {
      const crossing = bisectCrossing(evaluateY, prevX, sampleX, yMax, tolerance);
      if (crossing !== null) pushUnique(topXs, crossing, mergeDistance);
    }
    if (straddles(prevY, y, yMin, tolerance)) {
      const crossing = bisectCrossing(evaluateY, prevX, sampleX, yMin, tolerance);
      if (crossing !== null) pushUnique(bottomXs, crossing, mergeDistance);
    }

    if (
      prevPrevY !== null &&
      prevY !== null &&
      y !== null &&
      prevY >= prevPrevY &&
      prevY >= y
    ) {
      considerTouch(prevPrevX, sampleX);
    }
    if (
      prevPrevY !== null &&
      prevY !== null &&
      y !== null &&
      prevY <= prevPrevY &&
      prevY <= y
    ) {
      considerTouch(prevPrevX, sampleX);
    }

    prevPrevX = prevX;
    prevPrevY = prevY;
    prevX = sampleX;
    prevY = y;
    if (sampleX === end) break;
  }

  topXs.sort((a, b) => a - b);
  bottomXs.sort((a, b) => a - b);
  return { topXs, bottomXs };
}

/** Float slack so a recorded crossing a hair beside a grid point still counts. */
const STEP_CONTAINS_EPS = 1e-9;

/**
 * True when the exploration step from prevX to currX contains boundaryX.
 * Landing on the boundary counts; a stationary frame does not.
 * A tiny epsilon covers bisection landing just beside a stepwise grid x.
 */
export function stepContainsX(prevX, currX, boundaryX) {
  if (!Number.isFinite(prevX) || !Number.isFinite(currX) || !Number.isFinite(boundaryX)) {
    return false;
  }
  if (prevX === currX) return false;
  const lo = Math.min(prevX, currX);
  const hi = Math.max(prevX, currX);
  return boundaryX >= lo - STEP_CONTAINS_EPS && boundaryX <= hi + STEP_CONTAINS_EPS;
}

/**
 * True when y is finite and inside the closed visible interval.
 */
export function isVisibleY(y, bounds) {
  return (
    typeof y === "number" &&
    Number.isFinite(y) &&
    y >= bounds.yMin &&
    y <= bounds.yMax
  );
}

/**
 * Which border earcons this exploration step should raise for one function.
 *
 * @returns {{ top: boolean, bottom: boolean }}
 */
export function resolveBoundaryExit({
  prevX,
  currX,
  prevY,
  currY,
  bounds,
  topXs = [],
  bottomXs = [],
}) {
  const result = { top: false, bottom: false };
  if (!bounds || !isVisibleY(prevY, bounds) || isVisibleY(currY, bounds)) {
    return result;
  }

  result.top = topXs.some((x) => stepContainsX(prevX, currX, x));
  result.bottom = bottomXs.some((x) => stepContainsX(prevX, currX, x));
  return result;
}

/**
 * Which re-entry earcons this exploration step should raise for one function.
 *
 * @returns {{ top: boolean, bottom: boolean }}
 */
export function resolveBoundaryEnter({
  prevX,
  currX,
  prevY,
  currY,
  bounds,
  topXs = [],
  bottomXs = [],
}) {
  const result = { top: false, bottom: false };
  if (!bounds || isVisibleY(prevY, bounds) || !isVisibleY(currY, bounds)) {
    return result;
  }

  result.top = topXs.some((x) => stepContainsX(prevX, currX, x));
  result.bottom = bottomXs.some((x) => stepContainsX(prevX, currX, x));
  return result;
}
