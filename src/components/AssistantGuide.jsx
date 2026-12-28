"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { REPLY_AVERAGE } from "@/lib/assistantRecheckTiming";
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
  const [requestedReply, setRequestedReply] = useState(null);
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
    setRequestedReply(null);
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
      // Changing the topic must not silently discard a manually edited draft.
      if (answer.match === "excluded") {
        setHandoff(false);
        setRequestedReply(null);
      }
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

  const startHandoff = (channel = "") => {
    if (locked || excluded) return;
    // If the customer has just typed a correction, include it before scrolling.
    if (question.trim() && !answerQuestion()) return;
    if (context?.conflict && !question.trim()) {
      document.getElementById("assistant-branch")?.focus();
      return;
    }
    setResolved(false);
    if (channel) setRequestedReply(previous => ({ channel, sequence: (previous?.sequence || 0) + 1 }));
    setHandoff(true);
    void trackAssistantEvent("assistant_handoff", { actor, branch, handoff: "online_inquiry" });
    window.requestAnimationFrame(() => {
      handoffRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      handoffRef.current?.focus({ preventScroll: true });
    });
  };

  const latest = messages.at(-1);
  const showChoices = latest?.needsConfirmation && !excluded && !locked && !resolved;
  const draft = context?.turns.join(" · ") || latest?.question || "";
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
          <p>모델과 증상에 맞는 수리사례를 찾고, 매장에서 공개한 예상 비용과 작업시간이 있으면 참고용으로 안내합니다. 부품과 기기 상태에 따라 달라질 수 있습니다. 갤럭시 제품군은 수리하지 않습니다.</p>
          <p>자동 안내로 해결되지 않으면 고객에게 <strong>홈페이지에서 답변 확인</strong> 또는 <strong>이메일·전화·문자로 답변 받기</strong> 중 어느 쪽을 원하는지 물어보세요. 비공개 문의 접수가 완료되면 문의번호와 조회키를 보관하고 언제 다시 방문할지 고객에게 알려 주세요.</p>
          <p>{REPLY_AVERAGE} 영업 종료 후에는 다음 날 영업이 시작된 뒤, 휴무라면 다음 영업일에 <a href="#website-recheck">비공개 답변 재조회</a>에서 확인해 주세요.</p>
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
        {showChoices && <section className={styles.replyOptions} aria-label="담당자 답변 방법 선택">
          <strong>{actor === "customer_ai" ? "고객님은 어떻게 답변받길 원하시나요?" : "담당자 답변을 어떻게 받으시겠어요?"}</strong>
          <p>{latest.matchedTopicIds?.includes("estimate")
            ? "희망 지점에서 기기 상태와 부품 재고, 대기 상황을 확인해 예상 비용과 시간을 안내해 드립니다."
            : "여기서 확인하기 어려운 내용은 희망 지점에 이어서 문의할 수 있습니다."}</p>
          <p>홈페이지 답변을 선택하시면 접수 후 약 30분 뒤에 다시 방문해 주세요. 영업 종료 후에는 다음 날 영업 시작 후에, 휴무라면 다음 영업일에 확인해 주세요.</p>
          {context?.conflict && <p role="alert">먼저 위에서 희망 지점을 한 곳으로 정해 주세요.</p>}
          <div className={styles.replyButtons}>
            <button type="button" onClick={() => startHandoff("website")}>홈페이지에서 답변 확인<small>연락처 없이 비공개로 접수</small></button>
            <button type="button" onClick={() => startHandoff("email")}>이메일로 답변 받기</button>
            <button type="button" onClick={() => startHandoff("call")}>전화로 답변 받기</button>
            <button type="button" onClick={() => startHandoff("sms")}>문자로 답변 받기</button>
          </div>
          <small>방법을 선택하면 작성 화면이 열립니다. 동의 후 접수를 완료해야 매장에 전달됩니다.</small>
        </section>}
        <form className={styles.askForm} onSubmit={(event) => { event.preventDefault(); answerQuestion(); }}>
          <label className={styles.label} htmlFor="assistant-question">궁금한 내용</label>
          <p id="assistant-question-help" className={styles.small}>모델명과 증상만 입력해 주세요. 이름·연락처는 직접 회신을 선택한 경우에만 아래 접수 양식에 입력해 주세요.</p>
          <textarea id="assistant-question" value={question} disabled={locked} onChange={(event) => { setQuestion(event.target.value); setError(""); }} maxLength={500} rows={3} aria-describedby="assistant-question-help" placeholder={context ? "확인한 증상이나 정정할 모델명을 이어서 입력해 주세요." : "예) 선릉점 아이폰 15 프로 액정이 깨졌어요. 수리비와 재고가 궁금해요."} required />
          {error && <p role="alert" className={styles.deskError}>{error}</p>}
          <button className={styles.primary} disabled={locked} type="submit">안내 확인하기</button>
        </form>
        <div className={styles.nextActions}>
          {messages.length > 0 && !locked && <button className={styles.secondary} type="button" disabled={resolved} onClick={() => { setResolved(true); void trackAssistantEvent("assistant_resolved", { actor, branch }); }}>{resolved ? "도움이 되었다니 다행이에요" : "안내로 해결했어요"}</button>}
          <button className={styles.secondary} type="button" disabled={excluded || locked} onClick={() => startHandoff()}>추가 내용 문의하기</button>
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

      {handoff && <section hidden={resolved && !locked} ref={handoffRef} tabIndex={-1} className={styles.handoff} id="assistant-inquiry" aria-labelledby="assistant-inquiry-title" data-assistant-interaction>
        <h2 id="assistant-inquiry-title">지점에 추가 내용 문의</h2>
        <p className={styles.muted}>기종과 증상, 희망 지점을 확인해 주세요. 아래에서 동의한 뒤 접수를 마치면 담당자가 문의를 확인합니다.</p>
        {actor === "customer_ai" && <p className={styles.scope}>고객에게 회신 방법을 먼저 물어보세요. 대리 접수와 저장·업무 알림에 동의한 경우에만 제출하고, 직접 회신을 선택하면 연락처 제공도 확인해 주세요.</p>}
        {unreviewed && <p className={styles.deskError} role="alert">
          {question.trim() ? "아직 반영되지 않은 입력이 있어요. 위에서 ‘안내 확인하기’를 누르거나 입력을 지워 주세요." : "문의 전에 위에서 희망 지점을 선택해 주세요."}
        </p>}
        <fieldset className={styles.draftBoundary} disabled={unreviewed}>
        <AssistantFollowupChoice
          requestedReply={requestedReply}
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
