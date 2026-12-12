// The providers, free ones first, and which one is in use.
// Every provider is one small file with the same shape:
//   id, name          short id and the name shown to people
//   free              true if it can be used without paying
//   keyUrl, keyHelp   where to get a key, and one plain sentence about it
//   models            [{ id, label, image, contextChars }], the default first.
//                     image: can it read pictures. contextChars: how much
//                     earlier text may be sent with a request.
//   deepLabel         the model used by "Think harder"
//   deepFallbackAfterMs, deepFallbackLabel   (optional) if "Think harder" has
//                     not started after this long, explain() is called again
//                     with deep: "fallback"
//   explain({ system, user, image, key, signal, deep, variant, onText })
//                     -> { text, model, thinking, streamed, thinkingRetry, fallbackReason }
//                     variant is a models[].id; onText(delta) is called as text arrives;
//                     failures are thrown as ProviderError (see errors.js)
//   testKey(key, signal)   resolves if the key works, throws ProviderError if not
import { gemini } from "./gemini.js";
import { groq } from "./groq.js";
import { openrouter } from "./openrouter.js";
import { anthropic } from "./anthropic.js";
import { openai } from "./openai.js";
import { createMock } from "./mock.js";

export const PROVIDERS = [gemini, groq, openrouter, anthropic, openai];

const CHOICE = "margin.provider";
const params = new URLSearchParams(location.search);
const mockMode = params.get("mock");
const mock = mockMode !== null ? createMock(mockMode) : null;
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
