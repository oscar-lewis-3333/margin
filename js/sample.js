// The sample PDF that comes with Margin.
export const SAMPLE = {
  url: "sample/why-averaging-smooths.pdf",
  name: "Why averaging smooths (sample).pdf",
  digest: "3e6ea4c6ec7e3b1e3a6203285c2a988f3ffbe9a5a05d7a233060537bbd2f17a8", // of its bytes, so it is recognised however it is opened
};
export const isSample = (docId) => docId === SAMPLE.digest;
