"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { adminFetch } from "@/lib/adminClient";
import styles from "./page.module.css";

const BRANCH_NAMES = {
  gangbyeon: "강변점",
  seolleung: "선릉점",
  sindorim: "신도림점",
};
const QUESTION_STATES = {
  queued: { label: "답변 대기", tone: "pending" },
  processing: { label: "답변 작성 중", tone: "pending" },
  completed: { label: "답변 저장됨", tone: "answered" },
  failed: { label: "응답 실패", tone: "failed" },
};
const DATE_FORMAT = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul",
});
const DAY_FORMAT = new Intl.DateTimeFormat("ko-KR", {
  month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Seoul",
});
const NUMBER_FORMAT = new Intl.NumberFormat("ko-KR");

function formatDate(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? DATE_FORMAT.format(date) : "확인되지 않음";
}

function formatDay(value) {
  const date = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00+09:00`)
    : null;
  return date && !Number.isNaN(date.getTime()) ? DAY_FORMAT.format(date) : "날짜 미확인";
}

function formatCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? NUMBER_FORMAT.format(value) : "—";
}

function branchName(context) {
  return BRANCH_NAMES[context?.branch] || "지점 미선택";
}

function isExpired(session, now = Date.now()) {
  const expires = Date.parse(session?.expiresAt);
  return !Number.isFinite(expires) || expires <= now;
}

function questionState(value) {
  return QUESTION_STATES[value] || { label: "상태 미확인", tone: "neutral" };
}

function StateBadge({ state }) {
  const presentation = questionState(state);
  return <span className={`${styles.badge} ${styles[presentation.tone]}`}>{presentation.label}</span>;
}

function MetricCard({ label, value, description }) {
  return (
    <article className={styles.metricCard}>
      <h2>{label}</h2>
      <p className={styles.metricValue}>{formatCount(value?.conversations)}<span>건</span></p>
      <p className={styles.metricBreakdown}>
        질문 <strong>{formatCount(value?.questions)}</strong>개
        <span aria-hidden="true"> · </span>
        AI 답변 <strong>{formatCount(value?.replies)}</strong>개
      </p>
      <p className={styles.caption}>{description}</p>
    </article>
  );
}

export default function AssistantChatAdminPage() {
  const [query, setQuery] = useState({ offset: 0, revision: 0 });
  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState("");
  const [selection, setSelection] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const detailHeading = useRef(null);
  const listHeading = useRef(null);
  const overviewGeneration = useRef(0);
  const detailGeneration = useRef(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const generation = overviewGeneration.current;
    const isCurrent = () => active && !controller.signal.aborted && overviewGeneration.current === generation;

    adminFetch(`/api/admin/assistant-chat?offset=${query.offset}`, { signal: controller.signal })
      .then((result) => {
        if (!isCurrent()) return;
        setOverview({ ...result, sessions: result.sessions.filter((session) => !isExpired(session)) });
        setOverviewError("");
      })
      .catch((error) => {
        if (!isCurrent()) return;
        setOverview(null);
        setOverviewError(error?.message || "AI 상담 내역을 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.");
      })
      .finally(() => {
        if (isCurrent()) setOverviewLoading(false);
      });

    return () => { active = false; controller.abort(); };
  }, [query]);

  useEffect(() => {
    if (!selection) return;
    let active = true;
    const controller = new AbortController();
    const generation = detailGeneration.current;
    const isCurrent = () => active && !controller.signal.aborted && detailGeneration.current === generation;

    adminFetch(`/api/admin/assistant-chat/${encodeURIComponent(selection.id)}`, { signal: controller.signal })
      .then((result) => {
        if (!isCurrent()) return;
        if (result.session?.id !== selection.id || isExpired(result.session)) {
          throw new Error("이 상담은 보관 기간이 만료되어 내용을 조회할 수 없습니다.");
        }
        setDetail(result);
        setDetailError("");
      })
      .catch((error) => {
        if (!isCurrent()) return;
        setDetail(null);
        setDetailError(error?.message || "대화 내용을 불러오지 못했습니다. 다시 조회해 주세요.");
      })
      .finally(() => {
        if (isCurrent()) setDetailLoading(false);
      });

    return () => { active = false; controller.abort(); };
  }, [selection]);

  // Expiry redacts already-loaded text as well as preventing new reads. This is
  // a local display timer, not background API polling or a model request.
  useEffect(() => {
    const sessions = [...(overview?.sessions || []), ...(detail?.session ? [detail.session] : [])];
    if (!sessions.length) return;
    const expirations = sessions.map((session) => Date.parse(session.expiresAt)).filter(Number.isFinite);
    if (!expirations.length) return;
    const generation = detailGeneration.current;

    const discardExpired = () => {
      const now = Date.now();
      setOverview((current) => {
        if (!current || current.sessions.every((session) => !isExpired(session, now))) return current;
        return { ...current, sessions: current.sessions.filter((session) => !isExpired(session, now)) };
      });
      if (detailGeneration.current === generation && detail?.session && isExpired(detail.session, now)) {
        detailGeneration.current += 1;
        setDetail(null);
        setSelection(null);
        setDetailError("이 상담의 보관 기간이 만료되어 대화 내용을 닫았습니다.");
      }
    };
    const onVisibility = () => { if (!document.hidden) discardExpired(); };
    const timer = window.setTimeout(discardExpired, Math.max(0, Math.min(...expirations) - Date.now() + 25));
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", discardExpired);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", discardExpired);
    };
  }, [overview, detail]);

  function refreshOverview(offset = query.offset) {
    overviewGeneration.current += 1;
    detailGeneration.current += 1;
    setOverview(null);
    setOverviewError("");
    setOverviewLoading(true);
    setSelection(null);
    setDetail(null);
    setDetailError("");
    setDetailLoading(false);
    setQuery((current) => ({ offset, revision: current.revision + 1 }));
  }

  function selectConversation(id) {
    detailGeneration.current += 1;
    setDetail(null);
    setDetailError("");
    setDetailLoading(true);
    setSelection((current) => ({ id, revision: (current?.revision || 0) + 1 }));
    detailHeading.current?.focus();
  }

  const sessions = overview?.sessions || [];
  const page = overview?.page;
  const loaded = Boolean(overview) && !overviewLoading;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>AI DESK · 관리자 전용</p>
          <h1>AI 상담 내역</h1>
          <p className={styles.description}>상담 건수와 실제로 주고받은 질문·답변을 확인합니다.</p>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.primaryButton} onClick={() => refreshOverview()} disabled={overviewLoading}>
            {overviewLoading ? "불러오는 중…" : "새로고침"}
          </button>
          <Link href="/admin/assistant-chat/owner-reviews" className={styles.secondaryButton}>담당자 확인 요청</Link>
          <Link href="/admin/assistant-chat/rates" className={styles.secondaryButton}>수리비·작업시간 관리</Link>
          <Link href="/admin" className={styles.secondaryButton}>관리자 홈</Link>
        </div>
      </header>

      <div className={styles.snapshot} aria-live="polite">
        <p>{loaded ? `${formatDate(overview.asOf)} 조회 기준 · 한국시간` : overviewLoading ? "저장된 상담 기록을 확인하고 있습니다." : "상담 기록을 확인하지 못했습니다."}</p>
        {loaded && <span className={`${styles.badge} ${styles.neutral}`}>상담 접수 설정 {overview.featureEnabled ? "켜짐" : "꺼짐"}</span>}
      </div>

      {overviewError && (
        <div className={styles.errorPanel} role="alert">
          <strong>상담 기록을 불러오지 못했습니다.</strong>
          <p>{overviewError}</p>
          <p className={styles.caption}>연결 상태를 확인한 뒤 새로고침해 주세요. 조회 실패를 상담 0건으로 표시하지 않습니다.</p>
        </div>
      )}

      <section className={styles.metrics} aria-label="기간별 상담 건수" aria-busy={overviewLoading}>
        <MetricCard label="오늘 상담" value={overview?.summary?.today} description="오늘 첫 질문이 저장된 상담" />
        <MetricCard label="이번 달 상담" value={overview?.summary?.month} description="이번 달 첫 질문이 저장된 상담" />
        <MetricCard label="누적 상담" value={overview?.summary?.allTime} description="집계에 포함된 전체 상담" />
      </section>

      <aside className={styles.countingNote}>
        <strong>상담방에서 첫 질문을 보내면 상담 1건입니다.</strong>
        <p>같은 방에서 질문을 다섯 번 하면 상담 1건·질문 5개로 집계합니다. 질문 없이 창만 연 경우는 제외하고, 새 방에서 다시 문의하면 별도 상담으로 셉니다.</p>
        <p className={styles.caption}>질문 수와 답변 수는 각각 저장된 날짜 기준입니다. 상담 건수는 사람 수·AI 비서 수 또는 수리 완료 건수가 아닙니다.</p>
      </aside>

      {loaded && (
        <>
          <section className={styles.panel} aria-labelledby="daily-title">
            <div className={styles.sectionHeading}>
              <div><p className={styles.eyebrow}>최근 7일 · 한국시간</p><h2 id="daily-title">날짜별 이용 현황</h2></div>
              <span className={styles.caption}>오늘을 포함한 저장 기록</span>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.dailyTable}>
                <thead><tr><th scope="col">날짜</th><th scope="col">신규 상담</th><th scope="col">고객 질문</th><th scope="col">AI 답변</th></tr></thead>
                <tbody>{overview.daily.map((day) => (
                  <tr key={day.date}><th scope="row">{formatDay(day.date)}</th><td>{formatCount(day.conversations)}건</td><td>{formatCount(day.questions)}개</td><td>{formatCount(day.replies)}개</td></tr>
                ))}</tbody>
              </table>
            </div>
            <p className={styles.caption}>집계 시작: {formatDate(overview.trackingStartedAt)}. {formatDate(overview.historyCompleteFrom)} 이후 저장된 기록부터 빠짐없이 집계합니다.</p>
            {overview.backfilledFrom && <p className={styles.caption}>집계 시작 전에 남아 있던 {formatDate(overview.backfilledFrom)} 이후 기록도 포함했습니다. 이미 삭제된 과거 대화는 복원하지 않습니다.</p>}
          </section>

          <div className={styles.workspace}>
            <section className={styles.panel} aria-labelledby="session-list-title">
              <div className={styles.sectionHeading}>
                <div><p className={styles.eyebrow}>생성 후 7일간 조회</p><h2 id="session-list-title" ref={listHeading} tabIndex={-1}>상담 목록</h2></div>
                <span className={styles.caption}>조회 시 보관 중 {formatCount(overview.retainedSessions)}건</span>
              </div>
              <p className={styles.caption}>상담을 선택하면 질문과 답변이 시간순으로 표시됩니다.</p>
              {sessions.length ? (
                <ul className={styles.sessionList}>
                  {sessions.map((session) => (
                    <li key={session.id}>
                      <button type="button" className={`${styles.sessionButton} ${selection?.id === session.id ? styles.selected : ""}`} aria-pressed={selection?.id === session.id} aria-controls="conversation-transcript" onClick={() => selectConversation(session.id)}>
                        <span className={styles.sessionMeta}><strong>{branchName(session.context)}</strong><time dateTime={session.startedAt}>{formatDate(session.startedAt)}</time></span>
                        <span className={styles.firstQuestion}>{session.firstQuestion || "첫 질문을 확인할 수 없습니다."}</span>
                        <span className={styles.sessionFooter}>
                          <span>질문 {formatCount(session.questionCount)} · 답변 {formatCount(session.replyCount)}</span>
                          <StateBadge state={session.lastQuestionState} />
                        </span>
                        {session.status === "closed" && <span className={styles.closedLabel}>대화 종료</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className={styles.emptyState}>
                  <strong>{query.offset ? "이 페이지에 조회 가능한 상담이 없습니다." : "현재 조회 가능한 대화 원문이 없습니다."}</strong>
                  <p>첫 질문이 저장되면 표시됩니다. 보관 기간이 지난 상담은 숫자 집계에만 남습니다.</p>
                </div>
              )}
              <nav className={styles.pagination} aria-label="상담 목록 페이지">
                <button type="button" className={styles.secondaryButton} disabled={!page || page.offset === 0} onClick={() => refreshOverview(Math.max(0, page.offset - page.limit))}>이전</button>
                <span>{page ? Math.floor(page.offset / page.limit) + 1 : "—"}페이지 · 페이지당 25건</span>
                <button type="button" className={styles.secondaryButton} disabled={!page?.hasMore} onClick={() => refreshOverview(page.offset + page.limit)}>다음</button>
              </nav>
            </section>

            <section id="conversation-transcript" className={`${styles.panel} ${styles.transcriptPanel}`} aria-labelledby="transcript-title" aria-busy={detailLoading}>
              <div className={styles.sectionHeading}>
                <div><p className={styles.eyebrow}>저장된 원문</p><h2 id="transcript-title" ref={detailHeading} tabIndex={-1}>대화 내용</h2></div>
                {selection && <button type="button" className={styles.secondaryButton} onClick={() => selectConversation(selection.id)} disabled={detailLoading}>대화 새로고침</button>}
              </div>
              {detailLoading && <p className={styles.emptyState} role="status">선택한 상담을 불러오는 중입니다.</p>}
              {detailError && <p className={styles.errorPanel} role="alert">{detailError}</p>}
              {!detailLoading && !detailError && !detail && <div className={styles.emptyState}><strong>확인할 상담을 선택해 주세요.</strong><p>고객의 질문과 AI Desk의 답변을 함께 볼 수 있습니다.</p></div>}
              {!detailLoading && detail && (
                <>
                  <dl className={styles.conversationFacts}>
                    <div><dt>희망 지점</dt><dd>{branchName(detail.session.context)}</dd></div>
                    <div><dt>첫 질문</dt><dd>{formatDate(detail.session.startedAt)}</dd></div>
                    <div><dt>마지막 활동</dt><dd>{formatDate(detail.session.lastActivityAt)}</dd></div>
                    <div><dt>대화 상태</dt><dd>{detail.session.status === "closed" ? "대화 종료" : "대화 열림"}</dd></div>
                    <div><dt>조회 만료</dt><dd>{formatDate(detail.session.expiresAt)}</dd></div>
                    {detail.session.context?.reference?.label && <div className={styles.referenceFact}><dt>참고한 공개 페이지</dt><dd>{detail.session.context.reference.label}</dd></div>}
                  </dl>
                  <ol className={styles.messages}>
                    {detail.messages.map((message) => (
                      <li key={message.id} className={`${styles.message} ${message.role === "assistant" ? styles.assistantMessage : styles.customerMessage}`}>
                        <div className={styles.messageHeading}>
                          <strong>{message.role === "assistant" ? "AI Desk 답변" : "고객·고객 AI 질문"}</strong>
                          <time dateTime={message.createdAt}>{formatDate(message.createdAt)}</time>
                        </div>
                        <p className={styles.messageText}>{message.content}</p>
                        {message.role === "user" && <StateBadge state={message.state} />}
                      </li>
                    ))}
                  </ol>
                  <p className={styles.caption}>답변 저장은 고객의 열람이나 문제 해결·수리 접수 완료를 뜻하지 않습니다.</p>
                  <button type="button" className={styles.secondaryButton} onClick={() => listHeading.current?.focus()}>상담 목록으로</button>
                </>
              )}
            </section>
          </div>
        </>
      )}

      <footer className={styles.retentionNote}>
        <strong>대화 원문과 이용 건수의 보관 기준</strong>
        <p>대화 원문은 상담방 생성 후 7일 동안 조회할 수 있습니다. 만료된 원문은 정리 작업이 실행될 때 삭제되며, 날짜별 상담·질문·답변 숫자는 원문 없이 보관합니다.</p>
      </footer>
    </main>
  );
}
