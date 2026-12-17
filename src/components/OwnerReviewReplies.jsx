"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./AgentChat.module.css";

export default function OwnerReviewReplies({ session, linked = false }) {
  const [replies,setReplies]=useState([]);
  const [status,setStatus]=useState("");
  const [loading,setLoading]=useState(false);
  const valid=Boolean(session?.id&&session?.token&&session?.status==="open");

  const refresh=useCallback(async()=>{
    if(!valid)return;
    setLoading(true);
    try {
      const response=await fetch(`/api/assistant-chat/sessions/${encodeURIComponent(session.id)}/owner-replies`,{
        cache:"no-store",credentials:"same-origin",referrerPolicy:"no-referrer",
        headers:{Authorization:`Bearer ${session.token}`},
      });
      const body=await response.json().catch(()=>null);
      if(!response.ok||body?.ok!==true||!Array.isArray(body.replies)) {
        setStatus(response.status===503?"담당자 답변 연결 기능을 준비 중이야.":"담당자 답변 조회를 확인하지 못했어.");return;
      }
      setReplies(body.replies.filter(r=>r&&typeof r.answer==="string"&&r.answer.length>0));
      setStatus(body.replies.length?"담당자 확인 답변이 저장돼 있어.":"아직 저장된 담당자 확인 답변은 없어.");
    }catch{setStatus("연결 상태를 확인하지 못했어. 다시 확인해 줘.");}
    finally{setLoading(false);}
  },[session?.id,session?.token,valid]);

  useEffect(()=>{
    if(!valid){setReplies([]);setStatus("");return undefined;}
    if(!linked) return undefined;
    // The customer sees a newly approved staff answer while this room is open.
    // Never poll a hidden tab or a room that has ended/expired.
    let stopped=false;
    const check=()=>{if(!stopped&&!document.hidden) void refresh();};
    check();
    const interval=window.setInterval(check,30_000);
    document.addEventListener("visibilitychange",check);
    return ()=>{
      stopped=true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange",check);
    };
  },[valid,linked,refresh]);
  return valid?<section className={styles.staffDraft} aria-label="담당자 확인 답변">
    <h3>담당자 확인 답변</h3>
    <p className={styles.small}>상담에 연결된 담당자 확인 결과만 표시해. 자동 이메일 회신이나 방문 예약과는 별개야.</p>
    <button type="button" className={styles.secondary} disabled={loading} onClick={()=>void refresh()}>{loading?"확인 중…":"담당자 답변 확인"}</button>
    {status&&<p role="status" className={styles.small}>{status}</p>}
    {replies.map(item=><article key={item.id} className={styles.message}>
      <strong>{item.branch} · 담당자 확인</strong>
      <p style={{whiteSpace:"pre-wrap"}}>{item.answer}</p>
    </article>)}
  </section>:null;
}
