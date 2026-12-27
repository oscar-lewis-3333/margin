// Is everything drawn in a picture explained by the text it lies on? data: its pixels (RGBA).
// boxes: { x0, y0, x1, y1 } in pixels, one round each piece of text, wide enough to take in
// its fraction bars, roots and large brackets. Ink outside them is a drawing, or writing the
// PDF has no text for. A few stray pixels are not.
const PAPER = 200; // fainter than this is paper, tinted boxes and the soft edges of letters
const STRAY = 20;
const STRAY_SHARE = 0.01;

export function onlyText(data, width, height, boxes) {
  const covered = new Uint8Array(width * height);
  for (const { x0, y0, x1, y1 } of boxes) {
    const from = Math.max(0, Math.floor(x0));
    const to = Math.min(width, Math.ceil(x1));
    if (to <= from) continue;
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(height, Math.ceil(y1)); y++) covered.fill(1, y * width + from, y * width + to);
  }
  let ink = 0;
  let outside = 0;
  for (let i = 0; i < covered.length; i++) {
    if (Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) >= PAPER) continue;
    ink++;
    if (!covered[i]) outside++;
  }
  return ink > 0 && outside <= STRAY + ink * STRAY_SHARE;
}
