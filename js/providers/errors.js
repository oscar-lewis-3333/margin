// One error type for every provider, and the plain-English text shown for it.
import { APP_NAME } from "../name.js";

// kind:
//   key       the key was refused
//   rate      too many requests in a short time (clears in about a minute)
//   cap       the day's allowance is used up
//   credit    the account or key has no credit, or is over its spending limit
//   access    the account, region or key is not allowed to use this model or feature
//   busy      the provider is overloaded or down
//   model     the model no longer exists or is not open to this account
//   toolarge  the request is bigger than the provider allows
//   privacy   the account's privacy settings rule out every model (OpenRouter)
//   blocked   the provider declined to answer
//   empty     an empty reply
//   network   the provider could not be reached
//   unknown   anything else
export class ProviderError extends Error {
  constructor(kind, detail = "") {
    super(kind);
    this.name = "ProviderError";
    this.kind = kind;
    this.detail = scrub(detail); // technical text from the provider, with links and identifiers removed
  }
}

// Provider error text can carry web links, account or request identifiers and
// fragments of the key. None of that is shown anywhere, so it is removed here,
// at the one place every provider's error text passes through.
export function scrub(text) {
  return String(text || "")
    .replace(/https?:\/\/\S+/gi, "[link removed]")
    .replace(/\b[\w.-]+@[\w-]+\.[\w.-]+\b/g, "[address removed]")
    .replace(/\S*\*{2,}\S*/g, "[removed]")
    .replace(/\b(?:req|request|org|organization|user|usr|key|proj|project|gen|msg|chatcmpl|resp|sk|acct)[-_](?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{6,}/gi, "[id removed]")
    .replace(/\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{20,}\b/g, "[id removed]");
}

// Failures where trying another provider is the quickest way forward.
const SWITCHABLE = ["rate", "cap", "credit", "access", "busy", "model", "toolarge", "privacy"];
export const suggestsSwitch = (err) => err instanceof ProviderError && SWITCHABLE.includes(err.kind);

export function friendlyMessage(err, providerName) {
  const kind = err instanceof ProviderError ? err.kind : "unknown";
  const other = "switch to another provider in Settings";
  switch (kind) {
    case "key":
      return `${providerName} didn't accept your key. Open Settings, check that the whole key was pasted, or create a new one.`;
    case "rate":
      return `${providerName} is getting requests from you faster than it allows. Wait a minute and try again, or ${other}.`;
    case "cap":
      return `You have used up today's allowance with ${providerName}. It resets tomorrow. To keep going now, ${other}.`;
    case "credit":
      return `This model needs credit on your ${providerName} account, and the account or this key has none left. Add credit with ${providerName}, or choose another model or provider in Settings.`;
    case "access":
      return `${providerName} would not let this key use that model. This is an account, region or permission limit, not a problem with the text. Choose another model or provider in Settings.`;
    case "busy":
      return `${providerName} is overloaded right now. Try again in a moment, or ${other}.`;
    case "model":
      return `${providerName} no longer offers the model ${APP_NAME} asked for, or your account cannot use it. Choose a different model in Settings, or switch provider.`;
    case "toolarge":
      return `This request was too large for ${providerName}'s limits. Try a shorter highlight, or ${other}.`;
    case "privacy":
      return `${providerName} has no model it may use under your account's privacy settings. Free models usually need "model training" allowed in your ${providerName} privacy settings. Otherwise, ${other}.`;
    case "network":
      return `Couldn't reach ${providerName}. Check your internet connection and try again.`;
    case "blocked":
      return `${providerName} declined to answer for these lines. Try a different part of the page.`;
    case "empty":
      return "The answer came back empty. Try again.";
    default:
      return "Something went wrong while getting the explanation. Try again.";
  }
}
