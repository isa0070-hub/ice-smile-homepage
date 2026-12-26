"use client";
import { useState,useEffect } from "react";
import { adminFetch } from "@/lib/adminClient";
import StaffTranslator from "./StaffTranslator";
import styles from "@/app/admin/assistant-chat/page.module.css";
export default function OwnerAsyncFollowups(){
  const [items,setItems]=useState([]);
  const [draft,setDraft]=useState({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [loaded,setLoaded]=useState(false);
  const refresh=async()=>{
    setBusy(true);setError("");
    try{const data=await adminFetch("/api/admin/assistant-followups");
      setItems(Array.isArray(data.items)?data.items:[]);setLoaded(true);
    }catch{setError("홈페이지 재조회 문의를 가져오지 못했습니다.");}
    finally{setBusy(false);}
  };
  useEffect(()=>{
    const pending = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(pending);
  },[]);
  const answer=async(item)=>{
    const value=draft[item.id]?.trim();
    if(!value || !window.confirm("이 비공개 문의에 확인된 답변을 저장할까? 저장 후에는 변경할 수 없어."))return;
    setBusy(true);setError("");
    try{await adminFetch("/api/admin/assistant-followups",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({id:item.id,answer:value})});
      await refresh();
    }catch{setError("담당자 답변을 저장하지 못했습니다. 이미 답변되었거나 만료됐는지 확인해 주세요.");setBusy(false);}
  };
  return <section className={styles.panel} aria-labelledby="async-followup-heading">
    <h2 id="async-followup-heading">🌐 고객 AI 홈페이지 재조회 문의</h2>
    <p>고객 연락처가 없는 문의입니다. 사장님은 전용 텔레그램 알림에 답장하거나 여기에서 답변을 저장할 수 있습니다. 조회키는 문의한 고객 또는 고객 AI만 보유하고, 전화·이메일은 이 방식에서 필요하지 않습니다.</p>
    <button type="button" onClick={()=>void refresh()} disabled={busy}>{busy?"조회 중…":"재조회 문의 새로고침"}</button>
    {error && <p role="alert">{error}</p>}
    {loaded&&!items.length&&<p>진행 중인 문의가 없습니다.</p>}
    {items.map(item=><article key={item.id} className={styles.countingNote}>
      <p><strong>{item.branch} · {item.device} · {item.model}</strong></p>
      <p>{item.question}</p>
      <p>문의번호: <code>{item.id}</code></p>
      <p>알림: {item.notification_state} / 상태: {item.status==="answered"?"답변완료":"확인중"}</p>
      {item.status==="answered"?<>
        <p><strong>답변:</strong> {item.answer}</p>
        <StaffTranslator question={item.question} />
      </>:<>
        <label>확인된 답변<textarea rows={3} maxLength={1600} value={draft[item.id]||""}
          onChange={e=>setDraft(v=>({...v,[item.id]:e.target.value}))}/></label>
        <StaffTranslator question={item.question} draft={draft[item.id]||""} />
        <button type="button" disabled={busy||!draft[item.id]?.trim()} onClick={()=>void answer(item)}>이 문의에 답변 저장</button>
      </>}
    </article>)}
  </section>;
}
