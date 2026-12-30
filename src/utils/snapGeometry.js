/**
 * Point-of-interest snap geometry.
 *
 * The snap window is a fraction of the currently visible x-range, so a POI
 * occupies the same share of the chart at every zoom level. Pixel size and
 * chart width do not enter the calculation.
 *
 * Snapping is directional: a POI may pull the cursor only when it lies ahead
 * of the current movement. Continuing past a POI therefore cannot drag the
 * cursor back onto it.
 */

/** Fraction of the visible x-range used as the snap window. */
export const SNAP_RATIO = 0.004;
/** Absolute floor so tiny ranges and float noise do not collapse the window to 0. */
export const SNAP_FLOOR = 1e-9;

/**
 * Snap radius in graph units for the current view.
 * @param {{ xMin: number, xMax: number }} bounds
 * @returns {number}
 */
export function snapWindow(bounds) {
  const xRange = Math.abs((bounds?.xMax ?? 0) - (bounds?.xMin ?? 0));
  return Math.max(xRange * SNAP_RATIO, SNAP_FLOOR);
}

/**
 * Direction of travel from one requested x to the next.
 * @param {number} previousX
 * @param {number} currentX
 * @returns {1 | -1 | 0} 1 right, -1 left, 0 unknown or stationary
 */
export function movementDirection(previousX, currentX) {
  if (!Number.isFinite(previousX) || !Number.isFinite(currentX)) {
    return 0;
  }
  if (currentX > previousX) return 1;
  if (currentX < previousX) return -1;
  return 0;
}

/**
 * Carry x onto the nearest point of interest that lies ahead in `direction`
 * and inside the snap window. Distances equal to `snapX` stay unsnapped,
 * matching the previous strict less-than test. Non-finite POI coordinates
 * are ignored. A missing or zero direction does not snap.
 *
 * @param {number} x requested cursor x
 * @param {number[]} poiXs x-coordinates of points of interest
 * @param {number} snapX snap radius from snapWindow()
 * @param {1 | -1 | 0} direction movement direction from movementDirection()
 * @returns {number} snapped x, or the original x when nothing ahead is close enough
 */
export function snapToNearestPoi(x, poiXs, snapX, direction) {
  if (!Number.isFinite(x) || !Array.isArray(poiXs) || poiXs.length === 0) {
    return x;
  }
  if (!Number.isFinite(snapX) || snapX <= 0) {
    return x;
  }
  if (direction !== 1 && direction !== -1) {
    return x;
  }

  let nearestX = x;
  let nearestDistance = snapX;

  for (const poiX of poiXs) {
    if (!Number.isFinite(poiX)) continue;
    if (direction === 1 && !(poiX > x)) continue;
    if (direction === -1 && !(poiX < x)) continue;
    const distance = Math.abs(poiX - x);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestX = poiX;
    }
  }

  return nearestX;
}
