import test from 'node:test';
import assert from 'node:assert/strict';
import {createOwnerBotHandler,getOwnerBotConfig,parseStartMessage,parseOwnerReply,parseOwnerSmokeCommand,parseOwnerSmokeReply,OWNER_SMOKE_PROMPT,OWNER_SMOKE_ACK} from '../supabase/functions/aidesk-owner-bot/core.mjs';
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
  assert.equal((await h(request(update(),'wrong'))).status,403);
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

test('only verified owner reply to this bot exact inquiry notice is a candidate',()=>{
  const cfg = getOwnerBotConfig(env);
  const note = (ownerId=7253123,originalText='🔔 AI Desk 담당자 확인 요청\n접수번호: 100')=>({
    message:{
      chat:{id:ownerId,type:'private'},
      from:{id:ownerId,is_bot:false},
      message_id:15,
      text:'부품 재고는 확인됐으나 가격은 미확정입니다.',
      reply_to_message:{
        chat:{id:ownerId,type:'private'},
        from:{id:12345678,is_bot:true},
        message_id:14,
        text:originalText,
      },
    },
  });
  const candidate=parseOwnerReply(note(),cfg);
  assert.equal(candidate.ownerId,'7253123');
  assert.equal(candidate.originalMessageId,14);
  assert.equal(candidate.answer,'부품 재고는 확인됐으나 가격은 미확정입니다.');
  const wrongOwner=note(7253124);
  assert.equal(parseOwnerReply(wrongOwner,cfg),null);
  const wrongBot=note();wrongBot.message.reply_to_message.from.id=11111111;
  assert.equal(parseOwnerReply(wrongBot,cfg),null);
  assert.equal(parseOwnerReply(note(7253123,'일반 알림'),cfg),null);
  const noReply=note();delete noReply.message.reply_to_message;
  assert.equal(parseOwnerReply(noReply,cfg),null);
  const tooLong=note();tooLong.message.text='답변'.repeat(1000);
  assert.equal(parseOwnerReply(tooLong,cfg),null);
  const forgedControl=note();forgedControl.message.text='액정\u0000교체';
  assert.equal(parseOwnerReply(forgedControl,cfg),null);
});

test('owner-only /test command produces a clearly isolated synthetic Telegram message', async()=>{
  const requests=[];
  const handler=createOwnerBotHandler({env,fetchImpl:async(url,options)=>{
    requests.push({url,body:JSON.parse(options.body)});
    return {ok:true,json:async()=>({ok:true,result:{message_id:42}})};
  }});
  const testMessage=update(7253123,'/test');
  assert.deepEqual(parseOwnerSmokeCommand(testMessage,getOwnerBotConfig(env)),{chatId:'7253123',replyTo:12});
  const sent=await handler(request(testMessage));
  assert.equal(sent.status,200);
  assert.equal(requests.length,1);
  assert.equal(requests[0].body.chat_id,'7253123');
  assert.equal(requests[0].body.text,OWNER_SMOKE_PROMPT);
  assert.equal(requests[0].body.reply_parameters.message_id,12);
  assert.equal(requests[0].body.protect_content,true);
  assert.match(requests[0].body.text,/실제 고객 문의가 아닌 연결 검증/);
});
test('the bound owner reply-to exact test message is acknowledged, without DB or customer data',async()=>{
  const sent=[];
  const handler=createOwnerBotHandler({env,fetchImpl:async(_,options)=>{
    sent.push(JSON.parse(options.body));return {ok:true,json:async()=>({ok:true})};
  }});
  const message=update(7253123,'테스트 답변 확인');
  message.message.message_id=22;
  message.message.reply_to_message={
    message_id:20,chat:{type:'private',id:7253123},
    from:{is_bot:true,id:12345678},text:OWNER_SMOKE_PROMPT,
  };
  assert.deepEqual(parseOwnerSmokeReply(message,getOwnerBotConfig(env)),{chatId:'7253123',replyTo:22});
  assert.equal((await handler(request(message))).status,200);
  assert.equal(sent.length,1);
  assert.equal(sent[0].text,OWNER_SMOKE_ACK);
  assert.equal(sent[0].reply_parameters.message_id,22);
  assert.ok(sent[0].text.includes('반영하지 않았'));
});
test('rejects unauthorized, forged, unrelated and unsafely formatted test messages',async()=>{
  let outgoing=0;
  const handler=createOwnerBotHandler({env,fetchImpl:()=>{outgoing++;return {ok:true,json:async()=>({ok:true})}}});
  const wrongOwner=update(7777777,'/test');
  const group=update(7253123,'/test','group');
  const arbitrary=update(7253123,'테스트 답변 확인');
  const forged=update(7253123,'테스트 답변 확인');
  forged.message.message_id=22;
  forged.message.reply_to_message={message_id:20,chat:{id:7253123,type:'private'},from:{id:54321,is_bot:true},text:OWNER_SMOKE_PROMPT};
  const wrongOrigin=update(7253123,'테스트 답변 확인');
  wrongOrigin.message.message_id=22;
  wrongOrigin.message.reply_to_message={message_id:20,chat:{id:7253123,type:'private'},from:{id:12345678,is_bot:true},text:'기존 고객 문의'};
  const wrongReply=update(7253123,'단순 답변');
  wrongReply.message.message_id=22;
  wrongReply.message.reply_to_message={message_id:20,chat:{id:7253123,type:'private'},from:{id:12345678,is_bot:true},text:OWNER_SMOKE_PROMPT};
  for (const bad of [wrongOwner,group,arbitrary,forged,wrongOrigin,wrongReply]) {
    assert.equal((await handler(request(bad))).status,200);
  }
  assert.equal(outgoing,0);
  const unbound=createOwnerBotHandler({env:{...env,AI_DESK_OWNER_TELEGRAM_USER_ID:''},fetchImpl:()=>{outgoing++;return {ok:true,json:async()=>({ok:true})}}});
  assert.equal((await unbound(request(update(7253123,'/test')))).status,200);
  assert.equal(outgoing,0);
  assert.equal((await handler(request(update(7253123,'/test'),'incorrect-secret'))).status,403);
  assert.equal(outgoing,0);
});
