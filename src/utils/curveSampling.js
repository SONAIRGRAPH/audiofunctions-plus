// Samples a function graph for drawing. Replaces JSXGraph's own plotting, which
// decides from the two ends of an interval whether to skip it: a branch next to a
// pole vanished as soon as both ends were far outside the view.
//
// All decisions are made in pixels, with y limited to one view height above and
// below the view, so everything outside is cheap and poles stay finite.

// Largest distance in px between the drawn line and the curve.
const TOLERANCE_PX = 0.25;
// Halvings of a one pixel wide interval. Whatever still jumps after that is a
// discontinuity, not a steep curve.
const MAX_DEPTH = 40;
// Limits on the refinement. Without them, functions like sin(1/x) would be refined
// without end and freeze the page. A single pixel column may take many steps (the
// edge of ln(x) needs hundreds), but once the whole curve has used up its share it
// is dense everywhere, and the remaining columns get by with a few.
const MAX_REFINEMENTS_PER_COLUMN = 1000;
const MAX_REFINEMENTS_TOTAL = 100000;
const REDUCED_REFINEMENTS_PER_COLUMN = 40;
// Distance in px at which the two sides of a breakpoint are evaluated.
const BREAK_OFFSET_PX = 1e-6;

/**
 * @param {(x: number) => number} f - the function; anything but a finite number means undefined
 * @param {{xMin: number, xMax: number, yMin: number, yMax: number}} bounds - visible range
 * @param {{width: number, height: number}} size - drawing area in px
 * @param {number[]} breaks - x values where the definition changes. They are never
 *   evaluated themselves, so an isolated point does not become a spike.
 * @returns {{xs: number[], ys: number[]}} points of the line; NaN lifts the pen
 */
export function sampleCurve(f, bounds, size, breaks = []) {
  const { xMin, xMax, yMin, yMax } = bounds;
  const xs = [];
  const ys = [];
  const yRange = yMax - yMin;
  const columns = Math.max(2, Math.ceil(size.width));
  const pixel = (xMax - xMin) / columns;
  const pxPerUnit = size.height / yRange;
  if (!(pixel > 0) || !(pxPerUnit > 0)) return { xs, ys };

  const low = yMin - yRange;
  const high = yMax + yRange;
  const at = (x) => {
    let y;
    try {
      y = f(x);
    } catch {
      y = NaN;
    }
    const defined = typeof y === "number" && Number.isFinite(y);
    return { x, raw: defined ? y : NaN, y: defined ? Math.min(high, Math.max(low, y)) : NaN };
  };
  const isDefined = (p) => !Number.isNaN(p.y);

  const lift = () => {
    if (xs.length > 0 && !Number.isNaN(xs[xs.length - 1])) {
      xs.push(NaN);
      ys.push(NaN);
    }
  };
  const add = (p) => {
    xs.push(p.x);
    ys.push(p.y);
  };

  let refinements = 0; // left for the current pixel column
  let total = MAX_REFINEMENTS_TOTAL; // left for the whole curve

  // Adds everything after `a` up to and including `b`; `a` is already in the list.
  const connect = (a, b, depth) => {
    if (!isDefined(a) && !isDefined(b)) return;
    if (refinements <= 0 && isDefined(a) && isDefined(b)) {
      // Too dense to resolve: a solid stroke is what it looks like
      add(b);
      return;
    }
    // The first split is off-centre: an oscillation in step with the pixel grid
    // would look like a flat line at every pixel and at every midpoint.
    const split = depth === MAX_DEPTH ? 0.41 : 0.5;
    const x = a.x + (b.x - a.x) * split;
    const exhausted = refinements <= 0 || depth === 0 || x <= a.x || x >= b.x;

    if (!isDefined(a) || !isDefined(b)) {
      if (exhausted) {
        lift();
        if (isDefined(b)) add(b);
        return;
      }
    } else if (exhausted) {
      if (Math.abs(b.y - a.y) * pxPerUnit > 1) lift();
      add(b);
      return;
    }

    refinements--;
    const mid = at(x);
    if (isDefined(a) && isDefined(b) && isDefined(mid)) {
      const deviation = Math.abs(mid.y - (a.y + (b.y - a.y) * split)) * pxPerUnit;
      if (deviation <= TOLERANCE_PX) {
        add(b);
        return;
      }
    }
    connect(a, mid, depth - 1);
    connect(mid, b, depth - 1);
  };

  // One section without breakpoints
  const sampleSection = (from, to) => {
    if (!(from < to)) return; // breakpoints closer together than the offset
    const points = [at(from)];
    for (let i = Math.floor((from - xMin) / pixel) + 1; xMin + i * pixel < to; i++) {
      const x = xMin + i * pixel;
      if (x > from) points.push(at(x));
    }
    points.push(at(to));

    // A pole or peak between two pixels can lie entirely above its neighbours'
    // values. Climb it, so that its top becomes a point of its own.
    const all = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const [p, q, r] = [points[i - 1], points[i], points[i + 1]];
      const extra = r && isDefined(p) && isDefined(q) && isDefined(r) ? findPeak(p, q, r) : null;
      if (extra && extra.x < q.x) all.push(extra);
      all.push(q);
      if (extra && extra.x > q.x) all.push(extra);
    }

    if (isDefined(all[0])) add(all[0]);
    for (let i = 1; i < all.length; i++) {
      const allowed = total > 0 ? MAX_REFINEMENTS_PER_COLUMN : REDUCED_REFINEMENTS_PER_COLUMN;
      refinements = allowed;
      connect(all[i - 1], all[i], MAX_DEPTH);
      total -= allowed - refinements;
    }
  };

  const findPeak = (p, q, r) => {
    const sign = q.raw >= p.raw && q.raw >= r.raw ? 1 : q.raw <= p.raw && q.raw <= r.raw ? -1 : 0;
    if (sign === 0) return null;
    if (Math.abs(p.raw + r.raw - 2 * q.raw) * pxPerUnit < 1) return null;
    let [left, right] = [p.x, r.x];
    let best = q;
    for (let i = 0; i < 60; i++) {
      const a = at(left + (right - left) / 3);
      const b = at(right - (right - left) / 3);
      if (!isDefined(a) || !isDefined(b)) break;
      for (const c of [a, b]) if (sign * c.raw > sign * best.raw) best = c;
      if (sign * a.raw < sign * b.raw) left = a.x;
      else right = b.x;
    }
    return best === q ? null : best;
  };

  // Far from the origin the offset must stay larger than the rounding error of x
  const offset = Math.max(pixel * BREAK_OFFSET_PX, Math.max(Math.abs(xMin), Math.abs(xMax)) * 1e-14);
  const inner = [...new Set(breaks)]
    .filter((x) => x > xMin && x < xMax)
    .sort((a, b) => a - b);
  let from = breaks.includes(xMin) ? xMin + offset : xMin;
  for (const x of [...inner, null]) {
    const to = x === null ? (breaks.includes(xMax) ? xMax - offset : xMax) : x - offset;
    const last = ys.length - 1;
    if (last >= 0) {
      // Pieces that meet stay connected, everything else gets a gap
      const start = at(from);
      if (!(Math.abs(start.y - ys[last]) * pxPerUnit <= 1)) lift();
    }
    sampleSection(from, to);
    if (x !== null) from = x + offset;
  }

  return { xs, ys };
}

/**
 * The x values at which a piecewise definition switches.
 * @param {Array<[string, string]>} parts - functionDef of a piecewise function
 * @param {(text: string) => number} evaluate - evaluates a constant expression
 */
export function piecewiseBreaks(parts, evaluate) {
  const breaks = [];
  for (const [, condition] of parts) {
    for (const side of String(condition).split(/[<>=!]+/)) {
      const text = side.trim();
      if (!text || text === "x") continue;
      try {
        const value = evaluate(text);
        if (Number.isFinite(value)) breaks.push(value);
      } catch {
        // Not a constant: the sampling finds the jump on its own
      }
    }
  }
  return breaks;
}
