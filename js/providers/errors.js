// One error type for every provider, and the plain-English text shown for it.

// kind: key | rate | busy | model | network | blocked | empty | unknown
export class ProviderError extends Error {
  constructor(kind, detail = "") {
    super(kind);
    this.name = "ProviderError";
    this.kind = kind;
    this.detail = detail; // technical text from the provider; never contains the key
  }
}

export function friendlyMessage(err, providerName) {
  const kind = err instanceof ProviderError ? err.kind : "unknown";
  switch (kind) {
    case "key":
      return `${providerName} didn't accept your key. Open Settings, check that the whole key was pasted, or create a new one.`;
    case "rate":
      return `You've reached ${providerName}'s free limit for the moment. Wait a minute and try again. If it keeps happening, today's free allowance may be used up.`;
    case "busy":
      return `${providerName}'s service is busy right now. Try again in a moment.`;
    case "model":
      return `The ${providerName} model this app uses is no longer available. The app needs an update.`;
    case "network":
      return `Couldn't reach ${providerName}. Check your internet connection and try again.`;
    case "blocked":
      return `${providerName} declined to answer for this passage. Try highlighting a different part.`;
    case "empty":
      return "The answer came back empty. Try again.";
    default:
      return "Something went wrong while getting the explanation. Try again.";
  }
}
