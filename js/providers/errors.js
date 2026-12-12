// One error type for every provider, and the plain-English text shown for it.

// kind:
//   key       the key was refused
//   rate      too many requests in a short time (clears in about a minute)
//   cap       the day's allowance is used up
//   credit    a paid account with no credit or over its spending limit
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
    this.detail = detail; // technical text from the provider; never contains the key
  }
}

// Failures where trying another provider is the quickest way forward.
const SWITCHABLE = ["rate", "cap", "credit", "busy", "model", "toolarge", "privacy"];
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
      return `Your ${providerName} account has no credit left, or has reached its spending limit. Add credit on their website, or ${other}.`;
    case "busy":
      return `${providerName} is overloaded right now. Try again in a moment, or ${other}.`;
    case "model":
      return `${providerName} no longer offers the model Margin asked for, or your account cannot use it. Choose a different model in Settings, or switch provider.`;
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
