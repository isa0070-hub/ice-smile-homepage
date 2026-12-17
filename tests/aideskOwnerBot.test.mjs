import test from 'node:test';
import assert from 'node:assert/strict';
import {createOwnerBotHandler,getOwnerBotConfig,parseStartMessage} from '../supabase/functions/aidesk-owner-bot/core.mjs';
const env={
  AI_DESK_OWNER_BOT_ENABLED:'true',
  AI_DESK_OWNER_BOT_TOKEN:'12345678:'+'x'.repeat(35),
  AI_DESK_OWNER_WEBHOOK_SECRET:'test_abcdefgh012345678901234567890123',
  AI_DESK_OWNER_TELEGRAM_USER_ID:'7253123',
};
const update=(id=7253123,text='/start',type='private')=>({message:{
  message_id:12,from:{id,is_bot:false},chat:{id,type},text,
}});
const request=(body=update(),secret=env.AI_DESK_OWNER_WEBHOOK_SECRET)=>new Request('https://example.invalid/functions/v1/aidesk-owner-bot',{
  method:'POST',headers:{'Content-Type':'application/json','x-telegram-bot-api-secret-token':secret},
  body:JSON.stringify(body),
});
test('never sends while unconfigured',async()=>{
  let calls=0;const h=createOwnerBotHandler({env:{},fetchImpl:()=>{calls++;throw Error();}});
  assert.equal(getOwnerBotConfig({}),null);
  assert.equal((await h(request())).status,503);assert.equal(calls,0);
});
test('rejects wrong webhook secret and all non-owner updates',async()=>{
  let calls=0;const h=createOwnerBotHandler({env,fetchImpl:()=>{calls++;throw Error();}});
  assert.equal((await h(request(update(),'wrong')).status),403);
  for(const body of [update(8888888),update(7253123,'hi'),update(7253123,'/start','group'),{edited_message:update().message}])
    assert.equal((await h(request(body))).status,200);
  assert.equal(calls,0);
  assert.equal(parseStartMessage(update(),env.AI_DESK_OWNER_TELEGRAM_USER_ID).sender,'7253123');
});
test('sends only a private, synthetic connection confirmation',async()=>{
  const calls=[];
  const h=createOwnerBotHandler({env,fetchImpl:async(url,init)=>{calls.push({url,init});return {ok:true,json:async()=>({ok:true})};}});
  assert.equal((await h(request())).status,200);
  assert.equal(calls.length,1);assert.match(calls[0].url,/api\.telegram\.org\/bot12345678:/);
  const body=JSON.parse(calls[0].init.body);
  assert.equal(body.chat_id,'7253123');assert.equal(body.protect_content,true);
  assert.match(body.text,/아직/);assert.doesNotMatch(body.text,/접수번호/);
});
test('unbound enrollment only returns sender own numerical ID',async()=>{
  const messages=[];const h=createOwnerBotHandler({
    env:{...env,AI_DESK_OWNER_TELEGRAM_USER_ID:''},
    fetchImpl:async(_,options)=>{messages.push(JSON.parse(options.body));return {ok:true,json:async()=>({ok:true})};}
  });
  assert.equal((await h(request(update(99912345)))).status,200);
  assert.match(messages[0].text,/99912345/);assert.match(messages[0].text,/고객 문의는 연결되지/);
});
test('oversized updates never cause a Telegram send',async()=>{
  let calls=0;const h=createOwnerBotHandler({env,fetchImpl:()=>{calls++;throw Error();}});
  assert.equal((await h(request({message:{text:'a'.repeat(9000)}}))).status,400);
  assert.equal(calls,0);
});
