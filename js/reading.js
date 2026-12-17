// A box, or a highlight being summarised, that covers several pages: what is
// sent for it. One request holds them when the provider takes that much.
// Otherwise they are read in parts first, and the answer is made from the notes.

import { readingRequest } from "./prompt.js";
import { ProviderError } from "./providers/errors.js";

const DEFAULT_READS = { pictures: 8, bytes: 17e6, chars: 60000 };
const RATE_WAIT_MS = 21000; // free limits are per minute
const RATE_TRIES = 5;
const MOST_ROUNDS = 5; // of shortening notes that are themselves too long

// Why these pages cannot be read: a plain sentence for the reader.
export class CannotRead extends Error {}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
  });
}

// Runs a request again while it meets a per-minute limit. The request after
// reading in parts needs this too: the reading has usually used that minute up.
export async function waitingForLimit(run, signal, onWait) {
  for (let tries = 1; ; tries++) {
    try {
      return await run();
    } catch (err) {
      if (!(err instanceof ProviderError) || err.kind !== "rate" || tries >= RATE_TRIES) throw err;
      onWait();
      await wait(RATE_WAIT_MS, signal);
    }
  }
}

// Cut at a space, so no word or number is split between two requests.
function cut(text, most) {
  const out = [];
  let rest = text;
  while (rest.length > most) {
    const space = rest.lastIndexOf(" ", most);
    const at = space > most / 2 ? space : most;
    out.push(rest.slice(0, at));
    rest = rest.slice(at).trimStart();
  }
  out.push(rest);
  return out;
}

// items: [{ page, region, text, picture }], split into what fits in one request each.
// Decided before any picture is drawn, so saved notes are found without drawing.
export function batchesOf(items, { pictures, chars }) {
  const batches = [];
  let batch = [];
  let shown = 0;
  let length = 0;
  for (const item of items) {
    cut(item.text, chars).forEach((text, i) => {
      const picture = item.picture && i === 0;
      if (batch.length && ((picture && shown >= pictures) || length + text.length > chars)) {
        batches.push(batch);
        batch = [];
        shown = 0;
        length = 0;
      }
      batch.push({ ...item, text, picture });
      if (picture) shown++;
      length += text.length;
    });
  }
  if (batch.length) batches.push(batch);
  return batches;
}

export const labelled = (items) =>
  items.filter((i) => i.text).map((i) => `[Page ${i.page}]\n${i.text}`).join("\n\n");

const pagesOf = (items) => {
  const first = items[0].page;
  const last = items[items.length - 1].page;
  return first === last ? `page ${first}` : `pages ${first} to ${last}`;
};

// parts: [{ page, region, text }]. canSee: pictures may be sent.
// notesOnly: the answering model cannot see pictures, so they are always read first.
// oneGo: the reply needs the pages themselves (LaTeX), so notes will not do.
// cache: { key(request), get(key), put(key, result) }.
// Resolves with { images } (send them with the lines) or { notes, requests }.
export async function readPages({ parts, viewer, provider, apiKey, option, canSee, notesOnly = false, oneGo = false, pagesPerRequest, cache, signal, onProgress }) {
  const reads = { ...DEFAULT_READS, ...provider.reads };
  if (pagesPerRequest) reads.pictures = pagesPerRequest;
  const chars = canSee ? reads.chars : reads.textChars || reads.chars;
  const check = () => {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  };

  let items = parts.map((part) => ({ ...part, picture: canSee }));
  if (!canSee) {
    // Leaving a scanned page out would give an answer that looks complete and is not.
    const unseen = [];
    for (const part of parts) {
      check();
      if (!part.text && !(await viewer.isBlank(part.page, part.region))) unseen.push(part);
    }
    if (unseen.length) {
      throw new CannotRead(
        `The model in use cannot read pictures, and ${unseen.length === 1 ? `page ${unseen[0].page} has` : `${unseen.length} of these pages have`} no text it could read instead. ` +
        "Choose a model that reads pictures, or another provider, in Settings.",
      );
    }
    items = items.filter((item) => item.text);
  }

  const bytes = Math.floor(reads.bytes / reads.pictures); // each picture's share of one request
  async function picturesOf(batch) {
    const images = [];
    for (const item of batch) {
      if (!item.picture) continue;
      check();
      images.push({ ...(await viewer.captureRegion(item.page, item.region, 1400, bytes)), page: item.page });
    }
    check();
    return images;
  }

  const batches = batchesOf(items, { pictures: reads.pictures, chars });
  if (batches.length === 1 && !(notesOnly && canSee)) return { images: await picturesOf(batches[0]) };
  if (oneGo) {
    throw new CannotRead("That is too many pages to convert to LaTeX at once with this model. Draw a box over fewer pages.");
  }

  function ask(system, user, images, where) {
    return waitingForLimit(() => {
      check();
      onProgress(`Reading ${where}`);
      return provider.explain({ system, user, images, key: apiKey, variant: option.id, signal, onText: () => {} });
    }, signal, () => onProgress(`${provider.name}'s limit for this minute is reached. Waiting, then reading ${where}`));
  }

  let requests = 0;
  async function notesOn(batch, i, count, again) {
    const where = again ? `the notes, part ${i + 1} of ${count}` : `${pagesOf(batch)} (part ${i + 1} of ${count})`;
    onProgress(`Reading ${where}`);
    const shown = batch.filter((item) => item.picture);
    const { system, user } = readingRequest({
      text: again ? batch.map((item) => item.text).join("\n\n") : labelled(batch),
      pictured: shown.map((item) => item.page),
      pages: pagesOf(batch),
      again,
    });
    const key = await cache.key({ system, user, regions: shown.map((item) => [item.page, item.region]) });
    const saved = key ? await cache.get(key) : null;
    check();
    if (saved) return saved.text.trim();
    const result = await ask(system, user, await picturesOf(batch), where);
    check();
    if (!result?.text?.trim()) throw new ProviderError("empty", "no notes came back");
    requests++;
    if (key && !result.cutOff) await cache.put(key, result); // half-read pages are read again next time
    return result.text.trim();
  }

  let notes = [];
  for (let i = 0; i < batches.length; i++) {
    notes.push(`[Notes on ${pagesOf(batches[i])}]\n${await notesOn(batches[i], i, batches.length, false)}`);
  }
  for (let round = 0; notes.join("\n\n").length > chars; round++) {
    if (round === MOST_ROUNDS) throw new ProviderError("toolarge", "the notes on the pages stayed too long");
    const again = batchesOf(notes.map((text) => ({ page: parts[0].page, text, picture: false })), { pictures: reads.pictures, chars });
    const shorter = [];
    for (let i = 0; i < again.length; i++) shorter.push(await notesOn(again[i], i, again.length, true));
    notes = shorter;
  }
  return { images: [], notes: notes.join("\n\n"), requests };
}
