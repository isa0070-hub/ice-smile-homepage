import test from "node:test";
import assert from "node:assert/strict";
import { createOwnerReviewHttp } from "../src/lib/assistantOwnerReviewHttp.js";

const id="13246578-abcd-4a12-8b12-123456789012", token="ab".repeat(32);
function request(body,{method="POST",bearer=token,origin="https://example.invalid"}={}){
 return new Request("https://example.invalid/api/assistant-chat/owner-review/link",
  {method,headers:{"Content-Type":"application/json",...(bearer?{Authorization:"Bearer "+bearer}:{}),Origin:origin},...(method!=="GET"?{body:JSON.stringify(body)}:{})});
}
test("owner review paths never invoke store without both capabilities or signed admin",async()=>{
 const events=[];
 const h=createOwnerReviewHttp({enabled:()=>true,store:async(a,p)=>{events.push({a,p});return {ok:true,replies:[]}},
  authorizeAdmin:async()=>new Response("not authorized",{status:401})});
 assert.equal((await h.link(request({replyId:id,sessionId:id,submissionToken:id},{bearer:""}))).status,404);
 assert.equal((await h.link(request({replyId:id,sessionId:id,submissionToken:id},{origin:"https://attacker.invalid"}))).status,403);
 assert.equal((await h.link(request({replyId:id,sessionId:id,submissionToken:id,extra:"foo"}))).status,400);
 assert.equal((await h.adminList(request(null,{method:"GET"}))).status,401);
 assert.equal((await h.adminReply(request({reviewId:id,answer:"test"}))).status,401);
 assert.equal(events.length,0);
});
test("valid consented link sends only session hash and submission token, not raw bearer",async()=>{
 let sent;const h=createOwnerReviewHttp({enabled:()=>true,authorizeAdmin:async()=>null,store:async(a,p)=>{sent={a,p};return {ok:true,reviewId:id}}});
 const res=await h.link(request({sessionId:id,replyId:id,submissionToken:id}));
 assert.equal(res.status,200);
 assert.equal(sent.a,"link");
 assert.equal(sent.p.tokenHash.length,64);
 assert.equal(JSON.stringify(sent).includes(token),false);
 assert.equal(sent.p.submissionToken,id);
 assert.match(res.headers.get("cache-control"),/no-store/);
});
test("admin write requires auth and strict answer shape; room answers require bearer",async()=>{
 const calls=[];const h=createOwnerReviewHttp({enabled:()=>true,authorizeAdmin:async(_,write)=>{calls.push(write);return null},store:async()=>({ok:true,replies:[]})});
 assert.equal((await h.adminReply(request({reviewId:id,answer:"승인된 답변"}))).status,200);
 assert.equal(calls.at(-1),true);
 assert.equal((await h.adminReply(request({reviewId:id,answer:"text",role:"admin"}))).status,400);
 assert.equal((await h.customerRead(request(null,{method:"GET",bearer:""}),id)).status,404);
 assert.equal((await h.customerRead(request(null,{method:"GET"}),id)).status,200);
});
test("default-off review bridge refuses reads, submissions and admin writes",async()=>{
 const h=createOwnerReviewHttp({enabled:()=>false,authorizeAdmin:async()=>null,store:async()=>assert.fail("unexpected store")});
 assert.equal((await h.link(request({sessionId:id,replyId:id,submissionToken:id}))).status,503);
 assert.equal((await h.customerRead(request(null,{method:"GET"}),id)).status,503);
 assert.equal((await h.adminReply(request({reviewId:id,answer:"test"}))).status,503);
 const disabledOverview=await h.adminList(request(null,{method:"GET"}));
 assert.equal(disabledOverview.status,200);
 assert.deepEqual(await disabledOverview.json(),{ok:true,success:true,enabled:false,reviews:null});
 assert.match(disabledOverview.headers.get("cache-control"),/no-store/);
});

test("admin list/reply responses use the existing adminFetch success contract", async () => {
 const h=createOwnerReviewHttp({enabled:()=>true,authorizeAdmin:async()=>null,store:async(a)=>({ok:true,...(a==="admin_list"?{reviews:[]}:{status:"answered"})})});
 const list=await (await h.adminList(request(null,{method:"GET"}))).json();
 assert.equal(list.success,true);
 assert.deepEqual(list.reviews,[]);
 const reply=await (await h.adminReply(request({reviewId:id,answer:"1차 확인\\n부품 확인 필요"}))).json();
 assert.equal(reply.success,true);
 assert.equal(reply.status,"answered");
});

test("Telegram owner dispatch occurs only AFTER the authenticated consented room link",async()=>{
 let notified=[];
 const h=createOwnerReviewHttp({
   enabled:()=>true,authorizeAdmin:async()=>null,
   store:async(action,payload)=>{
     assert.equal(action,"link");
     assert.equal(typeof payload.tokenHash,"string");
     return {ok:true,reviewId:id,status:"pending"};
   },
   notify:async(review)=>{notified.push(review);return "sent";},
 });
 const result=await (await h.link(request({sessionId:id,replyId:id,submissionToken:id}))).json();
 assert.equal(result.ok,true);
 assert.equal(result.botNotification,"sent");
 assert.deepEqual(notified,[id]);
 const rejected=await h.link(request({sessionId:id,replyId:id,submissionToken:id},{bearer:""}));
 assert.equal(rejected.status,404);
 assert.equal(notified.length,1);
});
test("failed consented room link can never notify the Telegram owner",async()=>{
 let count=0;
 const h=createOwnerReviewHttp({
   enabled:()=>true,authorizeAdmin:async()=>null,
   store:async()=>({ok:false,code:"not_found"}),
   notify:async()=>{count++;return "sent";},
 });
 assert.equal((await h.link(request({sessionId:id,replyId:id,submissionToken:id}))).status,404);
 assert.equal(count,0);
});
test("bot delivery uncertainty cannot undo a saved, consented inquiry link",async()=>{
 const h=createOwnerReviewHttp({enabled:()=>true,authorizeAdmin:async()=>null,
   store:async()=>({ok:true,reviewId:id,status:"pending"}),
   notify:async()=>{throw Error("down");},
 });
 const result=await (await h.link(request({sessionId:id,replyId:id,submissionToken:id}))).json();
 assert.equal(result.ok,true);
 assert.equal(result.botNotification,"unconfirmed");
});
