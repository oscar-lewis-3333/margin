// Chooses the provider. Part 1 has Gemini, plus the practice provider for testing.
import { gemini } from "./gemini.js";
import { createMock } from "./mock.js";

const params = new URLSearchParams(location.search);
const mockMode = params.get("mock");
const provider = mockMode !== null ? createMock(mockMode) : gemini;

export const isMock = mockMode !== null;
export function getProvider() {
  return provider;
}
