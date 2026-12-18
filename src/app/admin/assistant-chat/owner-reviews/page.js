"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { adminFetch } from "@/lib/adminClient";
import OwnerAsyncFollowups from "@/components/OwnerAsyncFollowups";
import AssistantRoundtripSmoke from "@/components/AssistantRoundtripSmoke";
import { createInquirySubmissionToken, submitOnlineInquiry } from "@/lib/inquiryClient";
import { makeInternalIphoneInquiryTest } from "@/lib/assistantInternalIphoneInquiryTest";
import styles from "../page.module.css";

export default function OwnerReviewsPage() {
  const [reviews,setReviews]=useState([]);
  const [reviewEnabled,setReviewEnabled]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [drafts,setDrafts]=useState({});
  const [result,setResult]=useState("");
  const [telegramCheck,setTelegramCheck]=useState(null);
  const [telegramChecking,setTelegramChecking]=useState(false);
  const [telegramTestBusy,setTelegramTestBusy]=useState(false);
  const [telegramTestResult,setTelegramTestResult]=useState("");
  const [realTestBusy,setRealTestBusy]=useState(false);
  const [realTestComplete,setRealTestComplete]=useState(false);
  const [realTestUncertain,setRealTestUncertain]=useState(false);
  const [realTestResult,setRealTestResult]=useState("");
  const realTestRequest = useRef(null);
  const realTestSubmitting = useRef(false);
  const [dedicatedCheck,setDedicatedCheck]=useState(null);
  const [dedicatedChecking,setDedicatedChecking]=useState(false);
  const inspectedAutomatically = useRef(false);

  async function refresh() {
    setBusy(true); setError("");
    try {
      const payload=await adminFetch("/api/admin/assistant-chat/owner-reviews");
      setReviewEnabled(payload.enabled !== false);
      setReviews(Array.isArray(payload.reviews)?payload.reviews:[]);
    } catch(e) {
      setReviewEnabled(null);
      setError(e?.message||"담당자 확인 요청을 불러오지 못했습니다.");
    }
    finally {setBusy(false);}
  }
  useEffect(()=>{
    void refresh();
    // One read-only check when an authenticated administrator opens this page.
    // Does not call setWebhook, getUpdates, or modify the shop's existing bot.
    if (!inspectedAutomatically.current) {
      inspectedAutomatically.current = true;
      void inspectTelegram();
      void inspectDedicatedBot();
    }
  },[]);
  async function inspectDedicatedBot() {
    setDedicatedChecking(true);
    try {
      const status=await adminFetch("/api/admin/assistant-chat/owner-bot-status");
      setDedicatedCheck(status);
    } catch {
      setDedicatedCheck(null);
    } finally {setDedicatedChecking(false);}
  }
  async function inspectTelegram() {
    setTelegramChecking(true); setError("");
    try {
      const response = await adminFetch("/api/admin/assistant-chat/telegram-owner-status?inspect=1");
      setTelegramCheck(response);
    } catch (error) {
      setTelegramCheck(null);
      setError(error?.message || "텔레그램 수신 설정을 확인하지 못했습니다.");
    } finally { setTelegramChecking(false); }
  }
  async function sendTelegramTest(kind = "basic") {
    const isEmailTest = kind === "iphone_email";
    if (!window.confirm(isEmailTest
      ? "새로 만든 AI Desk 전용 봇(@ismileagain_aidesk_bot) 1:1 대화로 아이폰 액정수리·매장 이메일 테스트를 1건 보낼까? 기존 접수 알림방에는 보내지 않아."
      : "기존 접수 알림 봇으로만 시험 메시지를 1건 보낼까? 새 AI Desk 전용 봇에는 전송되지 않으며, 고객 접수·연락처·DB 기록은 만들지 않아.")) return;
    setTelegramTestBusy(true); setTelegramTestResult(""); setError("");
    try {
      const response = await adminFetch("/api/admin/assistant-chat/telegram-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isEmailTest ? { kind: "iphone_email" } : {}),
      });
      if (response.telegramAccepted !== true) throw new Error("텔레그램 발송 승인 결과를 확인하지 못했어.");
      setTelegramTestResult(isEmailTest
        ? "새 AI Desk 전용 봇(@ismileagain_aidesk_bot)에 테스트 전송이 수락됐어. 전용 봇의 1:1 대화에서 '요청 회신 이메일'을 확인해 줘. 고객 DB에는 테스트 접수를 저장하지 않았어."
        : "기존 접수 알림 봇으로 테스트 메시지 전송이 수락됐어. 새 AI Desk 전용 봇 시험은 해당 봇의 1:1 채팅에서 /test로 진행해.");
    } catch (error) {
      setError(error?.message || "텔레그램 테스트 문의를 보내지 못했어.");
    } finally {
      setTelegramTestBusy(false);
    }
  }

  async function sendRealIphoneInquiryTest() {
    if (realTestSubmitting.current || realTestComplete) return;
    if (!realTestRequest.current) {
      const approved=window.confirm(
        "실제 온라인 문의 API를 사용해서 '아이폰 액정수리' 내부 테스트 1건을 접수할까? " +
        "매장의 공개 전화번호/회신 이메일만 사용하고 실제 문의 DB에 테스트 접수 1건이 남아. " +
        "고객에게 연락하거나 예약하지 않아. 접수 알림은 새 AI Desk 전용 봇 1:1 대화로 전달돼."
      );
      if (!approved) return;
      realTestRequest.current = {
        token: createInquirySubmissionToken(),
        payload: makeInternalIphoneInquiryTest(),
      };
    }
    realTestSubmitting.current=true;
    setRealTestBusy(true);
    setRealTestResult("");
    try {
      const response=await submitOnlineInquiry(realTestRequest.current.payload,realTestRequest.current.token);
      const accepted=response.telegramNotification==="sent";
      setRealTestComplete(true);
      setRealTestUncertain(false);
      setRealTestResult(accepted
        ? "✅ 실제 접수 DB 저장 및 Telegram API 수락 확인. 새 AI Desk 전용 봇(@ismileagain_aidesk_bot)에서 '[AI Desk 내부 실접수 테스트]'와 '요청 회신 이메일'을 확인해 줘. 직원 열람은 별도 확인해야 해."
        : response.duplicate
          ? "⚠️ 이전 요청이 DB에 저장된 사실은 확인했지만, 당시 텔레그램 전송 결과는 확인할 수 없어. 중복 발송을 방지하기 위해 재전송하지 않았어."
          : "⚠️ 실제 접수는 DB에 저장됐지만 텔레그램 전송이 확인되지 않았어. 온라인 접수 관리자에서 동일한 테스트 항목을 확인해 줘.");
    } catch (error) {
      setRealTestUncertain(true);
      setRealTestResult("⚠️ 접수 결과를 확정하지 못했어. 새 접수를 만들지 않도록 이 화면에서 '같은 접수 재확인'을 누르면 동일한 요청 식별자로 확인해.");
    } finally {
      realTestSubmitting.current=false;
      setRealTestBusy(false);
    }
  }

  async function submit(item) {
    if(item.status!=="pending"||!drafts[item.id]?.trim())return;
    const answer=drafts[item.id].trim();
    if(!window.confirm(`접수번호 ${item.inquiryId} · ${item.branch} 담당자 답변을 원래 상담방에 저장할까요? 저장한 답변은 수정할 수 없습니다.`))return;
    setBusy(true);setError("");setResult("");
    try {
      const response=await adminFetch("/api/admin/assistant-chat/owner-reviews",{
        method:"POST",body:JSON.stringify({reviewId:item.id,answer}),
        headers:{"Content-Type":"application/json"},
      });
      if(response.status!=="answered")throw new Error("답변 저장을 확인하지 못했습니다.");
      setResult(`접수번호 ${item.inquiryId}의 담당자 답변이 원래 비공개 상담방에 저장됐어. 고객의 실제 열람까지 확인한 것은 아니야.`);
      await refresh();
    } catch(e){setError(e?.message||"답변을 저장하지 못했습니다.");}
    finally{setBusy(false);}
  }

  return <main className={styles.page}>
    <header className={styles.header}>
      <div><p className={styles.eyebrow}>AI DESK · OWNER REVIEW</p><h1>담당자 확인 요청</h1>
        <p className={styles.description}>고객 동의를 받아 제출된 온라인 문의 중 원래 AI 상담방과 연결된 건만 표시해.</p>
      </div>
      <div className={styles.headerActions}>
        <button type="button" className={styles.primaryButton} disabled={busy} onClick={()=>void refresh()}>새로고침</button>
        <Link className={styles.secondaryButton} href="/admin/assistant-chat">AI 상담 내역</Link>
        <button className={styles.secondaryButton} type="button" disabled={dedicatedChecking}
          onClick={() => void inspectDedicatedBot()}>
          {dedicatedChecking ? "전용 봇 조회 중…" : "새 AI Desk 전용 봇 상태 확인"}
        </button>
        <button className={styles.secondaryButton} type="button" disabled={telegramChecking}
          onClick={() => void inspectTelegram()}>{telegramChecking ? "기존 텔레그램 상태 조회 중…" : "기존 텔레그램 수신 상태 확인"}</button>
      </div>
    </header>
    {error && <p className={styles.errorPanel} role="alert">{error}</p>}
    {dedicatedCheck && <aside className={styles.countingNote} role="status">
      <strong>새 AI Desk 전용 봇 (기존 접수 알림과 별도)</strong>
      <p>미리보기: {dedicatedCheck.preview ? "예" : "아니오"}
        {" · "}담당자 확인 연결: {dedicatedCheck.privateReviewEnabled ? "활성" : "비활성"}
        {" · "}새 봇 자동 알림: {dedicatedCheck.dedicatedBotDispatchEnabled ? "설정 준비됨" : "비활성"}
      </p>
      <p>상담 결과 자동 요약 (고객 연락처·원문 제외): {dedicatedCheck.operationalDigestReady ? "설정 준비됨" : "비활성"}. AI 답변 완료 후 전용 봇으로 보내는 운영 요약으로, 고객 확인 요청/답변 전달과는 별개야.</p>
      <p>전용 봇 수신 서버: {dedicatedCheck.dedicatedBotConfigured===null?"확인 불가":dedicatedCheck.dedicatedBotConfigured?"인증 구성됨":"미설정"}
        {" · "}담당자 계정: {dedicatedCheck.ownerIdentityBound===null?"확인 불가":dedicatedCheck.ownerIdentityBound?"연결":"미등록"}
      </p>
      <p className={styles.caption}>새 봇의 설정 상태만 읽어와. 실제 고객 문의 발송이나 답변 반환은 동의된 접수와 별도 왕복 검증 후 확인해야 해. 기존 텔레그램 설정은 변경하지 않아.</p>
    </aside>}
    {telegramChecking && !telegramCheck && <p role="status">기존 텔레그램 수신 상태를 읽기 전용으로 확인 중이야.</p>}
    {telegramCheck && <aside className={styles.countingNote} role="status">
      <strong>텔레그램 답장 연동 사전점검 (읽기 전용)</strong>
      <p>대상: {telegramCheck.preview ? "미리보기" : "미리보기가 아님"} · 담당자 답변 연결: {telegramCheck.ownerReviewEnabled ? "활성" : "비활성"}
        · 텔레그램 답장 수신: {telegramCheck.telegramReceiverReady ? "활성" : "비활성"}</p>
      <p>기존 봇의 수신 방식: {({
        none: "등록된 웹훅 없음 (별도 폴링 사용 여부는 확인되지 않음)",
        this_preview: "현재 미리보기 URL",
        other_consumer: "다른 수신 주소 사용 중",
        not_configured: "봇 토큰 없음",
        unavailable: "API 조회 실패",
        not_checked: "확인 전",
      })[telegramCheck.webhookStatus] || "미확인"}</p>
      <p className={styles.caption}>이 상태 확인 버튼은 기존 웹훅이나 봇 설정을 변경하지 않아. 다른 주소에서 수신 중이라면 절대 덮어쓰지 말고 기존 처리 흐름과 연동해야 해.</p>
      {telegramCheck.preview && <div>
        <button className={styles.secondaryButton} type="button" disabled={telegramTestBusy||busy}
          onClick={() => void sendTelegramTest()}>
          {telegramTestBusy ? "텔레그램 테스트 발송 중…" : "기존 접수 알림 봇 테스트 발송"}
        </button>
        <button className={styles.primaryButton} type="button" disabled={telegramTestBusy||busy}
          onClick={() => void sendTelegramTest("iphone_email")}>
          {telegramTestBusy ? "전송 확인 중…" : "아이폰 액정수리 + 이메일 주소 테스트 전송"}
        </button>
        <p className={styles.caption}>첫 버튼은 기존 접수 알림 봇, 두 번째 이메일 테스트 버튼은 새 AI Desk 전용 봇으로 보내며 DB 접수는 만들지 않아.</p>
        <div style={{marginTop:14,padding:"14px 0",borderTop:"1px solid #dbe5ef"}}>
          <strong>실제 접수 경로 검증</strong>
          <p className={styles.caption}>아래 버튼은 실제 온라인 문의 API → DB 저장 → 새 AI Desk 전용 봇 전송을 시험해. 가상 아이폰 액정수리 문의와 매장 연락처만 사용하며 실제 접수 목록에 테스트 1건이 남아. 인증된 관리자 확인 후에만 실행해.</p>
          <button className={styles.primaryButton} type="button"
            disabled={realTestBusy||realTestComplete||busy}
            onClick={()=>void sendRealIphoneInquiryTest()}>
            {realTestBusy?"접수 결과 확인 중…":realTestComplete?"내부 실접수 검증 완료":realTestUncertain?"같은 접수 재확인":"아이폰 액정수리 실접수·이메일 텔레그램 테스트"}
          </button>
          {realTestResult && <p role="status">{realTestResult}</p>}
        </div>
        <p className={styles.caption}>새 AI Desk 봇의 기존 상담 왕복 기능은 변경하지 않았어. 개인정보를 쓰는 실제 고객 문의는 별도 동의가 필요해.</p>
      </div>}
      {telegramTestResult && <p role="status">{telegramTestResult}</p>}
    </aside>}
    {result && <p role="status">{result}</p>}
    {reviewEnabled===false && <aside className={styles.countingNote} role="status">
      <strong>담당자 답변 연결 기능은 현재 준비 중이야.</strong>
      <p>미리보기 환경에서 아직 활성화하지 않았으므로 확인 요청 목록을 조회하거나 답변을 저장하지 않아. 고장이나 접수 0건을 의미하지 않아.</p>
      <p><Link href="/admin/online-inquiries">기존 온라인 접수 관리자에서 접수 내역 확인하기</Link></p>
    </aside>}
    {reviewEnabled===true&&reviews.length===0&&!busy&&<p>현재 연결된 담당자 확인 요청이 없어. 기존 접수 건수와는 달라. 일반 온라인 접수 관리자에서 별도로 확인해 줘.</p>}
    <div className={styles.workspace}>
      <section className={styles.panel} aria-label="AI Desk 담당자 확인 대기 목록">
        {reviews.map((item)=><article key={item.id} className={styles.countingNote}>
          <h2>접수번호 {item.inquiryId} · {item.branch} · {item.status==="answered"?"답변 저장됨":"답변 대기"}</h2>
          <p>기기: {item.device||"미확인"} · 모델: {item.model||"미확인"}</p>
          <p style={{whiteSpace:"pre-wrap"}}>{item.symptom}</p>
          {item.status==="pending"?<div>
            <label htmlFor={`owner-answer-${item.id}`}>고객에게 전달할 확인된 답변</label>
            <textarea id={`owner-answer-${item.id}`} rows={5} maxLength={1800} value={drafts[item.id]||""}
              onChange={e=>setDrafts(p=>({...p,[item.id]:e.target.value}))}
              style={{display:"block",width:"100%",maxWidth:740,margin:"10px 0",padding:12}}/>
            <button className={styles.primaryButton} type="button" disabled={busy||!drafts[item.id]?.trim()}
              onClick={()=>void submit(item)}>이 상담방에 답변 저장</button>
          </div>:<p style={{whiteSpace:"pre-wrap"}}><strong>담당자 확인 답변:</strong> {item.answer}</p>}
        </article>)}
      </section>
    </div>
    <AssistantRoundtripSmoke />
    <OwnerAsyncFollowups />
    <p className={styles.caption}>이 화면은 고객에게 이메일·문자를 발송하지 않아. 홈페이지 재조회 문의에는 별도 문의번호와 조회키가 필요해.</p>
  </main>;
}
