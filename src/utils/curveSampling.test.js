import { describe, expect, it } from "vitest";
import { piecewiseBreaks, sampleCurve } from "./curveSampling";

const size = { width: 800, height: 600 };
const view = (yMin, yMax = yMin + 20, xMin = -10, xMax = 10) => ({ xMin, xMax, yMin, yMax });

const reported = (x) => (x <= 2 ? 1 / (2 - x) : x === 5 ? NaN : 2.8 + 0.35 * (x - 5) ** 3);
const cases = {
  "reported function": [reported, [2, 5]],
  "1/(1-x^2)": [(x) => 1 / (1 - x * x), []],
  "1/(1-x^2) on (-1,1)": [(x) => (x > -1 && x < 1 ? 1 / (1 - x * x) : NaN), [-1, 1]],
  "1/x": [(x) => 1 / x, []],
  "1/(x-0.7)": [(x) => 1 / (x - 0.7), []],
  "1/(x-0.7)^2": [(x) => 1 / (x - 0.7) ** 2, []],
  tan: [Math.tan, []],
  "20 sin(5x)": [(x) => 20 * Math.sin(5 * x), []],
  "-ln(x)": [(x) => -Math.log(x), []],
  "sqrt(x)": [Math.sqrt, []],
  floor: [Math.floor, []],
  "x^3-20x": [(x) => x ** 3 - 20 * x, []],
};

function segments({ xs, ys }) {
  const result = [];
  for (let i = 1; i < xs.length; i++) {
    if (![xs[i - 1], ys[i - 1], xs[i], ys[i]].some(Number.isNaN)) {
      result.push([xs[i - 1], ys[i - 1], xs[i], ys[i]]);
    }
  }
  return result;
}

describe("sampleCurve", () => {
  describe.each(Object.entries(cases))("%s", (_name, [f, breaks]) => {
    it.each([-60, -30, -10, 0, 7, 15, 23, 26, 40, 60])("draws all of the curve and nothing else from y=%d", (yMin) => {
      const b = view(yMin);
      const segs = segments(sampleCurve(f, b, size, breaks));
      const sx = size.width / (b.xMax - b.xMin);
      const sy = size.height / (b.yMax - b.yMin);

      // Every visible curve point is on the line
      let missing = 0;
      let k = 0;
      for (let x = b.xMin + 0.00037; x < b.xMax; x += 0.00313) {
        const y = f(x);
        if (!(y >= b.yMin && y <= b.yMax)) continue;
        while (k < segs.length && segs[k][2] < x) k++;
        const s = segs[k];
        if (!s || s[0] > x) { missing++; continue; }
        const [dx, dy] = [(s[2] - s[0]) * sx, (s[3] - s[1]) * sy];
        const [px, py] = [(x - s[0]) * sx, (y - s[1]) * sy];
        if (Math.abs(px * dy - py * dx) / (Math.hypot(dx, dy) || 1) > 1) missing++;
      }
      expect(missing).toBe(0);

      // No line is drawn across a pole or jump: visible points of the line are on the curve
      let wrong = 0;
      for (const s of segs) {
        for (const t of [0.25, 0.5, 0.75]) {
          let x = s[0] + t * (s[2] - s[0]);
          // Joining two pieces that meet is intended, even if the point itself is excluded
          if (breaks.some((v) => Math.abs(v - x) < 1e-7)) x += 1e-6;
          const y = s[1] + t * (s[3] - s[1]);
          if (y < b.yMin || y > b.yMax) continue;
          const near = [-1, 0, 1].map((d) => f(x + d / sx));
          const reach = 1.5 / sy;
          const ok = Math.abs(f(x) - y) <= reach
            || (y >= Math.min(...near) - reach && y <= Math.max(...near) + reach && s[2] - s[0] > 1e-9);
          if (!ok) wrong++;
        }
      }
      expect(wrong).toBe(0);
    });
  });

  // Same check on random views, from the closest zoom to the farthest, near and far
  // from the origin
  it("draws random views correctly", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const problems = [];
    for (let i = 0; i < 400; i++) {
      const p = Math.round((random() - 0.5) * 10 ** (1 + random() * 4) * 100) / 100;
      const [name, f, breaks] = [
        ["pole", (x) => 1 / (x - p), []],
        ["even pole", (x) => 1 / (x - p) ** 2, []],
        ["jump", (x) => (x < p ? 1 : 3), [p]],
        ["unknown jump", (x) => (x < p ? 1 : 3), []],
        ["isolated", (x) => (x < p ? 1 : x === p ? 5 : 1), [p]],
        ["edge", (x) => Math.sqrt(x - p), []],
        ["half pole", (x) => (x <= p ? 1 / (p - x) : x - p), [p]],
      ][i % 7];
      const w = 10 ** (random() * 3 - 1);
      const h = 10 ** (random() * 3 - 1);
      const xMin = p - w * random();
      const yMin = (random() - 0.3) * 50;
      const b = view(yMin, yMin + h, xMin, xMin + w);
      const { xs, ys } = sampleCurve(f, b, size, breaks);
      const sx = size.width / w;
      const sy = size.height / h;
      for (let k = 1; k < xs.length; k++) {
        if (xs[k] < xs[k - 1]) problems.push(`${name} ${i}: backwards`);
        const steep = Math.abs(ys[k] - ys[k - 1]) * sy;
        const crosses = xs[k - 1] < p && xs[k] > p;
        if (crosses && steep > 2 && name !== "even pole") problems.push(`${name} ${i}: line across`);
      }
      for (let j = 0; j < 300; j++) {
        const x = b.xMin + ((j + random()) / 300) * w;
        const y = f(x);
        if (!(y >= b.yMin && y <= b.yMax) || x === p) continue;
        let near = Infinity;
        for (let k = 1; k < xs.length; k++) {
          if (!(xs[k - 1] <= x + 2 / sx && xs[k] >= x - 2 / sx)) continue;
          const [dx, dy] = [(xs[k] - xs[k - 1]) * sx, (ys[k] - ys[k - 1]) * sy];
          const [px, py] = [(x - xs[k - 1]) * sx, (y - ys[k - 1]) * sy];
          const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
          near = Math.min(near, Math.hypot(px - t * dx, py - t * dy));
        }
        if (near > 1) { problems.push(`${name} ${i}: missing at ${x}`); break; }
      }
    }
    expect(problems).toEqual([]);
  });

  it("sees an oscillation that is in step with the pixels", () => {
    const { ys } = sampleCurve((x) => Math.sin(80 * Math.PI * x), view(-10), size);
    expect(Math.max(...ys)).toBeGreaterThan(0.9);
  });

  it("handles crowded, outside, duplicate and border breakpoints", () => {
    const breaks = [-10, 10, 0, 0, 1e-12, 2e-12, 50, -10 + 1e-12, 10 - 1e-12];
    const { xs } = sampleCurve((x) => x, view(-10), size, breaks);
    const real = xs.filter((x) => !Number.isNaN(x));
    expect(real.every((x, i) => i === 0 || x >= real[i - 1])).toBe(true);
    expect(real[0]).toBeCloseTo(-10, 6);
    expect(real[real.length - 1]).toBeCloseTo(10, 6);
  });

  it.each([[0, 0], [0, 600], [800, 0], [NaN, NaN]])("survives a hidden chart of %d x %d px", (width, height) => {
    expect(() => sampleCurve((x) => x, view(-10), { width, height })).not.toThrow();
  });

  it("draws a piece narrower than a pixel", () => {
    const f = (x) => (x > 2 && x < 2.001 ? 4 : NaN);
    expect(sampleCurve(f, view(-10), size, [2, 2.001]).ys.filter((y) => y === 4).length).toBeGreaterThan(1);
  });

  it("does not turn an isolated point into a spike", () => {
    const { ys } = sampleCurve((x) => (x === 5 ? 9 : 1), view(-10), size, [5]);
    expect(ys.filter((y) => !Number.isNaN(y)).every((y) => y === 1)).toBe(true);
    expect(ys.some(Number.isNaN)).toBe(false);
  });

  it("lifts the pen at a pole", () => {
    const { ys } = sampleCurve((x) => 1 / (x - 0.7), view(-10), size);
    expect(ys.filter(Number.isNaN)).toHaveLength(1);
  });

  it("returns nothing for a function that is undefined or throws", () => {
    expect(sampleCurve(() => NaN, view(-10), size).xs).toEqual([]);
    expect(sampleCurve(() => { throw new Error("x"); }, view(-10), size).xs).toEqual([]);
  });

  it.each([
    ["sin(1/x)", (x) => Math.sin(1 / x)],
    ["tan(1/x)", (x) => Math.tan(1 / x)],
    ["sin(100000x)", (x) => Math.sin(100000 * x)],
  ])("limits the work for %s", (_name, f) => {
    let calls = 0;
    sampleCurve((x) => { calls++; return f(x); }, view(-10), size);
    expect(calls).toBeLessThan(size.width * 800);
  });

  it("stays small enough to redraw while panning", () => {
    let calls = 0;
    sampleCurve((x) => { calls++; return Math.tan(x); }, view(-10), { width: 1600, height: 900 });
    expect(calls).toBeLessThan(20000);
  });
});

describe("piecewiseBreaks", () => {
  it("reads all kinds of conditions", () => {
    const parts = [["x", "x<=2"], ["x", " 2 < x<5"], ["x", "x==7"], ["x", "x!=8"], ["x", "9<=x"]];
    expect(piecewiseBreaks(parts, Number)).toEqual([2, 2, 5, 7, 8, 9]);
  });
});
