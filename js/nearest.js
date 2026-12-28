// The line beside a point in the blank of a page: where a highlight begun or ended there belongs.

const REACH = 4; // to either side, in line heights

// boxes: { left, top, right, bottom } of each piece of text. Gives { i, side } for the nearest one on the point's own
// line, side being where the point lies: "left", "right" or "over". Null if none is near.
export function nearestBox(boxes, x, y) {
  let best = null;
  let least = Infinity;
  boxes.forEach((r, i) => {
    const high = r.bottom - r.top;
    const dx = Math.max(r.left - x, x - r.right, 0);
    const dy = Math.max(r.top - y, y - r.bottom, 0);
    if (!high || dy > high / 2 || dx > high * REACH) return;
    const far = dx + dy * REACH; // the point's own line before the one above or below
    if (far >= least) return;
    least = far;
    best = { i, side: x <= r.left ? "left" : x >= r.right ? "right" : "over" };
  });
  return best;
}
