"use client";

import { useEffect, useRef, useState } from "react";
import { isAsyncTicketId, isAsyncToken } from "@/lib/assistantAsyncProtocol";
import { REPLY_AVERAGE, RECHECK_HELP } from "@/lib/assistantRecheckTiming";
import styles from "@/app/assistant/page.module.css";

const KEY = "ismile_ai_desk_model_free_followup";
const empty = { id: "", token: "" };
const unavailable = "문의번호와 조회키가 일치하지 않거나 조회 기간이 끝났습니다. 접수 시 보관하신 두 값을 다시 확인해 주세요.";
const expired = "접수 후 7일이 지나 조회 기간이 끝났습니다.";
const failed = "지금은 답변을 조회할 수 없습니다. 새로 접수하지 마시고 잠시 후 같은 문의번호와 조회키로 다시 확인해 주세요.";

function expiry(value) {
  return typeof value === "string" ? Date.parse(value) : NaN;
}

function validTicket(ticket, id) {
  return isAsyncTicketId(ticket?.id) && ticket.id.toLowerCase() === id &&
    typeof ticket.question === "string" && ticket.question.trim().length > 0 &&
    Number.isFinite(expiry(ticket.expiresAt)) &&
    (ticket.status === "pending" ||
      (ticket.status === "answered" && typeof ticket.answer === "string" && ticket.answer.trim().length > 0));
}

export default function AssistantRecheckLookup() {
  const [credentials, setCredentials] = useState(empty);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef(null);

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => {
      setResult(null);
      setCredentials(empty);
      setError(expired);
    }, Math.max(0, expiry(result.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [result]);

  function resetLookup() {
    active.current?.abort();
    active.current = null;
    setBusy(false);
    setResult(null);
    setError("");
  }

  function edit(field, value) {
    resetLookup();
    setCredentials(previous => ({ ...previous, [field]: value }));
  }

  // Reading a previously saved key and using it are two separate user actions.
  function restore() {
    resetLookup();
    setCredentials(empty);
    let timedOut = false;
    for (const storage of ["sessionStorage", "localStorage"]) {
      try {
        const saved = JSON.parse(window[storage].getItem(KEY) || "null");
        if (!isAsyncTicketId(saved?.id) || !isAsyncToken(saved.token)) continue;
        const until = expiry(saved.expiresAt);
        if (!Number.isFinite(until)) continue;
        if (until <= Date.now()) {
          timedOut = true;
          continue;
        }
        setCredentials({ id: saved.id, token: saved.token });
        return;
      } catch {
        // Storage may be unavailable, or one saved record may be malformed.
      }
    }
    setError(timedOut ? expired : "이 브라우저에서 유효한 문의를 찾지 못했습니다. 따로 보관하신 문의번호와 비공개 조회키를 입력해 주세요.");
  }

  async function load(event) {
    event.preventDefault();
    if (active.current) return;
    resetLookup();
    const id = credentials.id.trim().toLowerCase();
    const token = credentials.token.trim();
    if (!isAsyncTicketId(id) || !isAsyncToken(token)) {
      setError("접수 시 받은 문의번호와 64자리 비공개 조회키를 빠짐없이 입력해 주세요.");
      return;
    }

    const request = new AbortController();
    active.current = request;
    setBusy(true);
    const timer = setTimeout(() => request.abort(), 15000);
    try {
      const response = await fetch("/api/assistant-followups/" + id, {
        method: "GET", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
        credentials: "omit", signal: request.signal, headers: { Authorization: "Bearer " + token },
      });
      const data = response.ok ? await response.json() : null;
      if (active.current !== request) return;
      if (response.status === 404) setError(unavailable);
      else if (!response.ok || data?.ok !== true || !validTicket(data.ticket, id)) setError(failed);
      else if (expiry(data.ticket.expiresAt) <= Date.now()) setError(expired);
      else setResult(data.ticket);
    } catch {
      if (active.current === request) setError(failed);
    } finally {
      clearTimeout(timer);
      if (active.current === request) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  return <section className={styles.staffFallback} id="website-recheck">
    <h2>🔎 고객 AI 비공개 문의 답변 조회</h2>
    <p>홈페이지에서 답변을 확인하기로 하셨다면 고객님이나 고객님이 허락한 AI 비서가 이곳에서 직접 조회해 주세요. 답변이 등록돼도 별도 연락이나 자동 알림은 발송되지 않습니다.</p>
    {!result && <p>{REPLY_AVERAGE} {RECHECK_HELP}</p>}
    <form className={styles.deskForm} onSubmit={load}>
      <label>문의번호<input autoComplete="off" spellCheck={false} value={credentials.id}
        onChange={e => edit("id", e.target.value)} placeholder="문의번호(UUID)" /></label>
      <label>비공개 조회키<input type={credentials.token ? "password" : undefined} autoComplete="off" spellCheck={false}
        value={credentials.token} onChange={e => edit("token", e.target.value)} placeholder="비공개 64자리 키" /></label>
      <button type="button" className={styles.secondary} onClick={restore}>이 기기에 보관된 문의 불러오기</button>
      <button type="submit" className={styles.deskSubmit} disabled={busy}>{busy ? "조회 중…" : "담당자 답변 확인"}</button>
    </form>
    {result && <div className={styles.deskReceipt} role="status" style={{ overflowWrap: "anywhere" }}>
      <h3>{result.status === "answered" ? "✅ 담당자 확인 답변" : "⌛ 담당자 답변 대기 중"}</h3>
      <p><strong>접수한 질문</strong><br />{result.question}</p>
      {result.status === "answered"
        ? <p style={{ whiteSpace: "pre-wrap" }}><strong>담당자 답변</strong><br />{result.answer}</p>
        : <>
          {result.notification === "sent" && <p>매장 텔레그램으로 접수 알림을 보냈습니다. 담당자가 읽었는지는 확인할 수 없습니다.</p>}
          <p><strong>{result.recheckAdvice || RECHECK_HELP}</strong></p>
          <p>{REPLY_AVERAGE} 다시 접수하실 필요 없이 같은 문의번호와 조회키를 사용하시면 됩니다.</p>
        </>}
      <p>조회 만료 시각은 한국 시간으로 {new Date(result.expiresAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}입니다.</p>
    </div>}
    {error && <p role="alert" className={styles.deskError}>{error}</p>}
    <p className={styles.deskHelp}>접수 후 7일 동안 조회할 수 있습니다. 문의번호와 조회키는 본인 또는 허락한 AI 비서만 보관해 주세요. 조회키를 주소창이나 검색창에 붙여 넣거나 다른 사람에게 공유하지 마세요.</p>
  </section>;
}
