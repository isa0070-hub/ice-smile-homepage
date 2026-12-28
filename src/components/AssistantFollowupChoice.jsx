"use client";
import { useRef, useState } from "react";
import AgentInquiryForm, { useGuideDraftReview } from "./AgentInquiryForm";
import { branchSlugs,branchSeo } from "@/lib/branchSeo";
import { REPLY_AVERAGE, RECHECK_HELP } from "@/lib/assistantRecheckTiming";
import styles from "@/app/assistant/page.module.css";

const SESSION_KEY="ismile_ai_desk_model_free_followup";
const newToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KEY = /^[0-9a-f]{64}$/i;
const WEBSITE_CONSENTS = { privacyConsent:false, telegramConsent:false };

function WebsiteRecheck({initialBranch,initialQuestion,initialDevice,initialModel,actor,onSubmissionLockChange,active}) {
  const source = {
    branch:branchSlugs.includes(initialBranch)?initialBranch:"",
    device:initialDevice,model:initialModel,question:initialQuestion,
    actor:["self","customer_ai"].includes(actor)?actor:"",
  };
  const [form,setForm]=useState({...source,...WEBSITE_CONSENTS});
  const [pending,setPending]=useState(false);
  const [saved,setSaved]=useState(null);
  const [status,setStatus]=useState(null);
  const [error,setError]=useState("");
  const [copied,setCopied]=useState(false);
  const [savedOnDevice,setSavedOnDevice]=useState(false);
  const [sameRequest,setSameRequest]=useState(null);
  const submitting = useRef(false);
  const review = useGuideDraftReview({
    source, form, setForm, actor:active, resetConsents: WEBSITE_CONSENTS, locked: pending || saved || sameRequest,
  });
  const tooLong = form.question.length > 1000;

  const change=(name,value)=>setForm(v=>({...v,...(name in source ? WEBSITE_CONSENTS : {}),[name]:value}));
  const saveRequest=async(event)=>{
    event.preventDefault();
    if(!active||review||tooLong||pending||submitting.current||saved||!form.privacyConsent||!form.telegramConsent)return;
    let held=sameRequest;
    if(!held){
      held={requestId:crypto.randomUUID(),accessToken:newToken(),...form,question:form.question.replace(/[\r\n\t]+/g," "),website:""};
      setSameRequest(held);
    }
    submitting.current=true;
    onSubmissionLockChange(true);
    setPending(true);setError("");
    try{
      const response=await fetch("/api/assistant-followups",{method:"POST",credentials:"same-origin",
        cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",
        headers:{"Content-Type":"application/json"},body:JSON.stringify(held)});
      const data=await response.json().catch(()=>null);
      if(!response.ok||data?.ok!==true||!UUID.test(data.id)){
        // A rejected retry cannot settle an earlier uncertain submission.
        if(!sameRequest && [400,403,413,415,429].includes(response.status)){
          setSameRequest(null);
          onSubmissionLockChange(false);
        }
        throw Error(data?.error||"접수 상태를 확인할 수 없습니다.");
      }
      const credentials={id:data.id,token:held.accessToken,expiresAt:data.expiresAt,notification:data.notification};
      setSaved({...credentials,advice:data.recheckAdvice});
      setSameRequest(null);
      try{sessionStorage.setItem(SESSION_KEY,JSON.stringify(credentials));}catch{/* A lost tab does not affect the saved backend ticket. */}
    }catch(e){setError(e.message||"접수를 확인하지 못했습니다. 같은 문의로 재시도해 주세요.");}
    finally{submitting.current=false;setPending(false);}
  };
  const read=async(event)=>{
    event?.preventDefault();
    if (!saved || pending) return;
    const { id, token } = saved;
    if(!UUID.test(id)||!KEY.test(token)){setError("문의번호와 비공개 조회키를 정확히 입력해 주세요.");return;}
    setPending(true);setError("");
    try{
      const response=await fetch("/api/assistant-followups/"+id,{
        cache:"no-store",credentials:"same-origin",redirect:"error",referrerPolicy:"no-referrer",
        headers:{"Authorization":"Bearer "+token}});
      const data=await response.json().catch(()=>null);
      if(!response.ok||data?.ok!==true)throw Error(data?.error||"답변 조회가 불가능합니다.");
      setStatus(data.ticket);
    }catch(e){setError(e.message||"조회에 실패했습니다.");}
    finally{setPending(false);}
  };
  const copyAccess=async()=>{
    if(!saved)return;
    try{await navigator.clipboard.writeText("문의번호: "+saved.id+"\n비공개 조회키: "+saved.token+"\n확인 주소: https://www.ismileagain.co.kr/assistant#website-recheck");setCopied(true);}
    catch{setError("복사에 실패했습니다. 문의번호와 조회키를 각각 안전하게 보관해 주세요.");}
  };
  const remember=()=>{
    if(!saved)return;
    try {localStorage.setItem(SESSION_KEY,JSON.stringify(saved));setSavedOnDevice(true);}
    catch{setError("이 브라우저에 정보를 저장할 수 없습니다.");}
  };
  return <div className={styles.deskForm} lang="ko">
    {!saved && <p className={styles.deskHelp}>연락처를 남기지 않고 담당자에게 문의할 수 있습니다. 접수 후 문의번호와 조회키를 보관하고 7일 이내에 이 홈페이지에서 답변을 확인하세요. 별도 알림은 발송하지 않습니다.</p>}
    {!saved && <form onSubmit={saveRequest}>
      {review}
      <fieldset className={styles.deskFields} disabled={pending || Boolean(sameRequest)}>
      <label>희망 지점
        <select value={form.branch} onChange={e=>change("branch",e.target.value)} required>
          <option value="">지점을 선택하세요</option>
          {branchSlugs.map(slug=><option key={slug} value={slug}>{branchSeo[slug].shortName}</option>)}
        </select>
      </label>
      <label>문의 주체
        <select value={form.actor} onChange={e=>change("actor",e.target.value)} required>
          <option value="">문의 주체를 선택하세요</option>
          <option value="self">고객 직접</option><option value="customer_ai">고객 AI 비서 (고객 위임 확인)</option>
        </select>
      </label>
      <label>기기 종류<input value={form.device} maxLength={50} onChange={e=>change("device",e.target.value)} required/></label>
      <label>정확한 모델 또는 미확인<input value={form.model} maxLength={100} onChange={e=>change("model",e.target.value)}/></label>
      <label>담당자에게 확인할 질문<textarea value={form.question} maxLength={1000} rows={5} onChange={e=>change("question",e.target.value)} required/></label>
      {tooLong && <p className={styles.deskError} role="alert">질문이 {form.question.length}자입니다. 접수 전에 1,000자 이내로 줄여 주세요.</p>}
      <p className={styles.deskHelp}>전화번호·이메일·IMEI·일련번호·비밀번호는 입력하지 마세요. 가격·재고·일정은 담당자 확인 전까지 확정되지 않습니다.</p>
      <label className={styles.deskCheckbox}><input type="checkbox" checked={form.privacyConsent} onChange={e=>change("privacyConsent",e.target.checked)} required/> 고객 또는 권한 있는 대리인으로서 7일간 비공개 문의 보관에 동의합니다.</label>
      <label className={styles.deskCheckbox}><input type="checkbox" checked={form.telegramConsent} onChange={e=>change("telegramConsent",e.target.checked)} required/> <a href="/privacy#assistant-chat" target="_blank" rel="noopener noreferrer">개인정보처리방침</a>을 확인했고 질문·모델·선택 지점의 텔레그램 업무 알림에 동의합니다.</label>
      </fieldset>
      {sameRequest && !pending && <p className={styles.deskHelp}>접수 결과가 불확실해 기존 문의를 그대로 보관하고 있습니다. 같은 내용으로만 접수 여부를 확인할 수 있습니다.</p>}
      <button className={styles.deskSubmit} type="submit" disabled={!active || pending || Boolean(review) || tooLong}>{pending?"처리 중…":sameRequest?"동일 문의로 접수 확인":"비공개 문의 접수"}</button>
      <p className={styles.deskHelp}>{REPLY_AVERAGE} {RECHECK_HELP}</p>
    </form>}
    {saved && <div className={styles.deskReceipt} role="status">
      <h3>비공개 문의 저장됨</h3>
      <p>{branchSeo[form.branch]?.shortName} 담당자가 확인 후 이곳에 답변을 남깁니다. 아래 두 가지를 안전하게 보관해 주세요.</p>
      <p>문의번호</p><code>{saved.id}</code>
      <p>비공개 조회키 (절대 공개하거나 URL에 넣지 마세요)</p><code style={{overflowWrap:"anywhere"}}>{saved.token}</code>
      <p>조회 기한은 {new Date(saved.expiresAt).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})}까지입니다. (한국 시간)</p>
      <p>{saved.notification==="sent"?"텔레그램이 매장 전용 알림을 접수했습니다. 담당자의 열람 여부는 확인되지 않습니다.":"문의는 저장됐지만 텔레그램 전달이 확인되지 않았습니다. 관리자 화면에서 확인할 수 있으니 다시 접수하지 마세요."}</p>
      <button type="button" className={styles.secondary} onClick={()=>void copyAccess()}>{copied?"복사 완료 · 다시 복사":"문의번호·조회키 복사"}</button>
      <button type="button" className={styles.secondary} onClick={remember} disabled={savedOnDevice}>{savedOnDevice?"이 기기에 보관됨":"이 기기에 7일간 보관 (공용기기 제외)"}</button>
      {status?.status!=="answered" && <>
        <p><strong>{status?.recheckAdvice || saved.advice || RECHECK_HELP}</strong></p>
        <p>{REPLY_AVERAGE} <a href="#website-recheck">비공개 답변 재조회</a>에서 위의 문의번호와 조회키로 확인하실 수 있습니다. 자동 알림은 없습니다.</p>
      </>}
      <button type="button" className={styles.deskSubmit} onClick={read} disabled={pending}>{pending?"조회 중…":"이 문의의 답변 확인"}</button>
    </div>}
    {!saved && !sameRequest && <p className={styles.deskHelp}>이미 문의하셨다면 <a href="#website-recheck">기존 문의 답변 조회</a>를 이용해 주세요.</p>}
    {status && <div className={styles.deskReceipt} role="status">
      <h3>{status.status==="answered"?"✅ 담당자 답변":"⌛ 담당자 확인 중"}</h3>
      <p>{status.question}</p>
      {status.status==="answered"?<p style={{whiteSpace:"pre-wrap"}}>{status.answer}</p>:<p>아직 담당자 답변이 등록되지 않았습니다. 다시 접수하실 필요는 없습니다.</p>}
    </div>}
    {error && <p className={styles.deskError} role="alert">{error}</p>}
  </div>;
}

export default function AssistantFollowupChoice({requestedReply=null,initialBranch="",initialQuestion="",initialDevice="",initialModel="",actor="",reference=null,initialMemo="",onSubmissionLockChange}) {
  const [lastRequest,setLastRequest]=useState(null);
  const [method,setMethod]=useState("");
  const [opened,setOpened]=useState({});
  const [locked,setLocked]=useState(false);
  const choose=(next)=>{
    if(locked)return;
    setOpened(previous=>({...previous,[next]:true}));
    setMethod(next);
  };
  // Preselect a channel only on an explicit click. Retain the draft if the
  // visitor later changes channels or edits the question before consenting.
  if (!locked && requestedReply && requestedReply.sequence !== lastRequest) {
    setLastRequest(requestedReply.sequence);
    if (requestedReply.channel === "website") choose("website");
    if (["email","sms","call"].includes(requestedReply.channel)) choose("direct");
  }
  const lock=(value)=>{
    setLocked(value);
    onSubmissionLockChange?.(value);
  };
  const draft={initialBranch,initialDevice,initialModel,onSubmissionLockChange:lock};
  return <section>
    <h3>고객 또는 고객 AI 비서가 회신 방법을 선택해 주세요</h3>
    <p>연락처를 남기지 않으려면 홈페이지에서 답변을 확인하는 방식을 선택하세요.</p>
    <div className={styles.nextActions}>
      <button type="button" className={[styles.secondary,styles.replyChoice].join(" ")} aria-pressed={method==="direct"} disabled={locked} onClick={()=>choose("direct")}>① 이메일·문자·전화로 직접 회신받기</button>
      <button type="button" className={[styles.secondary,styles.replyChoice].join(" ")} aria-pressed={method==="website"} disabled={locked} onClick={()=>choose("website")}>② 홈페이지에 재방문해 답변 확인</button>
    </div>
    {opened.direct && <div hidden={method!=="direct"}><p className={styles.deskHelp}>담당자가 선택한 이메일·문자 또는 전화로 직접 회신할 수 있습니다. 연락처 제공과 업무 알림 동의가 필요하며 자동 문자·메일은 발송하지 않습니다.</p>
      <AgentInquiryForm {...draft} requestedReply={requestedReply?.channel==="website" ? null : requestedReply} active={method==="direct"} guideActor={actor} initialSymptom={initialQuestion} reference={reference} initialMemo={initialMemo} idPrefix="ai-desk-direct-followup"/>
    </div>}
    {opened.website && <div hidden={method!=="website"}>
      <WebsiteRecheck {...draft} active={method==="website"} initialQuestion={initialQuestion} actor={actor}/>
    </div>}
    {!method && <p className={styles.deskHelp}>아직 접수 전입니다. 회신 방법을 선택하면 현재 상담 내용이 문의 초안에 반영됩니다.</p>}
  </section>;
}
