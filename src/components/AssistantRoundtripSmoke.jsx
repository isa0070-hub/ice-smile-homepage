"use client";
import {useRef,useState} from "react";
import {adminFetch} from "@/lib/adminClient";
import styles from "@/app/admin/assistant-chat/page.module.css";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export default function AssistantRoundtripSmoke(){
  const attempt=useRef(null);
  const inFlight=useRef(false);
  const [ticket,setTicket]=useState(null);
  const [latest,setLatest]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const start=async()=>{
    if(inFlight.current||ticket?.id)return;
    if(!attempt.current) {
      if(!window.confirm("새 AI Desk 전용 봇으로 내부 왕복 검증 문의를 1건 접수할까? 가상 아이폰 수리 질문이며 실제 고객정보·유료 AI 모델은 사용하지 않아. 별도 TEST 문의 기록이 저장되고 실제 텔레그램 메시지는 1건 발송돼.")) return;
      const bytes=crypto.getRandomValues(new Uint8Array(32));
      attempt.current={
        requestId:crypto.randomUUID(),
        accessToken:Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join(""),
      };
    }
    inFlight.current=true;setBusy(true);setError("");
    try{
      const result=await adminFetch("/api/admin/assistant-followups/smoke",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify(attempt.current),
      });
      if(!UUID.test(result.id))throw Error("확인할 수 없는 문의번호");
      setTicket({...result,accessToken:attempt.current.accessToken});
    }catch{
      setError("접수 수신 여부가 불확실해. 새 문의를 만들지 않고 이 버튼을 다시 누르면 같은 요청으로 재확인해.");
    }finally{inFlight.current=false;setBusy(false);}
  };
  const recheck=async()=>{
    if(!ticket?.id||!ticket.accessToken||busy)return;
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/assistant-followups/"+ticket.id,{
        method:"GET",cache:"no-store",credentials:"same-origin",referrerPolicy:"no-referrer",
        headers:{"Authorization":"Bearer "+ticket.accessToken},
      });
      const body=await response.json().catch(()=>null);
      if(!response.ok||body?.ok!==true)throw Error("답변을 확인할 수 없습니다");
      setLatest(body.ticket);
    }catch{setError("비공개 답변 조회가 실패했어. 문의번호·조회권한·만료 상태를 확인해 줘.");}
    finally{setBusy(false);}
  };
  return <section className={styles.panel} aria-label="AI Desk 비공개 재조회 실제 왕복 테스트">
    <h2>🧪 고객 AI → 새 텔레그램 → 사장님 Reply → 고객 AI 재조회</h2>
    <p>미리보기 관리자 전용 실제 왕복 시험이야. 매장 자체 가상 아이폰 15 Pro 액정 문의만 사용하며, 실고객 연락처나 추가 AI 모델 요금은 사용하지 않아.</p>
    <button className={styles.primaryButton} type="button" disabled={busy||Boolean(ticket?.id)} onClick={()=>void start()}>
      {busy?"TEST 접수 중…":ticket?.id?"TEST 문의 생성됨":attempt.current?"동일 TEST 문의 재확인":"1건 왕복 테스트 시작"}
    </button>
    {ticket && <div role="status" className={styles.countingNote}>
      <p>TEST 문의번호: <code>{ticket.id}</code></p>
      <p>새 전용 봇 전송 상태: {ticket.telegramNotification==="sent"?"Telegram API 접수 확인":ticket.telegramNotification==="previously_requested"?"동일 요청 재전송하지 않음":"전송 불확실. 관리자 화면에서 접수 확인 가능"}</p>
      <p><strong>@ismileagain_aidesk_bot</strong> 1:1 대화에서 <strong>🔔 AI Desk 홈페이지 재조회 요청</strong> 메시지를 선택하고 <strong>답장(Reply)</strong>으로 아래 문장을 보내 줘.</p>
      <p><strong>테스트 확인: 정확한 비용과 재고는 현장 확인 전까지 미확정입니다.</strong></p>
      <button className={styles.secondaryButton} type="button" disabled={busy} onClick={()=>void recheck()}>사장님 Reply 후 비공개 답변 조회</button>
    </div>}
    {latest && <div role="status" className={styles.countingNote}>
      <strong>{latest.status==="answered"?"✅ 왕복 성공: 등록된 운영자 답변을 비공개 조회키로 확인":"⌛ TEST 문의는 저장됨. 운영자 답변은 아직 확인되지 않음"}</strong>
      {latest.status==="answered"&&<p style={{whiteSpace:"pre-wrap"}}>{latest.answer}</p>}
    </div>}
    {error&&<p role="alert" className={styles.errorPanel}>{error}</p>}
    <p className={styles.caption}>문의번호와 조회키는 브라우저 메모리에만 유지해. 새로고침하면 조회키를 잃을 수 있으니 사장님 답변 확인까지 이 화면을 유지해. 실제 접수 저장·발송·읽음은 각각 다른 확인 단계야.</p>
  </section>;
}
