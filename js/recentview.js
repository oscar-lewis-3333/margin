// The recent PDFs (recent.js) as rows: on the start screen, and behind the arrow beside Open PDF.
import * as recent from "./recent.js";
import { tallyFor } from "./store.js";
import { shortDate } from "./replyutil.js";
import { closingMenu } from "./menu.js";

const SHOWN = 5; // on the start screen, until "Show more"

export const titleOf = (name) => name.replace(/\.pdf$/i, "") || name;

// tally: { notes, cards } (store.js), or nothing if it is not known.
export function detailOf(item, tally) {
  const notes = tally?.notes ? `${tally.notes} note${tally.notes === 1 ? "" : "s"}` : "";
  return [
    item.pages ? `Page ${item.page} of ${item.pages}` : "",
    notes,
    tally?.cards ? "flashcards" : "",
    item.kept || item.sample ? `opened ${shortDate(item.openedAt)}` : "you will be asked for the file",
  ].filter(Boolean).join(" · ");
}

// copyGone: whether the browser deleted its copy when told to.
export function removedWords(item, tally, copyGone = true) {
  const copy = !item.kept ? "" : copyGone ? " and deleted this browser's copy" : ", but this browser would not delete its copy";
  const { notes = 0, cards = 0 } = tally || {};
  const left = [notes && (notes === 1 ? "Its note" : `Its ${notes} notes`), cards && (notes ? "its flashcards" : "Its flashcards")].filter(Boolean).join(" and ");
  const are = notes === 1 && !cards ? "is" : "are";
  return `Removed “${titleOf(item.name)}” from this list${copy}.` + (left ? ` ${left} ${are} still saved here.` : "");
}

export const askAgainWords = (item) =>
  "Choose the same file again to " + (item.page > 1 ? `go back to page ${item.page}.` : "open it.");

// onOpen(item): a row was pressed. openDoc(): the open PDF's id, or null when none is open. onRows(): the list on the
// start screen came or went.
export function createRecentView({ onOpen, openDoc, onRows }) {
  const $ = (id) => document.getElementById(id);
  const menu = $("recentMenu");
  const tallies = new Map(); // id -> how many notes it has
  const gone = new Map();    // id -> { item, removal, words }: removed here, its row now saying so
  let asked = null;          // the row whose file the reader is being asked for
  let all = false;           // "Show more" was pressed

  const el = (tag, className, text = "") => Object.assign(document.createElement(tag), { className, textContent: text });
  const button = (className, key, text, run) => {
    const b = el("button", className, text);
    b.type = "button";
    b.dataset.key = key;
    // The second half of a double-click falls on whatever has taken the button's place: it is not a press on that.
    b.addEventListener("click", (e) => { if (e.detail < 2) run(); });
    return b;
  };

  function rowOf(item) {
    const row = el("li", "recent-row");
    const left = gone.get(item.id);
    if (left) {
      row.classList.add("recent-gone");
      const words = el("p", "", left.words);
      words.id = "gone-" + item.id;
      const undo = button("btn small", "undo:" + item.id, "Undo", () => putBack(item));
      undo.setAttribute("aria-describedby", words.id); // the focus goes to it, so the message is read out
      row.append(words, undo);
      return row;
    }
    const title = titleOf(item.name);
    const open = button("recent-open", "open:" + item.id, "", () => onOpen(item));
    const name = el("span", "recent-name", title);
    name.title = title;
    open.append(name, el("span", "recent-detail", asked === item.id ? askAgainWords(item) : detailOf(item, tallies.get(item.id))));
    const x = button("btn icon plain recent-remove", "remove:" + item.id, "×", () => takeOff(item));
    x.setAttribute("aria-label", `Remove ${title} from this list`);
    row.append(open, x);
    return row;
  }

  // Drawn again only when its words change, so another tab's saving never takes the focus away.
  function draw(list, items, focus) {
    const words = JSON.stringify(items.map((item) => gone.get(item.id)?.words
      || [item.id, item.name, asked === item.id ? askAgainWords(item) : detailOf(item, tallies.get(item.id))]));
    if (list.drawn === words && !focus) return;
    const key = focus || (list.contains(document.activeElement) ? document.activeElement.dataset.key : "");
    list.drawn = words;
    list.replaceChildren(...items.map(rowOf));
    if (key) [...list.querySelectorAll("button")].find((b) => b.dataset.key === key)?.focus();
  }

  function refresh(focus = "") {
    const listed = recent.list();
    for (const [id, { removal }] of gone) if (!removal.valid() || listed.some((r) => r.id === id)) gone.delete(id);
    const rows = [...listed, ...[...gone.values()].map((g) => g.item)].sort((a, b) => b.openedAt - a.openedAt);
    const doc = openDoc();
    if ($("recent").hidden !== !rows.length) {
      $("recent").hidden = !rows.length;
      onRows();
    }
    if (!doc) {
      draw($("recentList"), all ? rows : rows.slice(0, SHOWN), focus);
      $("recentMore").hidden = all || rows.length <= SHOWN;
      $("recentMore").textContent = `Show ${rows.length - SHOWN} more`;
    }
    const others = rows.filter((r) => r.id !== doc);
    const held = menu.contains(document.activeElement);
    menu.hidden = !doc || !others.length;
    if (held && menu.hidden) $("openBtn").focus(); // its last row has gone
    if (doc) draw($("recentMenuList"), others, focus);
  }

  async function count() {
    await Promise.all(recent.list().map(async ({ id }) => {
      try { tallies.set(id, await tallyFor(id)); } catch { /* left out of the row */ }
    }));
    refresh();
  }

  async function takeOff(item) {
    const now = recent.list().find((r) => r.id === item.id) || item; // its copy may have been made since the row was drawn
    const removal = recent.remove(item.id);
    if (!removal) { refresh(); return; } // another tab got there first
    const entry = { item: now, removal, words: removedWords(now, tallies.get(item.id)) };
    gone.set(item.id, entry);
    refresh("undo:" + item.id);
    if (await removal.done) return;
    entry.words = removedWords(now, tallies.get(item.id), false);
    refresh();
  }
  async function putBack(item) {
    const entry = gone.get(item.id);
    if (!entry) return;
    await entry.removal.undo();
    gone.delete(item.id);
    refresh("open:" + item.id);
  }

  $("recentMore").addEventListener("click", () => {
    const next = recent.list()[SHOWN];
    all = true;
    refresh(next ? "open:" + next.id : ""); // the button is gone: on to what it brought
  });
  // Left open for × and Undo, and for a row that goes on to say which file to choose.
  const stays = (b) => !b.classList.contains("recent-open") || !!recent.list().some((r) => "open:" + r.id === b.dataset.key && !r.kept && !r.sample);
  closingMenu(menu, { stays, onClose: () => { gone.clear(); refresh(); } });
  menu.addEventListener("toggle", () => { if (menu.open) count(); });
  recent.watch(() => refresh());
  // Another tab may have added or deleted notes meanwhile.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) count(); });
  recent.tidy().catch(() => { /* tried again at the next visit */ });
  refresh();
  count();

  return {
    refresh,
    count,
    // The reader is being asked for this PDF's file (null: no longer).
    asking(item) { asked = item?.id || null; refresh(); },
    // A PDF has been opened: the menu closes, and what was removed before it stays removed.
    settle() { menu.open = false; gone.clear(); asked = null; all = false; },
  };
}
