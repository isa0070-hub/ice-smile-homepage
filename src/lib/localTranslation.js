// Chrome calls Simplified Chinese "zh" and Traditional Chinese "zh-Hant".
const codes = new Map([["en", "en"], ["ja", "ja"], ["zh-Hans", "zh"], ["zh-Hant", "zh-Hant"], ["ko", "ko"]]);
const requests = new Map([["영어", "en"], ["일본어", "ja"], ["중국어 간체", "zh-Hans"], ["중국어 번체", "zh-Hant"]]);

// The Korean summary is already readable. Only translate the original free text.
export function visitorSource(question) {
  const label = typeof question === "string" && question.match(/^\[([^\]]+) 회신 요청\]/u)?.[1];
  if (!requests.has(label)) return null;
  const note = question.match(/고객 원문 «([\s\S]*)»/u)?.[1]?.trim() || "";
  return { label, language: requests.get(label), note };
}

// Call only on user activation. Never substitute a network translator.
export async function translateLocally(text, sourceLanguage, targetLanguage, { signal, onProgress } = {}) {
  const api = globalThis.Translator;
  const source = codes.get(sourceLanguage);
  const target = codes.get(targetLanguage);
  if (!source || !target || source === target || typeof text !== "string" || !text.trim()) {
    throw new Error("invalid-translation-input");
  }
  if (!api?.availability || !api.create) throw new Error("translation-unavailable");
  const pair = { sourceLanguage: source, targetLanguage: target };
  const status = await api.availability(pair);
  if (!["available", "downloadable", "downloading"].includes(status)) {
    throw new Error("translation-unavailable");
  }
  signal?.throwIfAborted();
  const translator = await api.create({
    ...pair, signal,
    monitor(monitor) {
      if (onProgress) monitor.addEventListener("downloadprogress", event => onProgress(Math.round(event.loaded * 100)));
    },
  });
  try {
    signal?.throwIfAborted();
    const result = await translator.translate(text, { signal });
    if (typeof result !== "string" || !result.trim()) throw new Error("translation-empty");
    return result;
  } finally {
    translator.destroy?.();
  }
}
