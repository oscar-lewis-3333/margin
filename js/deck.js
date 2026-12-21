// The order of the review deck: which cards are still to come, and which one is in view.
// A card marked got is out of the round; the marks are saved by the caller, on the card objects.
const AGAIN_AFTER = 3; // "Again" brings a card back after this many others

export function createDeck(random = Math.random) {
  let all = []; // every card, in page order: [{ key, ... }]
  let queue = []; // keys still to come
  let at = 0;
  let shuffled = false;

  const inPageOrder = (a, b) => all.findIndex((c) => c.key === a) - all.findIndex((c) => c.key === b);
  const wrap = () => { if (at >= queue.length) at = 0; };

  // The cards there are now. Ones already in the deck keep their places; new ones are slotted in.
  function set(cards) {
    const current = queue[at];
    all = cards;
    const there = new Set(cards.filter((c) => !c.got).map((c) => c.key));
    queue = queue.filter((key) => there.has(key));
    const starting = !queue.length;
    for (const { key, got } of cards) {
      if (queue.includes(key) || got) continue;
      const later = queue.findIndex((other) => inPageOrder(other, key) > 0);
      queue.splice(shuffled ? Math.floor(random() * (queue.length + 1)) : later < 0 ? queue.length : later, 0, key);
    }
    // A round that starts afresh begins with the cards marked Again.
    const marked = (key) => (all.find((c) => c.key === key).again ? 0 : 1);
    if (starting && !shuffled) queue.sort((a, b) => marked(a) - marked(b));
    if (queue.includes(current)) at = queue.indexOf(current);
    wrap();
  }

  return {
    set,
    current: () => all.find((c) => c.key === queue[at]) || null,
    get at() { return at; },
    get left() { return queue.length; },
    get total() { return all.length; },
    get shuffled() { return shuffled; },
    go(step) { at = Math.min(Math.max(at + step, 0), Math.max(queue.length - 1, 0)); },
    // Bring a card into view, if it is still in the round.
    show(key) {
      const i = queue.indexOf(key);
      if (i >= 0) at = i;
      return i >= 0;
    },
    gotIt() {
      if (!queue.length) return;
      const [done] = queue.splice(at, 1);
      all.find((c) => c.key === done).got = true;
      wrap();
    },
    again() {
      if (!queue.length) return;
      const [key] = queue.splice(at, 1);
      queue.splice(Math.min(at + AGAIN_AFTER, queue.length), 0, key);
      // At the end of the deck it would be back at once: go round to the start instead.
      if (queue[at] === key && queue.length > 1) at = 0;
    },
    shuffle(on) {
      shuffled = on;
      if (!on) queue.sort(inPageOrder);
      else {
        for (let i = queue.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [queue[i], queue[j]] = [queue[j], queue[i]];
        }
      }
      at = 0;
    },
    // A new round, with every card back in.
    restart() {
      for (const card of all) card.got = card.again = false;
      queue = [];
      at = 0;
      set(all);
      if (shuffled) this.shuffle(true);
    },
  };
}
