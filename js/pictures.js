// Pictures of the reader's own working (Hints › Check my working): read from
// a file, a paste or a drop, shrunk to what a model needs to read handwriting,
// with a small copy that is kept with the note.

const MAX_SIDE = 1600;   // pixels: enough for handwriting; a phone photo is often 4000 or more
const THUMB_SIDE = 320;  // the copy kept with the note
const MAX_BYTES = 25e6;  // a larger file is not worth decoding

// What the reader is told, as a plain sentence, when a file cannot be used.
export class CannotUsePicture extends Error {}

// Returns { dataUrl, mime, base64, width, height, thumb } (thumb: a small data URL).
export async function readPicture(file) {
  if (!file.type.startsWith("image/")) throw new CannotUsePicture("That file isn't a picture. Choose a photo or a screenshot.");
  if (file.size > MAX_BYTES) throw new CannotUsePicture("That picture is too large (over 25 MB). Choose a smaller one.");
  let bitmap;
  try {
    bitmap = await createImageBitmap(file); // turned upright as the camera recorded it
  } catch {
    // For example a phone's HEIC photo in a browser that cannot read HEIC.
    throw new CannotUsePicture("This picture couldn't be read. Save it as a JPEG or PNG and try again.");
  }
  try {
    return { ...draw(bitmap, MAX_SIDE, 0.85), thumb: draw(bitmap, THUMB_SIDE, 0.7).dataUrl };
  } finally {
    bitmap.close?.();
  }
}

function draw(bitmap, maxSide, quality) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.fillStyle = "#ffffff"; // a screenshot with see-through parts goes on white, as on paper
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  const picture = { dataUrl, mime: "image/jpeg", base64: dataUrl.slice(dataUrl.indexOf(",") + 1), width: canvas.width, height: canvas.height };
  canvas.width = canvas.height = 0;
  return picture;
}
