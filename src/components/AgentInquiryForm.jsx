"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { trackGoogleInquiryEvent, trackGoogleLead } from "@/components/GoogleAnalyticsTracker";
import { trackNaverLead } from "@/components/NaverConversionTracker";
import { createInquirySubmissionToken, submitOnlineInquiry } from "@/lib/inquiryClient";
import { normalizeReplyEmail, prepareInquiryReply, REPLY_EMAIL_MAX_LENGTH } from "@/lib/inquiryReply";
import { ASSISTANT_EMAIL } from "@/lib/assistantContact";
import { branchSeo, branchSlugs } from "@/lib/branchSeo";
import { STAFF_INQUIRY_QUESTION_MAX_LENGTH } from "@/lib/assistantChatHandoff";
import { ASSISTANT_MODEL_HINTS } from "@/lib/assistantRepairTraining";
import styles from "@/app/assistant/page.module.css";

const BRANCH_LABELS = { gangbyeon: "Gangbyeon", seolleung: "Seolleung", sindorim: "Sindorim" };
const FORM_LOCATION = "assistant_page";
const REPLY_METHODS = { email: "이메일", sms: "문자", call: "전화" };
const DEVICE_NAMES = {
  iPhone: "아이폰", iPad: "아이패드", MacBook: "맥북", iMac: "아이맥", "Apple Watch": "애플워치",
  Surface: "서피스", "Windows laptop": "윈도우 노트북", Tablet: "태블릿", Other: "기타",
};
const DIRECT_CONSENTS = {
  privacy_consent: false, telegram_consent: false, reply_to_confirmed: false, reply_phone_confirmed: false,
};
const FIELD_LABELS = {
  preferred_branch: "희망 지점", branch: "희망 지점", device: "기기 종류", model: "모델",
  symptom: "문의 내용", question: "문의 내용", actor: "문의 주체",
};

// Only guidance fields participate in the merge. Contacts stay in the selected
// form and an uncertain submission keeps its original payload and token.
export function useGuideDraftReview({ form, setForm, source, resetConsents, locked, actor }) {
  const [previous, setPrevious] = useState({ source, actor });
  const [conflicts, setConflicts] = useState([]);
  const changed = Object.keys(source).filter(key => previous.source[key] !== source[key]);
  if (!locked && (changed.length || previous.actor !== actor)) {
    const next = { ...form, ...resetConsents };
    const pending = new Set(conflicts);
    for (const key of changed) {
      if (form[key] === previous.source[key] || form[key] === source[key]) {
        next[key] = source[key];
        pending.delete(key);
      } else {
        pending.add(key);
      }
    }
    // A manually supplied model can still belong to the old device even
    // when neither turn contains an automatically recognized model.
    if (changed.includes("device") && next.model !== source.model) pending.add("model");
    // Adjust during render so a changed question cannot be sent using earlier consent.
    setPrevious({ source, actor });
    setForm(next);
    setConflicts([...pending]);
  }
  if (locked || !conflicts.length) return null;
  const choose = (apply) => {
    const edits = apply ? Object.fromEntries(conflicts.map(key => [key, source[key]])) : {};
    setForm(current => ({ ...current, ...edits, ...resetConsents }));
    setConflicts([]);
  };
  return <div className={styles.deskSource} lang="ko" role="alert">
    <strong>직접 수정한 항목과 새 상담 내용이 달라요.</strong>
    <p>아래는 새 상담에서 확인한 내용입니다. 접수 전에 어떤 내용을 사용할지 선택해 주세요.</p>
    {conflicts.map(key => {
      const value = key === "branch" ? branchSeo[source[key]]?.shortName
        : key === "actor" ? { self: "고객 직접", customer_ai: "고객 AI 비서" }[source[key]] : source[key];
      return <p key={key} style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>
        <strong>{FIELD_LABELS[key]}</strong> · {value || "미확인"}
      </p>;
    })}
    <div className={styles.nextActions}>
      <button type="button" className={styles.secondary} onClick={() => choose(true)}>새 상담 내용 반영</button>
      <button type="button" className={styles.secondary} onClick={() => choose(false)}>직접 수정한 내용 유지</button>
    </div>
  </div>;
}

export default function AgentInquiryForm({ initialBranch = "", initialSymptom = "", initialMemo = "", reference = null, idPrefix = "agent-inquiry", reviewDraft = false, isDraftCurrent = null, reviewLink = null, onReviewLinked = null,
  initialDevice = "", initialModel = "", guideActor, onSubmissionLockChange, active = true, requestedReply = null }) {
  const guided = guideActor !== undefined;
  const sequence = guided && active && Object.hasOwn(REPLY_METHODS, requestedReply?.channel) &&
    Number.isSafeInteger(requestedReply?.sequence) && requestedReply.sequence >= 0 ? requestedReply.sequence : -1;
  const [selection, setSelection] = useState({ sequence, active });
  const source = {
    device: initialDevice, model: initialModel, symptom: initialSymptom,
    preferred_branch: branchSlugs.includes(initialBranch) ? branchSeo[initialBranch].shortName : "",
  };
  const [form, setForm] = useState({
    ...source, ...DIRECT_CONSENTS, customer_name: "", phone: "",
    reply_channel: sequence >= 0 ? requestedReply.channel : "email", reply_to_email: "", website: "",
  });
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [retryPending, setRetryPending] = useState(false);
  const [linkStatus, setLinkStatus] = useState("idle");
  const [includeReference, setIncludeReference] = useState(Boolean(reference));
  const [heldReference, setHeldReference] = useState(null);
  const requestRef = useRef(null);
  const submittingRef = useRef(false);
  const startedRef = useRef(false);
  const viewedRef = useRef(false);
  const feedbackRef = useRef(null);
  const locked = loading || retryPending || feedback?.kind === "success";
  const review = useGuideDraftReview({
    form, setForm, source, resetConsents: DIRECT_CONSENTS, actor: guideActor,
    locked: !guided || locked,
  });
  // A CTA is an explicit one-time choice, not a controlled form value.
  // Reconcile it after the draft merge so simultaneous model edits survive.
  const newChoice = sequence > selection.sequence;
  if (guided && (newChoice || active !== selection.active)) {
    setSelection({ sequence: Math.max(sequence, selection.sequence), active });
    if (!locked) {
      setForm(current => ({
        ...current, ...DIRECT_CONSENTS,
        ...(newChoice ? { reply_channel: requestedReply.channel } : {}),
      }));
      setFeedback(null);
    }
  }

  useEffect(() => {
    if (viewedRef.current) return;
    const timer = window.setTimeout(() => {
      viewedRef.current = true;
      trackGoogleInquiryEvent("inquiry_form_view", { formLocation: FORM_LOCATION });
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const markStarted = () => {
    if (startedRef.current) return;
    startedRef.current = true;
    trackGoogleInquiryEvent("inquiry_form_start", { formLocation: FORM_LOCATION });
  };
  const change = (event) => {
    if (!active || locked || submittingRef.current) return;
    const { name, value, type, checked } = event.target;
    setForm((previous) => ({
      ...previous,
      ...(guided && type !== "checkbox" ? { privacy_consent: false, telegram_consent: false } : {}),
      ...(guided && name === "phone" ? { reply_phone_confirmed: false } : {}),
      [name]: type === "checkbox" ? checked : value,
      ...(name === "reply_to_email" ? { reply_to_confirmed: false } : {}),
      ...(name === "reply_channel" ? { reply_to_email: guided ? previous.reply_to_email : "", reply_to_confirmed: false, reply_phone_confirmed: false } : {}),
    }));
  };
  const showFeedback = (value) => {
    setFeedback(value);
    window.requestAnimationFrame(() => feedbackRef.current?.focus());
  };

  const tryLinkReview = async () => {
    const request = requestRef.current;
    if (!reviewDraft || !reviewLink || !request || !reviewLink.sessionId || !reviewLink.token || !reviewLink.replyId) return;
    setLinkStatus("linking");
    try {
      const response = await fetch("/api/assistant-chat/owner-review/link", {
        method: "POST", cache: "no-store", credentials: "same-origin", redirect: "error",
        referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${reviewLink.token}` },
        body: JSON.stringify({
          sessionId: reviewLink.sessionId, replyId: reviewLink.replyId,
          submissionToken: request.token,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw new Error("Review connection could not be confirmed.");
      setLinkStatus(result.botNotification === "sent" ? "linked_notified"
        : result.botNotification === "already_reserved" ? "linked"
        : "linked_unconfirmed");
      onReviewLinked?.();
    } catch {
      setLinkStatus("unconfirmed");
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!active || review || submittingRef.current || feedback?.kind === "success") return;
    if (isDraftCurrent && !isDraftCurrent()) {
      showFeedback({ kind: "error", message: "This chat has ended or expired. This draft cannot be submitted from this chat. An earlier submission may still have been received; check before submitting another inquiry." });
      return;
    }
    markStarted();
    if (!requestRef.current) {
      if (form.symptom.length > STAFF_INQUIRY_QUESTION_MAX_LENGTH) {
        showFeedback({ kind: "error", message: guided ? "문의 내용을 2,000자 이내로 줄여 주세요." : "The full draft is retained. Edit the summary to 2,000 characters or fewer before submitting; keep the questions that still need confirmation." });
        return;
      }
      const phoneReply = form.reply_channel === "sms" || form.reply_channel === "call";
      const reply = prepareInquiryReply({
        email: phoneReply ? "" : form.reply_to_email,
        confirmed: phoneReply ? false : form.reply_to_confirmed,
        required: !phoneReply,
      });
      if (reply.error || (phoneReply && !form.reply_phone_confirmed)) {
        showFeedback({ kind: "error", message: guided
          ? phoneReply ? "선택한 방법으로 연락받을 수 있는지 확인해 주세요." : "회신받을 이메일 주소와 수신 동의를 확인해 주세요."
          : phoneReply
          ? "Confirm that the customer authorized the selected phone call or SMS reply method at the entered number."
          : "Enter one valid reply email and confirm that you may receive replies there." });
        return;
      }
      if (!form.customer_name.trim() || !form.symptom.trim() || !/^[0-9+().\-\s]{7,30}$/.test(form.phone.trim())) {
        showFeedback({ kind: "error", message: guided ? "고객명, 연락처와 문의 내용을 확인해 주세요." : "Check the customer name, contact phone and repair question." });
        return;
      }
      if (!form.preferred_branch || !form.privacy_consent || !form.telegram_consent) {
        showFeedback({ kind: "error", message: guided ? "희망 지점과 필수 동의 항목을 확인해 주세요." : "Select a branch and confirm the required consents." });
        return;
      }
      // Retain exactly this payload and token for an uncertain-result retry.
      // A later edit must never be presented as the saved destination of an
      // earlier request that may already have reached the server.
      requestRef.current = {
        token: createInquirySubmissionToken(),
        uncertain: false,
        payload: {
          ...form, intake_source: "ai_desk", reply_to_email: reply.email,
          memo: initialMemo || "Submitted through AI Desk. Staff reply requested.",
          ...(includeReference && reference ? { reference: { kind: reference.kind, slug: reference.slug } } : {}),
        },
      };
      setHeldReference(reference ? { ...reference } : null);
    }
    const request = requestRef.current;
    submittingRef.current = true;
    onSubmissionLockChange?.(true);
    setLoading(true);
    setFeedback(null);
    try {
      const result = await submitOnlineInquiry(request.payload, request.token);
      if (result.inserted === true) {
        await Promise.allSettled([
          Promise.resolve().then(() => trackNaverLead()),
          Promise.resolve().then(() => trackGoogleLead({
            formLocation: FORM_LOCATION, preferredBranch: request.payload.preferred_branch,
          })),
        ]);
      }
      showFeedback({ kind: "success", email: request.payload.reply_to_email, phone: request.payload.phone,
        replyChannel: request.payload.reply_channel, telegramNotification: result.telegramNotification || "unconfirmed",
        telegramDestination: result.telegramDestination || "unconfirmed",
        branch: request.payload.preferred_branch });
      setRetryPending(false);
      if (reviewLink) void tryLinkReview();
    } catch (error) {
      // These responses are produced before storage. Other failures may have
      // an uncertain outcome, so retries keep the original request unchanged.
      const beforeStorage = [400, 403, 413, 415, 429, 503].includes(error?.status);
      // A rejected retry cannot settle an earlier uncertain attempt.
      const mayEdit = beforeStorage && !request.uncertain;
      if (mayEdit) {
        requestRef.current = null;
        onSubmissionLockChange?.(false);
      } else request.uncertain = true;
      setRetryPending(!mayEdit);
      showFeedback({
        kind: "error",
        message: guided
          ? !mayEdit ? "접수 여부를 확인하지 못했습니다. 중복 접수를 막기 위해 같은 내용으로만 다시 확인할 수 있습니다."
            : error?.code === "reference_unavailable" ? "참고 페이지를 확인할 수 없습니다. 참고 자료 포함을 해제하거나 잠시 후 다시 시도해 주세요."
            : error?.status === 429 ? "요청이 많습니다. 잠시 후 다시 시도해 주세요."
            : "접수되지 않았습니다. 입력 내용을 확인하거나 잠시 후 다시 시도해 주세요."
          : error?.code === "reference_unavailable" && mayEdit
          ? "The reference page could not be confirmed. You can uncheck Include reference and submit your questions, or try again later."
          : error?.status === 429
          ? "Too many requests. Please wait and try again."
          : mayEdit
            ? "The inquiry was not accepted. Check your details or try again later."
            : "Receipt could not be confirmed. Retry the same request below; your details are held unchanged to avoid duplicate inquiries.",
      });
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  if (feedback?.kind === "success") {
    if (guided) return <div ref={feedbackRef} tabIndex={-1} role="status" className={styles.deskReceipt} lang="ko" data-assistant-interaction>
      <span className={styles.deskStep}>{feedback.branch} · {REPLY_METHODS[feedback.replyChannel]} 회신 요청</span>
      <h3>수리 문의가 접수됐습니다.</h3>
      <p>회신받을 연락처</p>
      <strong className={styles.deskAddress}>{feedback.replyChannel === "email" ? feedback.email : feedback.phone}</strong>
      <p>{feedback.telegramNotification === "sent"
        ? "텔레그램에서 매장 알림 요청을 수락했습니다. 담당자의 열람 여부는 확인되지 않았습니다."
        : "문의는 저장됐지만 텔레그램 알림 전달은 확인되지 않았습니다. 담당자가 관리자 화면에서 확인할 수 있습니다."}</p>
      <p>담당자가 내용을 확인한 뒤 직접 회신하는 방식입니다. 자동 메일이나 문자를 보내거나 전화를 걸지 않습니다.</p>
      <p className={styles.small}>회신 시점, 수리비, 부품 재고와 방문 일정은 아직 확정되지 않았습니다.</p>
    </div>;
    return <div ref={feedbackRef} tabIndex={-1} role="status" className={styles.deskReceipt} lang="en" data-assistant-interaction>
      <span className={styles.deskStep}>RECEIPT CONFIRMED</span>
      <h3>Inquiry received.</h3>
      <p>Requested reply destination</p>
      <strong className={styles.deskAddress}>{feedback.replyChannel !== "email" ? feedback.phone : feedback.email}</strong>
      <p><strong>Preferred visit/intake branch:</strong> {feedback.branch}. This is a request, not a confirmed visit appointment.</p>
      <p>{feedback.replyChannel === "sms"
        ? "A staff SMS reply to the supplied phone number is requested. No SMS was sent automatically."
        : feedback.replyChannel === "call"
        ? "A staff phone call is requested at the supplied number. No automatic call has been made."
        : "The email address is recorded with your inquiry. Staff review is pending; no email has been sent by this form."}</p>
      <p>{feedback.telegramNotification === "sent"
        ? `Telegram accepted the shop alert request${feedback.telegramDestination === "ai_desk_owner_bot" ? " through the dedicated AI Desk owner bot" : ""}; this is not proof staff read it.`
        : "The inquiry was saved, but Telegram delivery was not confirmed. Staff can review it in the administrator inbox."}</p>
      {reviewLink && <div role="status">
        <p>{linkStatus === "linked_notified"
          ? "This inquiry is linked to the private chat. Telegram accepted the owner notice request, but delivery and customer reading are separate checks. Check here for staff answers."
          : linkStatus === "linked"
          ? "The staff review is linked to this private chat. A duplicate owner alert was prevented; check for an approved answer here."
          : linkStatus === "linked_unconfirmed"
          ? "The inquiry is linked to this private chat, but delivery to the dedicated owner bot is not confirmed. The shop can still see the review in its administrator page."
          : linkStatus === "linking" ? "Connecting this saved inquiry to the private chat…"
            : linkStatus === "unconfirmed" ? "The inquiry was saved, but the private chat reply link was not confirmed. Your inquiry has not been lost."
              : "The inquiry is saved. Private chat answer linkage is pending."}</p>
        {linkStatus === "unconfirmed" && <button className={styles.deskSubmit} type="button" onClick={() => void tryLinkReview()}>Retry linking to this chat</button>}
      </div>}
      <p className={styles.small}>A saved inquiry is not confirmation of Telegram delivery, staff review, an outgoing email, or a booking.</p>
    </div>;
  }

  const formId = idPrefix;
  const replyId = `${formId}-reply-email`;
  const displayedReference = loading || retryPending ? heldReference : reference;
  const symptomTooLong = form.symptom.length > STAFF_INQUIRY_QUESTION_MAX_LENGTH;
  const ko = (korean, english) => guided ? korean : english;
  return <form id={`${formId}-form`} name={formId} action="/assistant" method="post" lang={ko("ko", "en")} onSubmit={submit} onFocusCapture={markStarted} className={styles.deskForm} data-assistant-interaction>
    <noscript><p>Web submission requires JavaScript. Use the email address below if your assistant cannot submit forms.</p></noscript>
    {reviewDraft && <div className={styles.deskSource} role="status">
      <p className={styles.deskStep}>{loading ? "SUBMITTING" : retryPending ? "RECEIPT UNCONFIRMED" : "DRAFT · NOT SUBMITTED"}</p>
      <p className={styles.deskHelp}>{loading ? "Waiting for the intake receipt." : retryPending ? "The previous attempt may have been saved. Retry the unchanged request below to check its receipt." : "Review the copied question and AI reply, keeping confirmed information and questions that need the owner’s answer. Nothing is sent until you complete the contact details, consents and submission."}</p>
    </div>}
    {feedback?.kind === "error" && <div ref={feedbackRef} tabIndex={-1} role="alert" className={styles.deskError}>{feedback.message}</div>}
    {feedback?.kind === "notice" && <div ref={feedbackRef} tabIndex={-1} role="status" className={styles.deskHelp}>{feedback.message}</div>}
    {review}
    <fieldset disabled={loading || retryPending} className={styles.deskFields}>
      <legend className={styles.deskStep}>{ko("01 / 수리 문의", "01 / REPAIR CONTEXT")}</legend>
      {displayedReference && <div className={styles.deskSource}>
        <p className={styles.deskStep}>{ko("참고 페이지", "REFERENCE PAGE")}</p>
        <Link href={displayedReference.href} target="_blank" rel="noreferrer">{displayedReference.label} ↗</Link>
        <p className={styles.deskHelp}>{ko("현재 기기와 증상을 확인해 주세요. 수리 방법, 비용, 부품 재고는 참고 페이지와 다를 수 있습니다.", "Reference only. Describe the customer’s current device and symptoms below; this page does not confirm the same diagnosis, price or availability.")}</p>
        <label className={styles.deskCheckbox}>
          <input type="checkbox" name="include_reference" checked={includeReference} onChange={(event) => {
            setIncludeReference(event.target.checked);
            if (guided) setForm(current => ({ ...current, ...DIRECT_CONSENTS }));
          }} />
          <span>{ko("문의에 이 참고 자료를 포함합니다.", "Include this reference with the inquiry.")}</span>
        </label>
      </div>}
      <div className={styles.deskFieldGrid}>
        <label><span>{ko("희망 지점 ", "Preferred visit/intake branch ")}<span aria-hidden="true">*</span></span>
          <select name="preferred_branch" value={form.preferred_branch} onChange={change} required>
            <option value="">{ko("지점 선택", "Select a branch")}</option>
            {branchSlugs.map((slug) => <option key={slug} value={branchSeo[slug].shortName}>{ko(branchSeo[slug].shortName, BRANCH_LABELS[slug])}</option>)}
          </select>
        </label>
        <label>{ko("기기 종류", "Device")}
          <select name="device" value={form.device} onChange={change}>
            <option value="">{ko("확인한 경우 선택", "Select if known")}</option>
            {Object.entries(DEVICE_NAMES).map(([device, label]) => <option key={device} value={guided ? device : undefined}>{ko(label, device)}</option>)}
          </select>
        </label>
      </div>
      <p className={styles.deskHelp}>{guided ? "담당자가 확인할 지점을 선택해 주세요. 접수하면 해당 지점과 문의 내용이 업무 알림에 포함되며, 방문 예약은 별도로 확인해야 합니다." : <>{reviewDraft && branchSlugs.includes(initialBranch)
        ? "A branch was prefilled from the chat. Confirm it with the customer or select another branch before submission."
        : "Choose the branch the customer prefers for a visit or intake."} The choice will be shown in the staff&apos;s Telegram alert after a consented submission. This is not a booking.</>}</p>
      <label>{ko("정확한 모델명 또는 모델번호", "Model / model number")}
        <input name="model" value={form.model} onChange={change} placeholder={ko("확인하기 어려우면 미확인으로 입력", "Exact model / product code, or Unknown")} maxLength={100} autoComplete="off" aria-describedby={`${formId}-model-help`} />
      </label>
      <p id={`${formId}-model-help`} className={styles.deskHelp}>{guided ? <>
        {form.device === "Windows laptop" && !form.model.trim() ? "제조사와 전체 모델 코드를 확인해 주세요. LG 그램은 하이픈 뒤 코드까지 포함해 주세요. " : ""}
        확인한 정보만 적어 주세요. IMEI, 일련번호, 비밀번호는 입력하지 마세요.
      </> : <>{ASSISTANT_MODEL_HINTS[form.device] || ASSISTANT_MODEL_HINTS.default} Enter Unknown if you cannot check it; do not guess or provide IMEI, full serial numbers, passwords or unlock codes. A model name alone does not confirm compatible parts or repair acceptance.</>}</p>
      <label><span>{guided ? "증상과 담당자에게 확인할 질문" : reviewDraft ? "Review summary & questions" : "Symptoms & questions"} <span aria-hidden="true">*</span></span>
        <textarea name="symptom" value={form.symptom} onChange={change} maxLength={reviewDraft ? undefined : STAFF_INQUIRY_QUESTION_MAX_LENGTH} rows={reviewDraft ? 10 : 5} required aria-invalid={symptomTooLong} aria-describedby={`${formId}-summary-limit`} placeholder={ko("증상, 발생 시점과 예상 비용 등 확인할 내용을 적어 주세요.", "Describe the symptoms, when they started and any prior damage or repair. List what you need confirmed: repair options, estimated cost, parts or turnaround.")} />
      </label>
      <p id={`${formId}-summary-limit`} className={symptomTooLong ? styles.deskError : styles.deskHelp} role={symptomTooLong ? "alert" : undefined}>{form.symptom.length.toLocaleString("en-US")} / 2,000{ko("자", " characters.")}{symptomTooLong && guided ? " 문의 내용을 줄여 주세요." : symptomTooLong ? " The full draft is retained. Edit it to 2,000 characters or fewer before submitting; keep unresolved questions." : reviewDraft ? " Edit this draft before submitting. Later chat replies will not replace your edits." : ""}</p>
      <p className={styles.deskHelp}>{ko("비밀번호, 잠금번호, 결제 정보는 적지 마세요.", "Do not include passwords, unlock codes or payment details.")}</p>

      <div className={styles.deskFieldHeading}><span className={styles.deskStep}>{ko("02 / 회신받을 방법", "02 / REPLY DESTINATION")}</span></div>
      <label htmlFor={`${formId}-reply-channel`}>{ko("희망 회신 방법", "Preferred reply method")}</label>
      <select id={`${formId}-reply-channel`} name="reply_channel" value={form.reply_channel} onChange={change} required>
        <option value="email">{ko("이메일", "Email (manual staff reply)")}</option>
        <option value="sms">{ko("문자 (SMS)", "Text message / SMS (manual staff reply)")}</option>
        <option value="call">{ko("전화", "Phone call (manual staff reply)")}</option>
      </select>
      {form.reply_channel === "email" ? <>
        <label htmlFor={replyId}><span>{ko("회신받을 이메일 ", "Reply-to email ")}<span aria-hidden="true">*</span></span></label>
        <input id={replyId} name="reply_to_email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={form.reply_to_email} onChange={change} maxLength={REPLY_EMAIL_MAX_LENGTH} aria-describedby={`${formId}-reply-help`} placeholder="customer@example.com" required />
        <p id={`${formId}-reply-help`} className={styles.deskHelp}>{ko("고객 본인이나 고객이 회신 수신을 허락한 대리인의 주소를 입력해 주세요.", "Use the customer’s inbox or an authorized assistant’s inbox with permission to receive replies.")}</p>
        <label className={styles.deskCheckbox}>
          <input type="checkbox" name="reply_to_confirmed" checked={form.reply_to_confirmed} onChange={change} required />
          <span>{ko("이메일 주소를 확인했으며 이 주소로 답변을 받을 권한이 있습니다.", "I checked this address and am authorized to receive the inquiry reply there.")}</span>
        </label>
      </> : <label className={styles.deskCheckbox}>
        <input type="checkbox" name="reply_phone_confirmed" checked={form.reply_phone_confirmed} onChange={change} required />
        <span>{guided ? "고객이 아래 전화번호로 담당자의 " + REPLY_METHODS[form.reply_channel] + " 회신을 받는 데 동의했습니다." : <>The customer authorized a staff {form.reply_channel === "call" ? "phone call" : "SMS message"} to the contact number entered below. This website does not initiate calls or send texts automatically.</>}</span>
      </label>}
      <div className={styles.deskReplyRoute}>
        <div><span>{ko("회신받을 연락처", "REQUESTED REPLY TO")}</span><strong>{form.reply_channel !== "email" ? (form.phone || ko("아래에 전화번호 입력", "Enter a phone below")) : (normalizeReplyEmail(form.reply_to_email) || ko("위에 이메일 입력", "Enter a reply email above"))}</strong></div>
        <div><span>{ko("매장 이메일", "SHOP CONTACT")}</span><strong>{ASSISTANT_EMAIL}</strong></div>
        <p>{guided ? "담당자 " + REPLY_METHODS[form.reply_channel] + " 회신 요청 · 자동 발송 없음" : <>Staff review · Manual {form.reply_channel === "sms" ? "SMS" : form.reply_channel === "call" ? "phone call" : "email"} requested · No automatic message sent</>}</p>
      </div>

      <div className={styles.deskFieldHeading}><span className={styles.deskStep}>{ko("03 / 연락처와 필수 동의", "03 / CONTACT & CONSENT")}</span></div>
      {reviewDraft && <p className={styles.deskHelp}>
        Customer AI assistant: first explain the purpose of staff follow-up, the required name,
        phone, selected email or SMS reply method and Telegram work notification. Ask the customer or their verified
        representative for each explicit consent. Do not assume that an assistant has permission.
        If the question has been answered, simply thank the customer and close.
        If a business-specific detail is still unknown and consent is declined, do not submit
        the form. During verified shop business hours, with time before closing, invite the
        customer to check again in about ONE HOUR. Outside business hours, near closing,
        or when opening is uncertain, suggest the branch&apos;s posted business hours instead.
        Do not guarantee that an answer will be ready. Chat access lasts up to seven days
        while the token is retained; there is no automatic reminder.
      </p>}
      <div className={styles.deskFieldGrid}>
        <label><span>{ko("고객명 ", "Customer name ")}<span aria-hidden="true">*</span></span>
          <input name="customer_name" value={form.customer_name} onChange={change} autoComplete="name" maxLength={40} required />
        </label>
        <label><span>{ko("전화번호 ", "Contact phone ")}<span aria-hidden="true">*</span></span>
          <input name="phone" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={change} maxLength={30} required />
        </label>
      </div>
      <p className={styles.deskHelp}>{ko("직접 회신 신청에는 이름과 전화번호가 필요합니다. 전화번호 없이 문의하려면 ", "The web intake requires a name and phone for the selected follow-up method. For an email inquiry without a phone number, use ")}<a href="#email-inquiry">{ko("이메일 문의", "Email intake")}</a>{ko("를 이용해 주세요.", ".")}</p>
      <div className={styles.deskHoneypot} aria-hidden="true">
        <label>Website<input name="website" value={form.website} onChange={change} autoComplete="off" tabIndex={-1} /></label>
      </div>
      <label className={styles.deskCheckbox}>
        <input type="checkbox" name="privacy_consent" checked={form.privacy_consent} onChange={change} required />
        <span>{ko("", "I agree to the ")}<Link href="/privacy" target="_blank" rel="noreferrer">{ko("개인정보처리방침", "Privacy Policy (Korean)")}</Link>{ko("을 확인하고 개인정보 수집·이용에 동의합니다. 대리 문의 시 고객의 위임을 받았습니다.", ". An assistant must have the customer’s authorization to submit these details.")}</span>
      </label>
      <label className={styles.deskCheckbox}>
        <input type="checkbox" name="telegram_consent" checked={form.telegram_consent} onChange={change} required />
        <span>{ko("상담을 위해 고객명, 전화번호, 선택한 회신 방법" + (form.reply_channel === "email" ? "과 이메일" : "") + ", 문의 내용을 텔레그램 업무 알림으로 매장 담당자에게 전달하는 데 동의합니다. ", "I agree to sending the inquiry and reply email to the shop’s staff through Telegram work notifications for handling this inquiry. ")}<Link href="/privacy#telegram-transfer" target="_blank" rel="noreferrer">{ko("자세히 보기", "Details (Korean)")}</Link></span>
      </label>
    </fieldset>
    {reviewDraft && !loading && !retryPending && <button
      className={styles.deskSubmit} type="button"
      onClick={() => !requestRef.current && showFeedback({ kind: "notice",
        message: "No staff inquiry was submitted. If the question was answered, thank you for contacting us. If a detail still needs shop confirmation, ask again in about ONE HOUR during verified business hours, or during the selected branch's posted hours when closed, near closing or uncertain. This is not a guaranteed answer time. Your private session expires after seven days and may be lost when the tab closes. No automatic reminder will be sent." })}>
      Decline contact sharing · Continue without follow-up
    </button>}
    <button className={styles.deskSubmit} type="submit" disabled={!active || loading || symptomTooLong || Boolean(review)} aria-busy={loading}>{loading ? ko("접수 중…", "Submitting…") : retryPending ? ko("같은 문의로 접수 확인", "Retry submission") : ko("담당자에게 문의 접수", "Submit inquiry")}<span aria-hidden="true">↗</span></button>
    <p className={styles.deskHelp}>{ko("담당자가 확인 후 직접 회신합니다. 자동 발송은 없으며 접수만으로 수리비, 재고, 방문 일정이 확정되지 않습니다.", "Submission records the inquiry and selected reply method. The shop may manually reply by email, SMS or phone call; no automatic outgoing message, price, stock or booking is promised.")}</p>
  </form>;
}
