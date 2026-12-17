// The providers, free ones first, and which one is in use.
// Every provider is one small file with the same shape:
//   id, name          short id and the name shown to people
//   free              true if it can be used without paying
//   summary           one or two plain sentences on what it is good for
//   keyUrl, keyHelp   where to get a key, and one plain sentence about it
//   manualByDefault, autoNote   (optional) highlights wait for "Explain"
//                     unless the person turns automatic on, and why
//   signIn            (optional) { label, available(), start(), finish(params) }:
//                     a browser sign-in that yields a key without pasting one
//   usableModels(key) (optional) models marked usable or not for this key
//   models            [{ id, label, image, contextChars }], the default first.
//                     image: can it read pictures. contextChars: how much
//                     earlier text may be sent with a request.
//   reads             the most one request may hold when a box or highlight
//                     covers several pages: { pictures, bytes (of base64, all
//                     pictures together), chars, textChars (with no pictures) }
//   deepImage         (optional) false: "Think harder" cannot read pictures
//   deepLabel         the model used by "Think harder" by default
//   deepModels        [{ id, label, model, fallback }] for "Think harder", the
//                     default first; fallback: may switch to deepFallbackLabel
//   deepFallbackAfterMs, deepFallbackLabel   (optional) if "Think harder" has
//                     not started after this long, explain() is called again
//                     with deep: "fallback"
//   explain({ system, user, turns, parts, stable, image, pageImage, images, key, signal, deep, variant, deepVariant, onText })
//                     turns (optional): a chat's messages after `user`,
//                     [{ role: "assistant" | "user", text }], alternating and
//                     ending with the question to answer; pictures stay with `user`
//                     pageImage (optional): the whole page, sent after image
//                     images (optional): a picture for each of several pages, sent last
//                     -> { text, model, thinking, streamed, thinkingRetry, fallbackReason, cache, cutOff }
//                     cutOff: the reply did not finish (length limit, filter, stream ended early).
//                     A failure after some text arrived carries it as err.partial.
//                     parts joined are `user`; the first `stable` parts are
//                     unchanged from one request to the next (for caching)
//                     variant is a models[].id, deepVariant a deepModels[].id; onText(delta) is called as text arrives;
//                     failures are thrown as ProviderError (see errors.js)
//   testKey(key, signal)   resolves (optionally with a sentence to show) if the
//                     key works, throws ProviderError if not
import { gemini } from "./gemini.js";
import { groq } from "./groq.js";
import { openrouter } from "./openrouter.js";
import { anthropic } from "./anthropic.js";
import { openai } from "./openai.js";
import { createMock } from "./mock.js";

export const PROVIDERS = [gemini, groq, anthropic, openai, openrouter];

const CHOICE = "margin.provider";
const params = new URLSearchParams(location.search);
const mockMode = params.get("mock");
// ?mock=0 (or off, false, no) means real answers, not practice mode.
const mockOff = mockMode === null || /^(0|off|false|no)$/i.test(mockMode);
const mock = mockOff ? null : createMock(mockMode);
export const isMock = mock !== null;

// The provider chosen in Settings (Gemini until one is chosen).
export function chosenProvider() {
  let id = null;
  try { id = localStorage.getItem(CHOICE); } catch { /* default */ }
  return PROVIDERS.find((p) => p.id === id) || PROVIDERS[0];
}
export function chooseProvider(id) {
  try { localStorage.setItem(CHOICE, id); } catch { /* not kept */ }
}
// The provider that answers: the chosen one, or the practice provider in practice mode.
export function getProvider() {
  return mock || chosenProvider();
}
