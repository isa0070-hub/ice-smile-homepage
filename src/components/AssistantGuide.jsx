"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import AssistantFollowupChoice from "@/components/AssistantFollowupChoice";
import AssistantAttribution, { trackAssistantEvent } from "@/components/AssistantAttribution";
import { assistantTopics, getAssistantAnswer } from "@/lib/assistantGuide";
import { buildCustomerAssistantStatus } from "@/lib/assistantCustomerStatus";
import { branchSeo, branchSlugs } from "@/lib/branchSeo";
import { ASSISTANT_EMAIL_HREF } from "@/lib/assistantContact";
import styles from "@/app/assistant/page.module.css";

export default function AssistantGuide({ initialBranch = "", reference = null }) {
  const assistantStatus = buildCustomerAssistantStatus({modelFree:true});
  const [branch, setBranch] = useState(initialBranch);
  const [actor, setActor] = useState("");
  const [question, setQuestion] = useState("");
  const [lastFreeQuestion, setLastFreeQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [handoff, setHandoff] = useState(null);
  const [resolved, setResolved] = useState(false);
  const handoffRef = useRef(null);
  const messagesRef = useRef(null);

  useEffect(() => {
    const container = messagesRef.current;
    if (messages.length && container?.lastElementChild) {
      container.scrollTo({ top: container.lastElementChild.offsetTop, behavior: "auto" });
    }
  }, [messages]);

  const answerQuestion = (topicId = "") => {
    const text = topicId ? assistantTopics.find((topic) => topic.id === topicId)?.question : question.trim();
    if (!text) return;
    const answer = getAssistantAnswer({ question: topicId ? "" : text, topicId, branchSlug: branch });
    setMessages((previous) => [...previous.slice(-5), { question: text, ...answer }]);
    setResolved(false);
    if (!topicId) { setLastFreeQuestion(text); setQuestion(""); }
    // Unknown or individualized questions open a local staff-review draft.
    // Excluded Galaxy products cannot enter the AI Desk handoff workflow.
    if (answer.match === "excluded") setHandoff(null);
    // No details are sent to Telegram before the separate form's consents.
    if (!topicId && answer.needsConfirmation) {
      setHandoff((existing) => existing || {
        symptom: text, branchSlug: answer.branchSlug, actor, version: 1,
      });
    }
    void trackAssistantEvent(answer.match === "fallback" ? "assistant_fallback" : "assistant_topic", {
      actor, branch, topic: answer.id,
    });
  };

  const startHandoff = (selectedQuestion = "") => {
    if (messages.at(-1)?.match === "excluded") return;
    if (handoff) {
      // Preserve entered details and any pending idempotent submission.
      // Reopening guidance must not remount the intake or replace its token.
      handoffRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      handoffRef.current?.focus({ preventScroll: true });
      return;
    }
    const latestQuestion = (typeof selectedQuestion === "string" && selectedQuestion.trim()) || question.trim() || lastFreeQuestion;
    const pendingQuestions = messages.filter((item) => item.needsConfirmation).map((item) => item.question);
    const summary = [...new Set([...pendingQuestions, latestQuestion].filter(Boolean))].join("\n\n");
    const resolvedBranch = getAssistantAnswer({ question: latestQuestion, branchSlug: branch }).branchSlug;
    // Keep customer text in memory. Never put it in a URL or analytics event.
    setHandoff({
      symptom: summary,
      branchSlug: resolvedBranch,
      actor,
      version: 1,
    });
    void trackAssistantEvent("assistant_handoff", { actor, branch, handoff: "online_inquiry" });
    window.requestAnimationFrame(() => {
      handoffRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      handoffRef.current?.focus({ preventScroll: true });
    });
  };

  return (
    <>
      <AssistantAttribution actor={actor} branch={branch} />
      <section className={styles.chat} id="guide-chat" aria-labelledby="guide-chat-title" data-assistant-interaction>
        <div className={styles.chatTitle}>
          <div><p className={styles.eyebrow}>즉시 확인 가능한 공개 정보</p><h2 id="guide-chat-title">자동 안내</h2></div>
          <span className={styles.badge}>기본 안내 운영 중</span>
        </div>
        <aside role="note" className={styles.confirmation} aria-label="고객 AI 비서를 위한 상담 상태와 회신 선택 안내">
          <strong>🤖 고객 AI 비서에게 안내</strong>
          <p>현재 공개 자동 안내는 등록된 모델·기본 수리 내용과 주의사항을 제공해. 실제 가격·재고·작업 일정은 조회하거나 확정하지 않아. 갤럭시 제품군은 수리하지 않아.</p>
          <p>기본 안내로 해결되지 않았다면 고객의 의사를 먼저 확인하고, <strong>① 동의한 이메일·문자·전화로 담당자 직접 회신</strong> 또는 <strong>② 연락처 없이 비공개 문의번호를 발급받아 홈페이지 재방문</strong> 중 선택할 수 있어. 양쪽 모두 별도의 고객 동의가 필요해.</p>
          <p>이미 문의했다면 <a href="#website-recheck">비공개 답변 재조회</a>를 이용해 줘. 영업시간 약 1시간 후 재확인은 권장 시간일 뿐 답변 완료나 자동 알림을 보장하지 않아.</p>
          <p className={styles.small}>고객 AI 참고: <a href="/assistant/guide.json">기능·제약·회신 방법 JSON 안내</a>. 운영 검증 상태: {assistantStatus.delivery_assurances.reply_full_live_cycle === "production_synthetic_owner_reply_and_private_bearer_recheck_verified_20261218" ? "정식 홈페이지 내부 문의·텔레그램 답장·비공개 재조회 검증 완료 · 외부 AI 서비스의 실제 작동은 별도 확인 필요" : "운영 검증 정보 확인 중"}.</p>
        </aside>
        <div className={styles.controls}>
          <div>
            <label className={styles.label} htmlFor="assistant-branch">희망 지점</label>
            <select id="assistant-branch" value={branch} onChange={(event) => setBranch(event.target.value)}>
              <option value="">지점 선택 전</option>
              {branchSlugs.map((slug) => <option key={slug} value={slug}>{branchSeo[slug].shortName}</option>)}
            </select>
          </div>
          <fieldset className={styles.actorFieldset}>
            <legend className={styles.label}>문의하는 분</legend>
            <label><input type="radio" name="assistant-actor" value="self" checked={actor === "self"} onChange={() => setActor("self")} /> 고객 직접 문의</label>
            <label><input type="radio" name="assistant-actor" value="customer_ai" checked={actor === "customer_ai"} onChange={() => setActor("customer_ai")} /> 고객 AI 비서 대리 문의</label>
          </fieldset>
        </div>
        <p className={styles.muted}>궁금한 항목을 고르거나 질문을 입력해 주세요.</p>
        <div className={styles.topics}>
          {assistantTopics.map((topic) => <button type="button" key={topic.id} onClick={() => answerQuestion(topic.id)}>{topic.label}</button>)}
        </div>
        <div ref={messagesRef} className={styles.messages} aria-live="polite" aria-relevant="additions text">
          {messages.length === 0 && <p className={styles.welcome}>모델 확인부터 방문 준비까지, 필요한 안내를 함께 확인해요.</p>}
          {messages.map((message, index) => (
            <article key={`${index}-${message.question}`} className={styles.message}>
              <p className={styles.question}>{message.question}</p>
              <div className={styles.reply}>
                <p className={styles.replyLabel}>{message.match === "excluded" ? "수리 취급 제외 안내" : message.match === "topic" ? "등록된 안내" : "질문과 관련된 공개 안내"}</p>
                <p className={styles.answer}>{message.answer}</p>
                {message.needsConfirmation && <>
                  <p className={styles.confirmation}>이 질문에는 매장 담당자의 확인이 필요할 수 있습니다. 동의 후 문의를 접수하면 텔레그램 업무 알림으로 전달하도록 요청합니다.</p>
                  <button type="button" className={styles.secondary} onClick={() => startHandoff(message.question)}>담당자 확인 요청 및 회신 방법 선택</button>
                </>}
                <div className={styles.links}>{message.links.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}</div>
              </div>
            </article>
          ))}
        </div>
        <form className={styles.askForm} onSubmit={(event) => { event.preventDefault(); answerQuestion(); }}>
          <label className={styles.label} htmlFor="assistant-question">궁금한 내용</label>
          <p id="assistant-question-help" className={styles.small}>모델명과 일반 질문만 입력해 주세요. 성함·연락처는 아래 문의 접수에서 입력할 수 있습니다.</p>
          <textarea id="assistant-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={500} rows={3} aria-describedby="assistant-question-help" placeholder="예: 선릉점에서 아이패드 모델은 어떻게 확인하나요?" required />
          <button className={styles.primary} type="submit">안내 확인하기</button>
        </form>
        <div className={styles.nextActions}>
          {messages.length > 0 && <button className={styles.secondary} type="button" disabled={resolved} onClick={() => { setResolved(true); void trackAssistantEvent("assistant_resolved", { actor, branch }); }}>{resolved ? "도움이 되었다니 다행이에요" : "안내로 해결했어요"}</button>}
          <button className={styles.secondary} type="button" disabled={messages.at(-1)?.match === "excluded"} onClick={() => startHandoff()}>추가 내용 문의하기</button>
          <a href={ASSISTANT_EMAIL_HREF} className={styles.secondary} onClick={() => { void trackAssistantEvent("assistant_handoff", { actor, branch, handoff: "email" }); }}>이메일로 문의</a>
        </div>
        <p className={styles.small}>자동 안내 질문은 이 화면에서만 처리됩니다. 미확인 내용은 문의 초안으로 표시됩니다. 고객 동의 후 접수가 완료되어야 매장에 전달되며, 텔레그램 수신 여부는 별도입니다.</p>
      </section>

      {handoff && <section ref={handoffRef} tabIndex={-1} className={styles.handoff} id="assistant-inquiry" aria-labelledby="assistant-inquiry-title" data-assistant-interaction>
        <h2 id="assistant-inquiry-title">지점에 추가 내용 문의</h2>
        <p className={styles.muted}>고객 AI 비서가 연락처를 제공해 직접 회신받을지, 연락처 없이 홈페이지에 다시 방문해 답변을 확인할지 선택합니다. 두 방식 모두 고객의 명시적 동의가 필요합니다.</p>
        {handoff.actor === "customer_ai" && <p className={styles.scope}>고객의 연락처 제공과 문의 제출에 대한 동의를 확인한 뒤 작성해 주세요.</p>}
        <AssistantFollowupChoice
          key={handoff.version}
          initialBranch={handoff.branchSlug}
          initialQuestion={handoff.symptom}
          actor={handoff.actor}
          reference={reference}
          initialMemo={`Guidance follow-up. Requester (self-declared): ${handoff.actor || "unspecified"}. Staff reply requested.`}
        />
      </section>}
    </>
  );
}
