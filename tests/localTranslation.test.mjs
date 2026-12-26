import assert from "node:assert/strict";
import test from "node:test";
import { translateLocally, visitorSource } from "../src/lib/localTranslation.js";

test("only tagged notes are translated, without the Korean ticket summary", () => {
  assert.equal(visitorSource("일반 문의 [영어 회신 요청]"), null);
  assert.equal(visitorSource("[영어 회신 요청] 증상만 선택").note, "");
  for (const [label, language] of [["영어","en"], ["일본어","ja"], ["중국어 간체","zh-Hans"], ["중국어 번체","zh-Hant"]]) {
    assert.deepEqual(visitorSource("[" + label + " 회신 요청] 침수. 고객 원문 «a » b» 안내"),
      { label, language, note: "a » b" });
  }
});

test("both directions use the requested on-device language pack and release it even after failure", async t => {
  const pairs = [];
  let closed = 0;
  globalThis.Translator = {
    async availability(pair) { pairs.push(pair); return "downloadable"; },
    async create(options) {
      options.monitor({ addEventListener: (_, cb) => cb({ loaded: 0.5 }) });
      return {
        async translate(text) { if (text === "fail") throw new Error("fail"); return "result"; },
        destroy() { closed += 1; },
      };
    },
  };
  t.after(() => { delete globalThis.Translator; });
  for (const code of ["en", "ja", "zh-Hans", "zh-Hant"]) {
    const key = code === "zh-Hans" ? "zh" : code;
    let progress;
    assert.equal(await translateLocally("note", code, "ko", { onProgress: n => { progress = n; } }), "result");
    assert.equal(progress, 50);
    assert.equal(await translateLocally("회신", "ko", code), "result");
    assert.deepEqual(pairs.slice(-2), [{ sourceLanguage: key, targetLanguage: "ko" }, { sourceLanguage: "ko", targetLanguage: key }]);
  }
  await assert.rejects(translateLocally("fail", "en", "ko"), /fail/);
  assert.equal(closed, 9);
});

test("unsupported browser, language pair, empty draft and aborted task never submit to a fallback service", async t => {
  await assert.rejects(translateLocally("test", "ko", "en"), /unavailable/);
  await assert.rejects(translateLocally("test", "ko", "es"), /invalid/);
  await assert.rejects(translateLocally("  ", "ko", "ja"), /invalid/);
  globalThis.Translator = { availability: async () => "unavailable", create: () => assert.fail() };
  t.after(() => { delete globalThis.Translator; });
  await assert.rejects(translateLocally("note", "ja", "ko"), /unavailable/);
  globalThis.Translator.availability = async () => "available";
  await assert.rejects(translateLocally("note", "ja", "ko", { signal: AbortSignal.abort() }), { name: "AbortError" });
});
