import "server-only";
import { createHash } from "node:crypto";
import { supabaseAdmin } from "./supabaseAdmin.js";
import { isAsyncTicketId, isAsyncToken } from "./assistantAsyncProtocol.js";
import { DEDICATED_EDGE_URL, dedicatedIntakeReady } from "./assistantDedicatedIntake.js";

const TABLE = "assistant_async_followups";
const sha256 = value => createHash("sha256").update(value).digest("hex");

export async function createAsyncFollowup(value) {
  const record={
    request_hash:sha256(value.requestId+"|"+value.accessToken),
    access_hash:sha256(value.accessToken),
    branch:value.branch, device:value.device, model:value.model,
    question:value.question, actor:value.actor,
    privacy_consent:true, telegram_consent:true,
  };
  const {data,error}=await supabaseAdmin.from(TABLE).insert(record).select("id,created_at,expires_at").single();
  if(!error && data) return {ticket:data,inserted:true};
  // A transport retry uses the original token and maps to the same ticket.
  if(error?.code === "23505") {
    const old=await supabaseAdmin.from(TABLE).select("id,created_at,expires_at")
      .eq("request_hash",record.request_hash).maybeSingle();
    if(!old.error && old.data) return {ticket:old.data,inserted:false};
  }
  throw new Error("async_followup_storage_failed");
}
export async function getAsyncFollowup(id, token) {
  if(!isAsyncTicketId(id) || !isAsyncToken(token)) return null;
  const {data,error}=await supabaseAdmin.from(TABLE)
    .select("id,branch,device,model,question,status,answer,answered_at,created_at,expires_at,notification_state")
    .eq("id",id).eq("access_hash",sha256(token)).gt("expires_at",new Date().toISOString()).maybeSingle();
  if(error) throw new Error("async_followup_read_failed");
  return data||null;
}
export async function notifyAsyncFollowup(id,{env=process.env,fetchImpl=fetch}={}) {
  if(!dedicatedIntakeReady(env) || !isAsyncTicketId(id)) return "unavailable";
  try{
    const response=await fetchImpl(DEDICATED_EDGE_URL,{
      method:"POST",cache:"no-store",headers:{"Content-Type":"application/json","x-ismile-owner-bot-internal-key":env.SUPABASE_SECRET_KEY},
      body:JSON.stringify({kind:"web_followup",ticketId:id}),signal:AbortSignal.timeout(10000),
    });
    const body=await response.json().catch(()=>null);
    if(response.ok && body?.ok===true && body.status==="sent")return "sent";
    if(response.ok && body?.ok===true && body.status==="already_reserved")return "previously_requested";
  }catch{ /* Saved ticket remains available to administrator. */ }
  return "unconfirmed";
}
export async function listOwnerFollowups() {
  const {data,error}=await supabaseAdmin.from(TABLE)
    .select("id,branch,device,model,question,status,answer,created_at,expires_at,notification_state")
    .gt("expires_at",new Date().toISOString()).order("created_at",{ascending:false}).limit(50);
  if(error)throw new Error("async_owner_list_failed");
  return data||[];
}
export async function answerOwnerFollowup(id,answer) {
  if(!isAsyncTicketId(id) || typeof answer!=="string" || !answer.trim() || answer.length>1600) return false;
  const cleaned=answer.trim();
  const {data,error}=await supabaseAdmin.from(TABLE)
    .update({answer:cleaned,status:"answered",answered_at:new Date().toISOString()})
    .eq("id",id).eq("status","pending").gt("expires_at",new Date().toISOString()).select("id");
  if(error)throw new Error("async_answer_save_failed");
  return Array.isArray(data)&&data.length===1;
}
