import assert from "node:assert/strict";
import test from "node:test";
import { submitOnlineInquiry } from "../src/lib/inquiryClient.js";

test("inquiry success requires a saved record or an explicitly confirmed duplicate", async (t) => {
  const cases = [
    { label: "new record", status: 201, body: { ok: true, inserted: true }, success: true },
    { label: "confirmed duplicate", status: 200, body: { ok: true, inserted: false, duplicate: true }, success: true },
    { label: "unconfirmed result", status: 200, body: { ok: true, inserted: false }, success: false },
    { label: "invalid result", status: 200, body: { ok: true }, success: false },
    { label: "server error", status: 500, body: { message: "저장 결과 확인 필요" }, success: false },
  ];
  for (const item of cases) {
    await t.test(item.label, async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async (url, options) => {
        assert.equal(url, "/api/online-inquiries");
        assert.equal(options.method, "POST");
        assert.equal(options.headers["Idempotency-Key"], "test-inquiry-token");
        assert.equal(options.credentials, "same-origin");
        return new Response(JSON.stringify(item.body), { status: item.status, headers: { "Content-Type": "application/json" } });
      };
      try {
        const pending = submitOnlineInquiry({ symptom: "로컬 테스트" }, "test-inquiry-token");
        if (item.success) assert.deepEqual(await pending, item.body);
        else await assert.rejects(pending);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  }
});
