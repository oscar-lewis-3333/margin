// How large to draw a region for a picture: small ones larger (up to 3x, for legibility), large
// ones smaller so the longest side never passes maxSide. The floor only stops a huge page from
// being drawn as a speck.
export function regionScale(wide, tall, maxSide) {
  return Math.max(0.25, Math.min(3, maxSide / Math.max(wide, tall, 1)));
}
