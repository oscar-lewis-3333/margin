// The queue of requests to the model: one runs at a time, and any can be stopped or dropped.

// Requests run one at a time (free tiers limit requests per minute), in the
// order asked: a later one waits its turn instead of replacing the one before.
// A job: { ctrl, entry, undo }; undo puts its fold back when it is stopped.
export const jobs = new Set(); // every job asked and not finished, waiting or active
let queue = Promise.resolve();
// Resolves when it is this job's turn, with a function to call when it is done.
export function takeTurn() {
  let release;
  const done = new Promise((resolve) => { release = resolve; });
  const ready = queue;
  queue = queue.then(() => done);
  return ready.then(() => release);
}

// What a promise gives, or null once the request is stopped. PDF.js never answers about a PDF that has been closed,
// and a request still waiting for it would keep its turn for good.
export const orStopped = (promise, signal) => Promise.race([promise, new Promise((resolve) => {
  if (signal.aborted) resolve(null);
  else signal.addEventListener("abort", () => resolve(null), { once: true });
})]);

// Stop a job (the Stop button, Compare models): its fold goes back as it was.
export function stopJob(job) {
  if (!job || job.stopped) return;
  job.stopped = true;
  job.ctrl.abort();
  job.undo();
}
// A note removed, or another PDF opened: its requests are dropped, quietly.
export function dropJobs(entry = null, mode = null) {
  for (const job of jobs) {
    if (entry && job.entry !== entry) continue;
    if (mode && job.mode !== mode) continue;
    job.stopped = true;
    job.ctrl.abort();
  }
}
