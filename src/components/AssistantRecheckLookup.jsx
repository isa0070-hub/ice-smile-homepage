"use client";
import {useState} from "react";
import styles from "@/app/assistant/page.module.css";
const KEY="ismile_ai_desk_model_free_followup";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN=/^[0-9a-f]{64}$/i;
export default function AssistantRecheckLookup(){
 const [ref,setRef]=useState({id:"",token:""});
 const [result,setResult]=useState(null);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const restore=()=>{
   try{
     const raw=sessionStorage.getItem(KEY)||localStorage.getItem(KEY);
     const saved=JSON.parse(raw||"null");
     if(!UUID.test(saved?.id)||!TOKEN.test(saved?.token)||Date.parse(saved.expiresAt)<=Date.now())throw Error();
     setRef({id:saved.id,token:saved.token});setError("");
   }catch{setError("이 기기에서 저장된 문의를 찾을 수 없어. 고객 AI가 보관한 문의번호와 비공개 조회키를 입력해 줘.");}
 };
 const load=async(e)=>{
   e.preventDefault();setError("");setResult(null);
   const id=ref.id.trim(),token=ref.token.trim();
   if(!UUID.test(id)||!TOKEN.test(token)){setError("문의번호와 비공개 조회키를 정확히 입력해 줘.");return;}
   setBusy(true);
   try{
     const response=await fetch("/api/assistant-followups/"+id,{
       method:"GET",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",
       headers:{"Authorization":"Bearer "+token}});
     const data=await response.json().catch(()=>null);
     if(!response.ok||data?.ok!==true)throw Error(data?.error||"조회 실패");
     setResult(data.ticket);
   }catch(e){setError(e.message||"담당자 답변을 확인할 수 없습니다.");}
   finally{setBusy(false);}
 };
 return <section className={styles.staffFallback} id="website-recheck">
   <h2>🔎 고객 AI 비공개 문의 답변 조회</h2>
   <p>이전에 홈페이지 재조회 방식으로 접수한 문의는 연락처 없이 답변을 확인할 수 있습니다. 고객 또는 고객 AI 비서가 비공개 조회키를 보관해야 합니다.</p>
   <form className={styles.deskForm} onSubmit={load}>
     <label>문의번호<input autoComplete="off" value={ref.id} onChange={e=>setRef(v=>({...v,id:e.target.value}))} placeholder="문의번호(UUID)"/></label>
     <label>비공개 조회키<input autoComplete="off" value={ref.token} onChange={e=>setRef(v=>({...v,token:e.target.value}))} placeholder="비공개 64자리 키"/></label>
     <button type="button" className={styles.secondary} onClick={restore}>이 기기에 보관된 문의 불러오기</button>
     <button type="submit" className={styles.deskSubmit} disabled={busy}>{busy?"조회 중…":"담당자 답변 확인"}</button>
   </form>
   {result && <div className={styles.deskReceipt} role="status">
     <h3>{result.status==="answered"?"✅ 담당자 확인 답변":"⌛ 담당자 확인 중"}</h3>
     <p>{result.question}</p>
     {result.status==="answered"?<p style={{whiteSpace:"pre-wrap"}}>{result.answer}</p>:<p>답변이 아직 등록되지 않았어. 영업시간 중 약 1시간 후 다시 확인할 수 있지만 답변 완료를 보장하지 않아.</p>}
   </div>}
   {error&&<p role="alert" className={styles.deskError}>{error}</p>}
   <p className={styles.deskHelp}>조회키는 본인 또는 허가받은 비서만 보관해야 하며, URL·검색 기록·광고 추적 정보에 포함하지 마세요. 문의는 생성 후 7일이 지나면 조회할 수 없습니다.</p>
 </section>;
}
