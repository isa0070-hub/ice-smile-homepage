import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
const api=readFileSync(new URL("../src/app/api/admin/assistant-followups/smoke/route.js",import.meta.url),"utf8");
const ui=readFileSync(new URL("../src/components/AssistantRoundtripSmoke.jsx",import.meta.url),"utf8");
test("owner-only same-origin Preview test can submit once without customer data",()=>{
 assert.match(api,/requireAdminRequest\(request,\{requireSameOrigin:true\}\)/);
 assert.match(api,/VERCEL_ENV!=="preview"/);
 assert.match(api,/validateAsyncTicket\(payload\)/);
 assert.match(api,/createAsyncFollowup\(validation.value\)/);
 assert.match(api,/inserted\?await notifyAsyncFollowup\(ticket.id\):"previously_requested"/);
 assert.doesNotMatch(api,/TELEGRAM_CHAT_ID|TELEGRAM_BOT_TOKEN|sendTelegramInquiryAlert/);
});
test("reply is verified by private bearer read only, without paid AI or customer PII",()=>{
 assert.match(ui,/crypto.getRandomValues/);
 assert.match(ui,/attempt.current/);
 assert.match(ui,/Authorization":"Bearer "/);
 assert.match(ui,/사장님 Reply 후 비공개 답변 조회/);
 assert.doesNotMatch(api,/customer_name|reply_to_email|reply_to_sms|paidModelUseApproved/);
});
