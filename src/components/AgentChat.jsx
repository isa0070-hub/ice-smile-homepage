"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { branchSlugs } from "@/lib/branchSeo";
import { isChatStaffDraftCurrent, prepareChatStaffDraft } from "@/lib/assistantChatHandoff";
import AgentInquiryForm from "./AgentInquiryForm";
import OwnerReviewReplies from "./OwnerReviewReplies";
import styles from "./AgentChat.module.css";

const STORAGE_KEY = "ismile_ai_desk_chat_v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN = /^[0-9a-f]{64}$/i;
const BRANCH_LABELS = { gangbyeon: "Gangbyeon", seolleung: "Seolleung", sindorim: "Sindorim" };
const DEFAULT_LIMITS = { maxMessageChars: 4000, maxTurns: 20 };
const LIVE_STATES = new Set(["queued", "processing"]);

function savedChat(value) {
  if (!value || value.version !== 1) return null;
  const session = value.session && UUID.test(value.session.id) && TOKEN.test(value.session.token)
    ? { id: value.session.id, token: value.session.token, expiresAt: value.session.expiresAt, status: "open", context: null }
    : null;
  const draft = typeof value.draft === "string" ? value.draft.slice(0, DEFAULT_LIMITS.maxMessageChars) : "";
  const pending = session && value.pending && UUID.test(value.pending.clientMessageId) && typeof value.pending.text === "string"
    && value.pending.text.length > 0 && value.pending.text.length <= DEFAULT_LIMITS.maxMessageChars
    ? { clientMessageId: value.pending.clientMessageId, text: value.pending.text, createdAt: value.pending.createdAt,
      phase: "uncertain", acknowledged: Boolean(value.pending.acknowledged), everUncertain: true,
      retryBlocked: Boolean(value.pending.retryBlocked) }
    : null;
  return { session, draft, pending, ending: Boolean(session && value.ending),
    ownerReviewLinked: Boolean(session && value.ownerReviewLinked === true) };
}

function messageMatches(message, pending) {
  return message.role === "user" && (message.id === pending.clientMessageId || message.clientMessageId === pending.clientMessageId);
}

function messageState(state) {
  return ({ queued: "Waiting for the assistant", processing: "Preparing a reply", failed: "A reply could not be completed" })[state] || "Sent";
}

function publicReference(value) {
  if (!value || !["repair_case", "repair_service"].includes(value.kind) || typeof value.slug !== "string") return null;
  const prefix = value.kind === "repair_case" ? "/repair-cases/" : "/repair-services/";
  return { ...value, href: prefix + encodeURIComponent(value.slug), label: typeof value.label === "string" ? value.label : "Repair reference" };
}

export default function AgentChat({ initialBranch = "", reference = null }) {
  const [session, setSession] = useState(null);
  const [sessionCheckedAt, setSessionCheckedAt] = useState(0);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(null);
  const [messages, setMessages] = useState([]);
  const [branch, setBranch] = useState(branchSlugs.includes(initialBranch) ? initialBranch : "");
  const [includeReference, setIncludeReference] = useState(true);
  const [consent, setConsent] = useState(false);
  const [connection, setConnection] = useState({ available: false, reason: "not_configured" });
  const [limits, setLimits] = useState(DEFAULT_LIMITS);
  const [retentionDays, setRetentionDays] = useState(7);
  const [initialized, setInitialized] = useState(false);
  const [checking, setChecking] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [storageOk, setStorageOk] = useState(true);
  const [notice, setNotice] = useState("");
  const [connectionIssue, setConnectionIssue] = useState("");
  const [copied, setCopied] = useState(false);
  const [staffDraft, setStaffDraft] = useState(null);
  const [ownerReviewLinked,setOwnerReviewLinked] = useState(false);
  const ownerReviewLinkedRef = useRef(false);
  const sessionRef = useRef(null);
  const messagesRef = useRef([]);
  const draftRef = useRef("");
  const pendingRef = useRef(null);
  const endingRef = useRef(false);
  const initializedRef = useRef(false);
  const mountedRef = useRef(false);
  const busyRef = useRef(false);
  const requestsRef = useRef(new Set());
  const readVersionRef = useRef(0);
  const historyRef = useRef(null);
  const textareaRef = useRef(null);
  const staffDraftRef = useRef(null);

  const persist = useCallback(() => {
    if (!initializedRef.current) return true;
    try {
      const active = sessionRef.current;
      if (!active && !draftRef.current && !pendingRef.current) window.sessionStorage.removeItem(STORAGE_KEY);
      else window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 1,
        session: active ? { id: active.id, token: active.token, expiresAt: active.expiresAt } : null,
        draft: draftRef.current, pending: pendingRef.current, ending: endingRef.current,
        ownerReviewLinked: Boolean(active && ownerReviewLinkedRef.current),
      }));
      setStorageOk(true);
      return true;
    } catch {
      setStorageOk(false);
      return false;
    }
  }, []);

  const updateSession = useCallback((value) => {
    const checkedAt = Date.now();
    const next = value?.status === "open" && Date.parse(value.expiresAt) <= checkedAt
      ? { ...value, status: "expired" } : value;
    if (sessionRef.current?.id && sessionRef.current.id !== next?.id) {
      ownerReviewLinkedRef.current = false;
      setOwnerReviewLinked(false);
    }
    sessionRef.current = next;
    setSession(next);
    setSessionCheckedAt(checkedAt);
    setStaffDraft((held) => isChatStaffDraftCurrent(held, next, checkedAt) ? held : null);
    persist();
  }, [persist]);
  const updateDraft = useCallback((value) => {
    draftRef.current = value;
    setDraft(value);
    persist();
  }, [persist]);
  const updatePending = useCallback((value) => {
    pendingRef.current = value;
    setPending(value);
    persist();
  }, [persist]);

  const request = useCallback(async (path, { method = "GET", body, auth, signal } = {}) => {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal?.aborted) controller.abort();
    signal?.addEventListener("abort", cancel, { once: true });
    requestsRef.current.add(controller);
    const timeout = window.setTimeout(cancel, 15000);
    try {
      const response = await fetch(path, {
        method, cache: "no-store", credentials: "same-origin", redirect: "error", referrerPolicy: "no-referrer",
        signal: controller.signal,
        headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}),
          ...(auth ? { Authorization: `Bearer ${auth.token}` } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.ok !== true) {
        const error = new Error("Chat request could not be completed");
        error.status = response.status;
        error.code = typeof data?.code === "string" ? data.code : "request_failed";
        throw error;
      }
      return data;
    } finally {
      window.clearTimeout(timeout);
      signal?.removeEventListener("abort", cancel);
      requestsRef.current.delete(controller);
    }
  }, []);

  const readStatus = useCallback(async () => {
    const data = await request("/api/assistant-chat/status");
    if (!mountedRef.current) return data;
    setConnection({ available: data.available === true, reason: data.reason || "backend_unavailable" });
    setLimits({
      maxMessageChars: Math.min(DEFAULT_LIMITS.maxMessageChars, Number(data.limits?.maxMessageChars) || DEFAULT_LIMITS.maxMessageChars),
      maxTurns: Math.min(DEFAULT_LIMITS.maxTurns, Number(data.limits?.maxTurns) || DEFAULT_LIMITS.maxTurns),
    });
    setRetentionDays(Number(data.retentionDays) || 7);
    return data;
  }, [request]);

  const readSession = useCallback(async (auth = sessionRef.current, signal) => {
    if (!auth) return null;
    const version = ++readVersionRef.current;
    const data = await request(`/api/assistant-chat/sessions/${auth.id}`, { auth, signal });
    if (!mountedRef.current || sessionRef.current?.id !== auth.id || version !== readVersionRef.current) return data;
    if (data.session?.id !== auth.id || !Array.isArray(data.messages)) throw new Error("Invalid chat response");
    const nextMessages = data.messages.filter((message) => message && ["user", "assistant"].includes(message.role)
      && typeof message.id === "string" && typeof message.content === "string");
    updateSession({ ...auth, ...data.session, token: auth.token });
    messagesRef.current = nextMessages;
    setMessages(nextMessages);
    setConnection({ available: data.available === true, reason: data.reason || (data.available ? "ready" : "worker_offline") });
    setConnectionIssue("");
    const held = pendingRef.current;
    if (held) {
      const recorded = nextMessages.find((message) => messageMatches(message, held));
      if (recorded && recorded.content !== held.text) {
        updatePending({ ...held, phase: "conflict" });
        setNotice("The saved question could not be matched. End this chat before sending another question.");
      } else if (recorded) {
        if (!endingRef.current) setNotice("");
        if (draftRef.current === held.text) updateDraft("");
        if (LIVE_STATES.has(recorded.state)) updatePending({ ...held, phase: recorded.state, acknowledged: true });
        else updatePending(null);
      }
    } else {
      const waiting = nextMessages.find((message) => message.role === "user" && LIVE_STATES.has(message.state));
      if (waiting) updatePending({ clientMessageId: waiting.clientMessageId || waiting.id, text: waiting.content,
        createdAt: waiting.createdAt, phase: waiting.state, acknowledged: true });
    }
    return data;
  }, [request, updateDraft, updatePending, updateSession]);

  const handleReadFailure = useCallback((error) => {
    if (!mountedRef.current) return;
    if ([401, 403, 404, 410].includes(error.status)) {
      const active = sessionRef.current;
      if (active) updateSession({ ...active, status: "unavailable" });
      setConnectionIssue("This saved chat is no longer accessible. You can clear its browser copy and start a new chat.");
    } else setConnectionIssue("The connection was interrupted. Your saved chat and any pending question are retained.");
  }, [updateSession]);

  useEffect(() => {
    mountedRef.current = true;
    const controllers = requestsRef.current;
    const timer = window.setTimeout(async () => {
      let saved = null;
      try {
        saved = savedChat(JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || "null"));
        window.sessionStorage.setItem(`${STORAGE_KEY}_check`, "1");
        window.sessionStorage.removeItem(`${STORAGE_KEY}_check`);
      } catch { setStorageOk(false); }
      initializedRef.current = true;
      if (saved) {
        sessionRef.current = saved.session;
        draftRef.current = saved.draft;
        pendingRef.current = saved.pending;
        endingRef.current = saved.ending;
        ownerReviewLinkedRef.current = saved.ownerReviewLinked;
        setOwnerReviewLinked(saved.ownerReviewLinked);
        setSession(saved.session);
        setSessionCheckedAt(Date.now());
        setDraft(saved.draft);
        setPending(saved.pending);
        setEnding(saved.ending);
        setConsent(Boolean(saved.session));
      }
      setInitialized(true);
      setChecking(true);
      setRestoring(Boolean(saved?.session));
      await Promise.allSettled([
        readStatus().catch(() => { if (mountedRef.current) setConnection({ available: false, reason: "backend_unavailable" }); }),
        saved?.session ? readSession(saved.session).catch(handleReadFailure) : Promise.resolve(),
      ]);
      if (mountedRef.current) { setChecking(false); setRestoring(false); }
    }, 0);
    return () => {
      mountedRef.current = false;
      window.clearTimeout(timer);
      controllers.forEach((controller) => controller.abort());
    };
  }, [handleReadFailure, readSession, readStatus]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!sessionRef.current && !busyRef.current) setBranch(branchSlugs.includes(initialBranch) ? initialBranch : "");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialBranch]);

  const pendingId = pending?.clientMessageId;
  const sessionId = session?.id;
  const sessionOpen = session?.status === "open";
  const sessionExpiresAt = session?.expiresAt;
  useEffect(() => {
    const expiresAt = Date.parse(sessionExpiresAt);
    if (!sessionId || !sessionOpen || !Number.isFinite(expiresAt)) return undefined;
    const timer = window.setTimeout(() => {
      const active = sessionRef.current;
      if (active?.id !== sessionId || active.status !== "open") return;
      // Invalidate in-flight reads before clearing the local staff draft. An
      // older response must not revive a private room after its expiry.
      readVersionRef.current += 1;
      updateSession({ ...active, status: "expired" });
      setConnectionIssue("This chat has expired. Its local staff inquiry draft has been cleared. An inquiry already submitted is a separate record.");
    }, Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [sessionId, sessionOpen, sessionExpiresAt, updateSession]);

  useEffect(() => {
    if (!initialized || restoring || !sessionId || !sessionOpen || !pendingId || ending) return undefined;
    let stopped = false;
    let timer;
    let controller;
    let failures = 0;
    let cycle = 0;
    const poll = async () => {
      if (stopped || document.hidden || !pendingRef.current) return;
      const currentCycle = ++cycle;
      controller = new AbortController();
      try { await readSession(sessionRef.current, controller.signal); failures = 0; }
      catch (error) {
        if (!stopped && !document.hidden && currentCycle === cycle) { failures += 1; handleReadFailure(error); }
      }
      if (!stopped && !document.hidden && currentCycle === cycle && pendingRef.current && sessionRef.current?.status === "open") {
        timer = window.setTimeout(poll, Math.min(30000, 2000 * 2 ** failures));
      }
    };
    const visibility = () => {
      window.clearTimeout(timer);
      if (document.hidden) { cycle += 1; controller?.abort(); }
      else { failures = 0; void poll(); }
    };
    timer = window.setTimeout(poll, 2000);
    document.addEventListener("visibilitychange", visibility);
    return () => { stopped = true; window.clearTimeout(timer); controller?.abort(); document.removeEventListener("visibilitychange", visibility); };
  }, [initialized, restoring, sessionId, sessionOpen, pendingId, ending, readSession, handleReadFailure]);

  useEffect(() => {
    const box = historyRef.current;
    if (box && (messages.length || pendingId)) box.scrollTop = box.scrollHeight;
  }, [messages.length, pendingId]);

  const checkConnection = async () => {
    if (busyRef.current || checking) return;
    setChecking(true);
    persist();
    try {
      await readStatus();
      if (sessionRef.current) await readSession();
      setConnectionIssue("");
    } catch (error) {
      if (sessionRef.current) handleReadFailure(error);
      else setConnection({ available: false, reason: "backend_unavailable" });
    } finally { if (mountedRef.current) setChecking(false); }
  };

  const postQuestion = async (auth, held) => {
    const previouslyUncertain = held.everUncertain || held.acknowledged || held.phase === "uncertain";
    updatePending({ ...held, phase: "sending" });
    try {
      const data = await request(`/api/assistant-chat/sessions/${auth.id}/messages`, {
        method: "POST", auth, body: { clientMessageId: held.clientMessageId, text: held.text },
      });
      if (!mountedRef.current || sessionRef.current?.id !== auth.id) return;
      if (data.messageId !== held.clientMessageId) throw new Error("Message acknowledgement could not be matched");
      if (pendingRef.current?.clientMessageId === held.clientMessageId) updatePending({ ...held, phase: data.state || "queued", acknowledged: true });
      if (draftRef.current === held.text) updateDraft("");
      setNotice("");
      await readSession(auth).catch(handleReadFailure);
    } catch (error) {
      if (!mountedRef.current || sessionRef.current?.id !== auth.id) return;
      if (!previouslyUncertain && (error.code === "worker_offline" || error.code === "not_configured")) {
        updateDraft(held.text);
        updatePending(null);
        setConnection({ available: false, reason: error.code });
        setNotice("Your question has not been sent. The draft is saved in this tab.");
      } else if (!previouslyUncertain && [400, 413, 422].includes(error.status)) {
        updateDraft(held.text);
        updatePending(null);
        setNotice("The question was not accepted. Check its length and try again.");
      } else {
        const retryBlocked = Boolean(held.retryBlocked || [400, 413, 422].includes(error.status));
        if (pendingRef.current?.clientMessageId === held.clientMessageId) updatePending({ ...held, phase: "uncertain", everUncertain: true, retryBlocked });
        if (error.code === "worker_offline" || error.code === "not_configured") setConnection({ available: false, reason: error.code });
        setNotice(retryBlocked ? "The retry was not accepted, but the first delivery is still unconfirmed. Check delivery or end this chat; the original question is retained."
          : error.status === 429 ? "Please wait before retrying. Your original question is retained."
            : "Delivery is not confirmed. Check and retry the same question; another question cannot be sent yet.");
        await readSession(auth).catch(handleReadFailure);
      }
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    const text = draftRef.current.replace(/\r\n?/g, "\n").trim();
    if (busyRef.current || pendingRef.current || endingRef.current || !connection.available || !storageOk || !initialized || restoring) return;
    if (!text || text.length > limits.maxMessageChars || (!sessionRef.current && !consent)) return;
    if (messages.filter((message) => message.role === "user").length >= limits.maxTurns) return;
    if (sessionRef.current && sessionRef.current.status !== "open") return;
    busyRef.current = true;
    setBusy(true);
    setNotice("");
    try {
      if (!window.crypto?.randomUUID) throw new Error("Secure session support is unavailable");
      let auth = sessionRef.current;
      if (!auth) {
        const selectedReference = includeReference ? publicReference(reference) : null;
        // Session creation contains no question. A lost acknowledgement cannot
        // leave a customer's question in a session whose token was never received.
        const data = await request("/api/assistant-chat/sessions", { method: "POST", body: {
          ...(branch ? { branch } : {}), privacyConsent: true,
          ...(selectedReference ? { reference: { kind: selectedReference.kind, slug: selectedReference.slug } } : {}),
        } });
        if (!mountedRef.current) return;
        if (!UUID.test(data.session?.id) || !TOKEN.test(data.token)) throw new Error("Invalid chat session");
        auth = { ...data.session, token: data.token, context: data.session.context || { branch, reference: selectedReference } };
        updateSession(auth);
      }
      if (!persist()) { setNotice("This browser cannot save the chat safely. No question has been sent. Copy your draft before leaving."); return; }
      const held = { clientMessageId: window.crypto.randomUUID(), text, createdAt: new Date().toISOString(), phase: "sending", acknowledged: false, everUncertain: false };
      updateDraft(text);
      updatePending(held);
      if (!persist()) { setNotice("This browser cannot retain the pending question. Copy your draft before leaving."); return; }
      await postQuestion(auth, held);
    } catch {
      if (mountedRef.current) setNotice("The chat could not be started. Your question has not been sent. Keep the draft and try again.");
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const retryQuestion = async () => {
    const held = pendingRef.current;
    const auth = sessionRef.current;
    if (busyRef.current || !held || !auth || endingRef.current || held.phase === "conflict") return;
    busyRef.current = true;
    setBusy(true);
    setNotice("");
    try {
      // Reconcile before every retry; never generate a new identifier or use an
      // edited draft for a request whose outcome may already be committed.
      const data = await readSession(auth);
      if (!mountedRef.current) return;
      if (data.messages?.some((message) => messageMatches(message, held))) return;
      if (data.session.status !== "open") return;
      if (held.retryBlocked) {
        setNotice("Delivery is still unconfirmed. The original question is retained. Check again later or end this chat before starting another.");
        return;
      }
      if (data.messages.some((message) => message.role === "user" && LIVE_STATES.has(message.state))) {
        setNotice("Another question in this chat is still awaiting a reply. Your original question is retained.");
        return;
      }
      if (!data.available) { setNotice("The assistant is unavailable. Your original question is retained for a later retry."); return; }
      if (data.messages.filter((message) => message.role === "user").length >= limits.maxTurns) {
        setNotice("This chat has reached its question limit. Copy the remaining question before ending the chat.");
        return;
      }
      if (persist()) await postQuestion(auth, held);
    } catch (error) { handleReadFailure(error); }
    finally { busyRef.current = false; if (mountedRef.current) setBusy(false); }
  };

  const clearLocal = () => {
    readVersionRef.current += 1;
    sessionRef.current = null;
    messagesRef.current = [];
    pendingRef.current = null;
    draftRef.current = "";
    endingRef.current = false;
    ownerReviewLinkedRef.current = false;
    setSession(null); setPending(null); setDraft(""); setMessages([]); setEnding(false);
    setStaffDraft(null);
    setOwnerReviewLinked(false);
    setConfirmEnd(false); setConsent(false); setNotice(""); setConnectionIssue(""); setCopied(false);
    persist();
    textareaRef.current?.focus();
  };

  const endChat = async () => {
    if (busyRef.current) return;
    const auth = sessionRef.current;
    if (!auth || auth.status === "closed" || auth.status === "expired" || auth.status === "unavailable") { clearLocal(); return; }
    busyRef.current = true;
    endingRef.current = true;
    setBusy(true); setEnding(true); setConfirmEnd(false); setNotice("");
    persist();
    try {
      const data = await request(`/api/assistant-chat/sessions/${auth.id}/close`, { method: "POST", auth });
      if (!mountedRef.current) return;
      if (data.session?.id !== auth.id || data.session?.status !== "closed") throw new Error("Close was not confirmed");
      clearLocal();
      setNotice("The chat is closed and its browser copy has been cleared.");
    } catch {
      if (mountedRef.current) setNotice("Closing is not confirmed. The saved chat is retained in this tab. Retry closing before starting another chat.");
    } finally { busyRef.current = false; if (mountedRef.current) setBusy(false); }
  };

  const copyTranscript = async () => {
    const lines = messages.map((message) => `${message.role === "user" ? "You" : "AI Desk"}: ${message.content}`);
    if (pending && !messages.some((message) => messageMatches(message, pending))) lines.push(`You (delivery not confirmed): ${pending.text}`);
    try { await navigator.clipboard.writeText(lines.join("\n\n")); setCopied(true); }
    catch { setNotice("Copy was unavailable. Select the conversation text to copy it manually."); }
  };

  const prepareStaffInquiry = () => {
    if (busyRef.current || endingRef.current || restoring || checking) return;
    if (!isChatStaffDraftCurrent(staffDraft, sessionRef.current, Date.now())) {
      const next = prepareChatStaffDraft({
        session: sessionRef.current, messages: messagesRef.current,
        pending: Boolean(pendingRef.current), ending: endingRef.current, now: Date.now(),
      });
      if (!next) return;
      setStaffDraft(next);
    }
    window.requestAnimationFrame(() => {
      staffDraftRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      staffDraftRef.current?.focus({ preventScroll: true });
    });
  };

  const activeReference = publicReference(session ? session.context?.reference : reference);
  const activeBranch = session ? session.context?.branch || "" : branch;
  const turns = messages.filter((message) => message.role === "user").length;
  const closed = Boolean(session && session.status !== "open");
  const uncertain = pending && ["uncertain", "sending"].includes(pending.phase) && !pending.acknowledged;
  const showStaffDraft = isChatStaffDraftCurrent(staffDraft, session, sessionCheckedAt);
  const canPrepareStaffInquiry = Boolean(prepareChatStaffDraft({ session, messages, pending: Boolean(pending), ending, now: sessionCheckedAt }));
  const canSend = initialized && !restoring && connection.available && storageOk && !busy && !pending && !ending && !closed
    && Boolean(draft.trim()) && draft.trim().length <= limits.maxMessageChars && turns < limits.maxTurns && (session || consent);
  const statusTitle = checking ? "Checking chat availability…" : connection.available ? "Chat is available"
    : connection.reason === "not_configured" ? "Chat is not connected yet"
      : connection.reason === "worker_offline" ? "The assistant is temporarily offline" : "Chat connection could not be confirmed";

  return <div className={styles.chat} data-assistant-interaction>
    <div className={`${styles.availability} ${connection.available ? styles.online : ""}`} role="status" aria-live="polite">
      <div><strong><span className={styles.statusDot} aria-hidden="true" />{statusTitle}</strong>
        <p>{connection.available ? "Ask a repair question and receive the reply here. No name, phone or email is needed to begin."
          : session ? "Your chat is retained. Pending questions stay in the conversation; new questions are paused."
            : "You can prepare a draft below. Sending is disabled until the service is connected."}</p></div>
      <button type="button" className={styles.textButton} onClick={checkConnection} disabled={!initialized || checking || busy}>{checking ? "Checking…" : "Check connection"}</button>
    </div>
    <noscript><p className={styles.notice}>Live chat needs JavaScript. The public repair reference and email intake remain available below.</p></noscript>
    {!storageOk && <p className={styles.notice} role="alert">Tab storage is unavailable. Sending is paused so the chat can be recovered safely. Copy your draft before leaving.</p>}
    {restoring && <p className={styles.small} role="status">Restoring this tab’s saved conversation…</p>}
    <div className={styles.context}>
      <label htmlFor="agent-chat-branch">Preferred visit/intake branch <span>(optional)</span></label>
      <select id="agent-chat-branch" value={activeBranch} onChange={(event) => setBranch(event.target.value)} disabled={Boolean(session) || busy || restoring}>
        <option value="">Not selected</option>
        {branchSlugs.map((slug) => <option key={slug} value={slug}>{BRANCH_LABELS[slug]}</option>)}
      </select>
      {session && <p className={styles.small}>This chat keeps its original branch and reference. You can confirm or change the preferred branch in the separate staff inquiry form; it is not a visit booking.</p>}
      {!session && <p className={styles.small}>If the customer has a preferred branch, select it here; otherwise leave it unselected until the separate staff inquiry form. No booking is made.</p>}
    </div>
    {activeReference && <div className={styles.reference}>
      <span className={styles.eyebrow}>REPAIR REFERENCE</span>
      <a href={activeReference.href} target="_blank" rel="noreferrer">{activeReference.label} ↗</a>
      <p>Reference only. Describe the customer’s actual device and symptoms; this page does not establish the same diagnosis or price.</p>
      {!session && <label className={styles.checkbox}><input type="checkbox" checked={includeReference} disabled={busy} onChange={(event) => setIncludeReference(event.target.checked)} /><span>Include this reference in the chat.</span></label>}
    </div>}
    <div className={styles.conversationBar}>
      <span className={styles.eyebrow}>CONVERSATION</span>
      {(messages.length > 0 || pending) && <button type="button" className={styles.textButton} onClick={copyTranscript}>{copied ? "Copied" : "Copy transcript"}</button>}
    </div>
    <div ref={historyRef} className={styles.history} role="log" aria-label="Repair conversation" aria-live="polite" aria-relevant="additions text" tabIndex={0}>
      {messages.length === 0 && !pending && <div className={styles.empty}><strong>Start with the repair question.</strong><p>Include the model if known, the symptoms and what you need confirmed. You can write in English or Korean.</p></div>}
      {messages.map((message) => <article className={`${styles.message} ${message.role === "user" ? styles.userMessage : styles.assistantMessage}`} key={message.id}>
        <p className={styles.messageLabel}>{message.role === "user" ? "You" : "AI Desk"}</p>
        <p className={styles.messageContent}>{message.content}</p>
        {message.role === "user" && <p className={styles.messageStatus}>{messageState(message.state)}</p>}
      </article>)}
      {pending && !messages.some((message) => messageMatches(message, pending)) && <article className={`${styles.message} ${styles.userMessage}`}>
        <p className={styles.messageLabel}>You</p><p className={styles.messageContent}>{pending.text}</p>
        <p className={styles.messageStatus}>{pending.phase === "sending" && busy ? "Sending…" : pending.acknowledged ? messageState(pending.phase) : "Delivery not confirmed"}</p>
      </article>}
    </div>
    {connectionIssue && <p className={styles.notice} role="status">{connectionIssue}</p>}
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    {pending && !closed && !ending && <div className={styles.pending} role="status">
      <p>{uncertain ? "The original question is held until delivery is checked." : "One question at a time. You can continue after this reply is completed."}</p>
      {uncertain && <button type="button" className={styles.secondary} onClick={retryQuestion} disabled={busy || restoring}>{busy ? "Checking…" : pending.retryBlocked ? "Check delivery" : "Check and retry question"}</button>}
    </div>}
    {closed && <p className={styles.notice}>This chat is closed, expired or no longer accessible. Clear its browser copy to start another conversation.</p>}
    {turns >= limits.maxTurns && !pending && <p className={styles.notice}>This chat has reached its {limits.maxTurns}-question limit. Copy the conversation before ending it.</p>}
    {(showStaffDraft || canPrepareStaffInquiry) && <div className={styles.staffAction}>
      <div><strong>Need the owner to confirm something?</strong><p>Prepare a separate inquiry with the question and latest completed reply. Contact details are entered only in that form.</p></div>
      <button type="button" className={styles.secondary} onClick={prepareStaffInquiry} disabled={busy || restoring || checking || ending}>{showStaffDraft ? "View staff inquiry" : "Prepare staff inquiry"}</button>
    </div>}
    <form onSubmit={submit} action="/assistant" method="post" className={styles.composer}>
      <label htmlFor="agent-chat-message">Your question</label>
      <textarea ref={textareaRef} id="agent-chat-message" name="message" value={draft}
        onChange={(event) => { updateDraft(event.target.value); setCopied(false); }} rows={4} maxLength={limits.maxMessageChars}
        readOnly={!initialized || busy || Boolean(pending) || ending || closed} aria-describedby="agent-chat-message-help agent-chat-privacy"
        placeholder="Device model, symptoms and what you need to know…" />
      <div className={styles.composerMeta}><p id="agent-chat-message-help">Text only. Do not include passwords, unlock codes or payment details.</p><span>{draft.length.toLocaleString("en-US")} / {limits.maxMessageChars.toLocaleString("en-US")}</span></div>
      {!session && <label className={styles.checkbox}>
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={busy} required />
        <span>I am authorized to share this question for the customer. I agree to sending messages to the shop’s connected AI service, storing them to continue this consultation, and sending only broad, non-contact operational outcome labels to the shop’s dedicated owner Telegram bot after each AI reply. If supplied, a non-unique public marketing model family and generation can also be included, but never a serial number or MTM. When a business fact remains unknown, these labels may be formatted as a category-only question to the shop owner, who may store an internal answer. This does not automatically contact or reply to the customer. No names, contact details or raw chat text are included. Session access expires after {retentionDays} days. <a href="/privacy#assistant-chat" target="_blank" rel="noreferrer">Privacy policy</a></span>
      </label>}
      <div className={styles.composerActions}><button className={styles.send} type="submit" disabled={!canSend} aria-busy={busy}>{busy && !ending ? "Sending…" : "Send question"}<span aria-hidden="true">↗</span></button>
        {session ? <button type="button" className={styles.textButton} onClick={() => ending || closed ? void endChat() : setConfirmEnd(true)} disabled={busy}>{ending ? "Retry closing chat" : closed ? "Clear and start again" : "End and clear chat"}</button>
          : draft && <button type="button" className={styles.textButton} onClick={clearLocal} disabled={busy}>Clear draft</button>}</div>
    </form>
    {confirmEnd && <div className={styles.endConfirmation} role="group" aria-label="End this chat">
      <p>End this chat and remove its browser copy and local staff inquiry draft? Copy any information you want to keep first. This ends the conversation; it does not promise immediate deletion from server storage or delete an inquiry already submitted.</p>
      <div><button type="button" className={styles.secondary} onClick={endChat} disabled={busy}>End and clear</button><button type="button" className={styles.textButton} onClick={() => setConfirmEnd(false)}>Keep chat</button></div>
    </div>}
    {showStaffDraft && <section ref={staffDraftRef} tabIndex={-1} className={styles.staffDraft} aria-labelledby="chat-staff-inquiry-title">
      <p className={styles.eyebrow}>OWNER REVIEW</p>
      <h3 id="chat-staff-inquiry-title">Staff inquiry</h3>
      <p className={styles.small}>Review the copied text below and add the questions that remain unanswered. This local form is cleared when this chat ends or expires. An inquiry already submitted is kept separately.</p>
      <AgentInquiryForm
        key={staffDraft.sourceSessionId}
        idPrefix="agent-chat-staff-inquiry"
        initialBranch={staffDraft.branch}
        initialSymptom={staffDraft.symptom}
        initialMemo="Chat follow-up draft. Email reply requested."
        reference={staffDraft.reference}
        reviewDraft
        reviewLink={session ? { sessionId: session.id, token: session.token, replyId: staffDraft.sourceReplyId } : null}
        onReviewLinked={() => {
          ownerReviewLinkedRef.current = true;
          setOwnerReviewLinked(true);
          persist();
        }}
        isDraftCurrent={() => isChatStaffDraftCurrent(staffDraft, sessionRef.current, Date.now()) && !endingRef.current}
      />
    </section>}
    <OwnerReviewReplies key={session?.id || "no-room"} session={session} linked={ownerReviewLinked}/>
    <p id="agent-chat-privacy" className={styles.privacy}>Session access expires after {retentionDays} days. Messages are stored to continue this consultation. This tab saves your draft, pending question and the information needed to reopen the chat after a refresh; closing the tab may remove access. Prices, parts and repair schedules require confirmation.</p>
  </div>;
}
