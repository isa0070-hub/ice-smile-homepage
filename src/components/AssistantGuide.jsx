"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import AssistantReferences from "@/components/AssistantReferences";
import AssistantFollowupChoice from "@/components/AssistantFollowupChoice";
import AssistantAttribution, { trackAssistantEvent } from "@/components/AssistantAttribution";
import { assistantTopics, getAssistantAnswer } from "@/lib/assistantGuide";
import { advanceGuide, changeGuideBranch } from "@/lib/assistantDialogue";
import { buildCustomerAssistantStatus } from "@/lib/assistantCustomerStatus";
import { branchSeo, branchSlugs } from "@/lib/branchSeo";
import { ASSISTANT_EMAIL_HREF } from "@/lib/assistantContact";
import styles from "@/app/assistant/page.module.css";

export default function AssistantGuide({ initialBranch = "", reference = null }) {
  const assistantStatus = buildCustomerAssistantStatus({modelFree:true});
  const [branch, setBranch] = useState(initialBranch);
  const [actor, setActor] = useState("");
  const [question, setQuestion] = useState("");
  const [context, setContext] = useState(null);
  const [error, setError] = useState("");
  const [locked, setLocked] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [excluded, setExcluded] = useState(false);
  const [messages, setMessages] = useState([]);
  const [handoff, setHandoff] = useState(false);
  const [resolved, setResolved] = useState(false);
  const handoffRef = useRef(null);
  const messagesRef = useRef(null);

  useEffect(() => {
    const container = messagesRef.current;
    if (messages.length && container?.lastElementChild) {
      container.scrollTo({ top: container.lastElementChild.offsetTop, behavior: "auto" });
    }
  }, [messages]);

  const changeBranch = slug => {
    setBranch(slug);
    setContext(value => changeGuideBranch(value, slug));
  };

  const resetGuide = () => {
    if (locked) return;
    setMessages([]);
    setContext(null);
    setQuestion("");
    setError("");
    setBranch(initialBranch);
    setActor("");
    setHandoff(false);
    setExcluded(false);
    setResolved(false);
    setConfirmReset(false);
  };

  const answerQuestion = (topicId = "") => {
    const text = topicId ? assistantTopics.find(topic => topic.id === topicId)?.question : question.trim();
    if (!text || locked) return false;
    const result = topicId
      ? { answer: getAssistantAnswer({ topicId, branchSlug: branch }) }
      : advanceGuide(context, text, branch, { useStaticCases: false });
    if (result.error) {
      setError(result.error);
      return false;
    }
    const { answer } = result;
    setError("");
    setResolved(false);
    setConfirmReset(false);
    if (!topicId) {
      setQuestion("");
      setContext(result.context);
      setBranch(result.context?.branch ?? branch);
      setExcluded(answer.match === "excluded");
      setHandoff(answer.match !== "excluded" && answer.needsConfirmation);
    }
    setMessages(previous => [
      ...(result.changedDevice || answer.match === "excluded" ? [] : previous.slice(-5)),
      { question: text, ...answer, changedDevice: result.changedDevice },
    ]);
    void trackAssistantEvent(answer.match === "fallback" ? "assistant_fallback" : "assistant_topic", {
      actor, branch: answer.branchSlug, topic: answer.id,
    });
    return answer.match !== "excluded";
  };

  const startHandoff = () => {
    if (locked || excluded) return;
    // If the customer has just typed a correction, include it before scrolling.
    if (question.trim() && !answerQuestion()) return;
    setHandoff(true);
    void trackAssistantEvent("assistant_handoff", { actor, branch, handoff: "online_inquiry" });
    window.requestAnimationFrame(() => {
      handoffRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      handoffRef.current?.focus({ preventScroll: true });
    });
  };

  const draft = context?.turns.join(" · ") || messages.at(-1)?.question || "";
  const currentModel = context?.model || context?.device || "기종 미확인";
  const unreviewed = !locked && Boolean(question.trim() || context?.conflict);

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
          <p>현재 공개 자동 안내는 등록된 모델·기본 수리 내용과 주의사항을 제공해. 모델과 증상이 맞는 공개 사례를 찾아볼 수 있어. 지점별로 승인된 예상 비용과 작업시간이 있으면 참고용으로만 안내해. 실제 가격·재고·작업 일정은 확정하지 않아. 갤럭시 제품군은 수리하지 않아.</p>
          <p>기본 안내로 해결되지 않았다면 고객의 의사를 먼저 확인하고, <strong>① 동의한 이메일·문자·전화로 담당자 직접 회신</strong> 또는 <strong>② 연락처 없이 비공개 문의번호를 발급받아 홈페이지 재방문</strong> 중 선택할 수 있어. 양쪽 모두 별도의 고객 동의가 필요해.</p>
          <p>이미 문의했다면 <a href="#website-recheck">비공개 답변 재조회</a>를 이용해 줘. 영업시간 약 1시간 후 재확인은 권장 시간일 뿐 답변 완료나 자동 알림을 보장하지 않아.</p>
          <p className={styles.small}>고객 AI 참고: <a href="/assistant/guide.json">기능·제약·회신 방법 JSON 안내</a>. 운영 검증 상태: {assistantStatus.delivery_assurances.reply_full_live_cycle === "production_synthetic_owner_reply_and_private_bearer_recheck_verified_20261218" ? "정식 홈페이지 내부 문의·텔레그램 답장·비공개 재조회 검증 완료 · 외부 AI 서비스의 실제 작동은 별도 확인 필요" : "운영 검증 정보 확인 중"}.</p>
        </aside>
        <div className={styles.controls}>
          <div>
            <label className={styles.label} htmlFor="assistant-branch">희망 지점</label>
            <select id="assistant-branch" value={branch} disabled={locked} onChange={event => changeBranch(event.target.value)}>
              <option value="">지점 선택 전</option>
              {branchSlugs.map((slug) => <option key={slug} value={slug}>{branchSeo[slug].shortName}</option>)}
            </select>
          </div>
          <fieldset className={styles.actorFieldset} disabled={locked}>
            <legend className={styles.label}>문의하는 분</legend>
            <label><input type="radio" name="assistant-actor" value="self" checked={actor === "self"} onChange={() => setActor("self")} /> 고객 직접 문의</label>
            <label><input type="radio" name="assistant-actor" value="customer_ai" checked={actor === "customer_ai"} onChange={() => setActor("customer_ai")} /> 고객 AI 비서 대리 문의</label>
          </fieldset>
        </div>
        <p className={styles.muted}>기기 한 대씩 문의해 주세요. 같은 화면에서 기종을 정정하거나 증상을 이어서 입력할 수 있습니다.</p>
        <div className={styles.topics}>
          {assistantTopics.map((topic) => <button type="button" key={topic.id} disabled={locked} onClick={() => answerQuestion(topic.id)}>{topic.label}</button>)}
        </div>
        <div ref={messagesRef} className={styles.messages} aria-live="polite" aria-relevant="additions text">
          {messages.length === 0 && <p className={styles.welcome}>모델 확인부터 방문 준비까지, 필요한 안내를 함께 확인해요.</p>}
          {messages.map((message, index) => (
            <article key={`${index}-${message.question}`} className={styles.message}>
              <p className={styles.question}>{message.question}</p>
              <div className={styles.reply}>
                <p className={styles.replyLabel}>{message.match === "excluded" ? "수리 취급 제외 안내" : message.match === "topic" ? "등록된 안내" : "질문과 관련된 공개 안내"}</p>
                {message.changedDevice && <p className={styles.scope}>제품군이 바뀌어 이전 기기의 증상과 질문을 이번 초안에서 제외했어요.</p>}
                <p className={styles.answer}>{message.answer}</p>
                {message.needsConfirmation && index === messages.length - 1 && !excluded && !locked && <>
                  <p className={styles.confirmation}>이 질문에는 매장 담당자의 확인이 필요할 수 있습니다. 동의 후 문의를 접수하면 텔레그램 업무 알림으로 전달하도록 요청합니다.</p>
                  <button type="button" className={styles.secondary} onClick={startHandoff}>담당자 확인 요청 및 회신 방법 선택</button>
                </>}
                <div className={styles.links}>{message.links.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}</div>
              </div>
            </article>
          ))}
        </div>
        {context && <div className={styles.summary} id="assistant-current-summary" aria-label="현재 상담 요약" role="status">
          <strong>{branch ? branchSeo[branch].shortName : "지점 미선택"} · {currentModel}</strong>
          <p>{draft}</p>
          {context.conflict && <p className={styles.deskError}>위에서 희망 지점을 다시 선택해 주세요.</p>}
          <span>{locked ? "기존 문의의 접수 상태를 아래에서 확인해 주세요." : "상담 중 · 미접수. 담당자 확인이 필요하면 아래에서 회신 방법을 선택해 주세요."}</span>
        </div>}
        {context?.model && !context.conflict && !locked && !excluded && messages.at(-1)?.match === "related" &&
          <AssistantReferences context={context} />}
        <form className={styles.askForm} onSubmit={(event) => { event.preventDefault(); answerQuestion(); }}>
          <label className={styles.label} htmlFor="assistant-question">궁금한 내용</label>
          <p id="assistant-question-help" className={styles.small}>모델명과 증상만 입력해 주세요. 이름·연락처는 직접 회신을 선택한 경우에만 아래 접수 양식에 입력해 주세요.</p>
          <textarea id="assistant-question" value={question} disabled={locked} onChange={(event) => { setQuestion(event.target.value); setError(""); }} maxLength={500} rows={3} aria-describedby="assistant-question-help" placeholder={context ? "확인한 증상이나 정정할 모델명을 이어서 입력해 주세요." : "예) 선릉점 아이폰 15 프로 액정이 깨졌어요. 수리비와 재고가 궁금해요."} required />
          {error && <p role="alert" className={styles.deskError}>{error}</p>}
          <button className={styles.primary} disabled={locked} type="submit">안내 확인하기</button>
        </form>
        <div className={styles.nextActions}>
          {messages.length > 0 && <button className={styles.secondary} type="button" disabled={resolved} onClick={() => { setResolved(true); void trackAssistantEvent("assistant_resolved", { actor, branch }); }}>{resolved ? "도움이 되었다니 다행이에요" : "안내로 해결했어요"}</button>}
          <button className={styles.secondary} type="button" disabled={excluded || locked} onClick={startHandoff}>추가 내용 문의하기</button>
          {!locked && (messages.length > 0 || handoff) && <button type="button" className={styles.secondary} onClick={() => setConfirmReset(true)}>새 상담</button>}
          <a href={ASSISTANT_EMAIL_HREF} className={styles.secondary} onClick={() => { void trackAssistantEvent("assistant_handoff", { actor, branch, handoff: "email" }); }}>이메일로 문의</a>
        </div>
        {confirmReset && !locked && <div className={styles.scope}>
          <p>현재 대화와 작성 중인 문의를 지우고 새로 시작할까요?</p>
          <button type="button" className={styles.secondary} onClick={resetGuide}>지우고 시작</button>{" "}
          <button type="button" className={styles.secondary} onClick={() => setConfirmReset(false)}>계속 상담</button>
        </div>}
        <p className={styles.small}>자동 안내 질문은 이 화면에서만 처리됩니다. 미확인 내용은 문의 초안으로 표시됩니다. 고객 동의 후 접수가 완료되어야 매장에 전달되며, 텔레그램 수신 여부는 별도입니다.</p>
      </section>

      {handoff && <section ref={handoffRef} tabIndex={-1} className={styles.handoff} id="assistant-inquiry" aria-labelledby="assistant-inquiry-title" data-assistant-interaction>
        <h2 id="assistant-inquiry-title">지점에 추가 내용 문의</h2>
        <p className={styles.muted}>고객 AI 비서가 연락처를 제공해 직접 회신받을지, 연락처 없이 홈페이지에 다시 방문해 답변을 확인할지 선택합니다. 두 방식 모두 고객의 명시적 동의가 필요합니다.</p>
        {actor === "customer_ai" && <p className={styles.scope}>고객의 연락처 제공과 문의 제출에 대한 동의를 확인한 뒤 작성해 주세요.</p>}
        {unreviewed && <p className={styles.deskError} role="alert">
          {question.trim() ? "아직 반영되지 않은 입력이 있어요. 위에서 ‘안내 확인하기’를 누르거나 입력을 지워 주세요." : "문의 전에 위에서 희망 지점을 선택해 주세요."}
        </p>}
        <fieldset className={styles.draftBoundary} disabled={unreviewed}>
        <AssistantFollowupChoice
          initialBranch={branch}
          initialQuestion={draft}
          initialDevice={context?.device || ""}
          initialModel={context?.model || ""}
          onSubmissionLockChange={setLocked}
          actor={actor}
          reference={reference}
          initialMemo={`Guidance follow-up. Requester (self-declared): ${actor || "unspecified"}. Staff reply requested.`}
        />
        </fieldset>
      </section>}
    </>
  );
}
