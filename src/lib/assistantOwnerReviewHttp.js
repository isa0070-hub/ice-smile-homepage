import { chatHash } from "./assistantChat.js";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN = /^[0-9a-f]{64}$/;
const PRIVATE = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
const json = (data,status=200) => Response.json(data,{status,headers:PRIVATE});
const fail = (status,code) => json({ok:false,code},status);
function auth(request) {
  const value=/^Bearer ([0-9a-f]{64})$/i.exec(request.headers.get("authorization")||"");
  return value && TOKEN.test(value[1]) ? chatHash(value[1],"session") : null;
}
function sameOrigin(request) {
  if (request.headers.get("sec-fetch-site")==="cross-site") return false;
  const origin=request.headers.get("origin");
  if (!origin) return true;
  try { return origin===new URL(request.url).origin; } catch { return false; }
}
export function createOwnerReviewHttp({store,enabled,authorizeAdmin,notify=null}) {
  const invoke = async (action,payload) => {
    try {
      const v=await store(action,payload);
      if (v?.ok!==true) return fail(v?.code==="conflict"?409:v?.code==="not_found"?404:503,v?.code==="conflict"?"conflict":v?.code==="not_found"?"not_found":"backend_unavailable");
      return json(action.startsWith("admin_") ? { ...v, success: true } : v);
    } catch {return fail(503,"backend_unavailable");}
  };
  return {
    async link(request) {
      if (!enabled()) return fail(503,"not_configured");
      if (!sameOrigin(request)) return fail(403,"forbidden");
      const tokenHash=auth(request);
      if (!tokenHash) return fail(404,"not_found");
      if (request.headers.get("content-type")?.split(";")[0]!=="application/json" || Number(request.headers.get("content-length")||0)>2048) return fail(400,"invalid_request");
      let body;
      try {body=await request.json();}catch{return fail(400,"invalid_request");}
      if (!body||Array.isArray(body)||typeof body!=="object"||Object.keys(body).sort().join(",")!=="replyId,sessionId,submissionToken"
        || !ID.test(body.replyId)||!ID.test(body.sessionId)||!ID.test(body.submissionToken)) return fail(400,"invalid_request");
      // The original room token and inquiry submission token must first be
      // verified by the service-role SQL link. Only the resulting review ID is
      // sent to the private owner notification bridge, never a room bearer.
      try {
        const linked=await store("link",{
          replyId:body.replyId,sessionId:body.sessionId,
          submissionToken:body.submissionToken,tokenHash,
        });
        if(linked?.ok!==true) {
          return fail(linked?.code==="conflict"?409:linked?.code==="not_found"?404:503,
            linked?.code==="conflict"?"conflict":linked?.code==="not_found"?"not_found":"backend_unavailable");
        }
        let botNotification="disabled";
        if(typeof notify==="function"&&ID.test(linked.reviewId||"")) {
          try {botNotification=await notify(linked.reviewId);}catch{botNotification="unconfirmed";}
        }
        return json({...linked,botNotification});
      }catch{return fail(503,"backend_unavailable");}
    },
    async customerRead(request,id) {
      if (!enabled()) return fail(503,"not_configured");
      if (!sameOrigin(request)) return fail(403,"forbidden");
      const tokenHash=auth(request);
      if (!tokenHash||!ID.test(id)) return fail(404,"not_found");
      return invoke("customer_read",{sessionId:id,tokenHash});
    },
    async adminList(request) {
      const denied=await authorizeAdmin(request);
      if (denied) return denied;
      // This is a signed-admin STATUS response, not a simulated empty DB read.
      // Keep all data and write endpoints closed until explicitly enabled.
      if (!enabled()) return json({ ok: true, success: true, enabled: false, reviews: null });
      return invoke("admin_list",{});
    },
    async adminReply(request) {
      const denied=await authorizeAdmin(request,true);
      if (denied) return denied;
      if (!enabled()) return fail(503,"not_configured");
      if (request.headers.get("content-type")?.split(";")[0]!=="application/json" || Number(request.headers.get("content-length")||0)>4096) return fail(400,"invalid_request");
      let body;
      try {body=await request.json();}catch{return fail(400,"invalid_request");}
      if (!body||Array.isArray(body)||typeof body!=="object"||Object.keys(body).sort().join(",")!=="answer,reviewId"
         || !ID.test(body.reviewId)||typeof body.answer!=="string"||!body.answer.trim()||body.answer.length>1800
         || /[\u0000-\u0009\u000b-\u001f\u007f]/.test(body.answer)) return fail(400,"invalid_request");
      return invoke("admin_reply",{reviewId:body.reviewId,answer:body.answer.trim()});
    },
  };
}
