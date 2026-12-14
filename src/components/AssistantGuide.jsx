"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import InquiryForm from "@/components/InquiryForm";
import AssistantAttribution, { trackAssistantEvent } from "@/components/AssistantAttribution";
import { assistantTopics, getAssistantAnswer } from "@/lib/assistantGuide";
import { branchSeo, branchSlugs } from "@/lib/branchSeo";
import { ASSISTANT_EMAIL_HREF } from "@/lib/assistantContact";
import styles from "@/app/assistant/page.module.css";

export default function AssistantGuide({ initialBranch = "" }) {
  const [branch, setBranch] = useState(initialBranch);
  const [actor, setActor] = useState("");
  const [question, setQuestion] = useState("");
  const [lastFreeQuestion, setLastFreeQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [handoff, setHandoff] = useState(null);
  const [submitted, setSubmitted] = useState(false);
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
    void trackAssistantEvent(answer.match === "fallback" ? "assistant_fallback" : "assistant_topic", {
      actor, branch, topic: answer.id,
    });
  };

  const startHandoff = () => {
    const latestQuestion = question.trim() || lastFreeQuestion;
    const resolvedBranch = getAssistantAnswer({ question: latestQuestion, branchSlug: branch }).branchSlug;
    // Keep customer text in memory. Never put it in a URL or analytics event.
    setHandoff({
      symptom: latestQuestion.slice(0, 500),
      branchName: branchSeo[resolvedBranch]?.shortName || "",
      actor,
      version: (handoff?.version || 0) + 1,
    });
    setSubmitted(false);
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
                <p className={styles.replyLabel}>{message.match === "topic" ? "등록된 안내" : "질문과 관련된 공개 안내"}</p>
                <p className={styles.answer}>{message.answer}</p>
                {message.needsConfirmation && <p className={styles.confirmation}>개별 기기의 비용·재고·일정은 이 답변으로 확정되지 않습니다.</p>}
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
          <button className={styles.secondary} type="button" onClick={startHandoff}>추가 내용 문의하기</button>
          <a href={ASSISTANT_EMAIL_HREF} className={styles.secondary} onClick={() => { void trackAssistantEvent("assistant_handoff", { actor, branch, handoff: "email" }); }}>이메일로 문의</a>
        </div>
        <p className={styles.small}>자동 안내 질문은 이 화면에서만 처리됩니다. 문의를 제출한 경우에만 내용이 지점으로 전달됩니다.</p>
      </section>

      {handoff && <section ref={handoffRef} tabIndex={-1} className={styles.handoff} id="assistant-inquiry" aria-labelledby="assistant-inquiry-title" data-assistant-interaction>
        <h2 id="assistant-inquiry-title">지점에 추가 내용 문의</h2>
        <p className={styles.muted}>담당자가 내용을 확인한 뒤 남겨 주신 연락처로 안내합니다. 접수만으로 방문 예약이나 수리 비용이 확정되지는 않습니다.</p>
        {handoff.actor === "customer_ai" && <p className={styles.scope}>고객의 연락처 제공과 문의 제출에 대한 동의를 확인한 뒤 작성해 주세요.</p>}
        {submitted ? <div role="status" className={styles.success}><strong>추가 문의가 접수되었습니다.</strong><p>지점에서 확인 후 연락드립니다. 같은 내용을 다시 제출하지 않으셔도 됩니다.</p></div> : <InquiryForm
          key={handoff.version}
          formLocation="assistant_page"
          idPrefix="assistant-inquiry"
          initialPreferredBranch={handoff.branchName}
          initialSymptom={handoff.symptom}
          initialMemo={`자동 안내에서 추가 문의 / 문의 주체: ${handoff.actor === "customer_ai" ? "고객 AI 비서 대리 문의(선택값)" : handoff.actor === "self" ? "고객 직접 문의(선택값)" : "선택 안 함"}`}
          feedbackMode="inline"
          requireBranchSelection
          onSubmitted={() => setSubmitted(true)}
        />}
      </section>}
    </>
  );
}
