"use client";

import { useEffect, useState } from "react";
import { branchSeo } from "@/lib/branchSeo";
import { findAssistantCases, getAssistantCaseIssues } from "@/lib/assistantCaseIndex";
import { findAssistantRate, formatRate, rateIssues } from "@/lib/assistantRates";
import styles from "@/app/assistant/page.module.css";

async function readIndex(path, field, signal) {
  const response = await fetch(path, { signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error();
  const data = await response.json();
  if (!Array.isArray(data?.[field])) throw new Error();
  return data[field];
}

function MatchingReferences({ context, single }) {
  const [cases, setCases] = useState(null);
  const [rates, setRates] = useState([]);
  const canEstimate = single && Boolean(context.branch);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    readIndex("/api/assistant/cases", "cases", signal)
      .then(rows => { if (!signal.aborted) setCases(rows); })
      .catch(() => { if (!signal.aborted) setCases(false); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!canEstimate) return;
    const controller = new AbortController();
    const { signal } = controller;
    readIndex("/api/assistant/rates", "rates", signal)
      .then(rows => { if (!signal.aborted) setRates(rows); })
      .catch(() => { if (!signal.aborted) setRates([]); });
    return () => controller.abort();
  }, [canEstimate]);

  const found = findAssistantCases(context, cases);
  const rate = canEstimate ? findAssistantRate(context, rates) : null;
  return (
    <aside className={styles.references} aria-label="상담 참고 자료" aria-live="polite">
      {rate && <div>
        <strong>{branchSeo[rate.branch].shortName} · {rate.model} · {rateIssues[rate.issue]}</strong>
        <p>{formatRate(rate)}</p>
        <small>{rate.validUntil}까지 참고할 수 있는 예상 범위입니다. 재고와 대기 시간, 실제 수리비는 매장에서 확인해 주세요.</small>
      </div>}
      {found.length > 0 ? <div>
        <strong>관련 공개 수리사례</strong>
        <div className={styles.links}>
          {found.map(item => <a key={item.href} href={item.href} target="_blank" rel="noopener noreferrer">{item.label} 보기 ↗</a>)}
        </div>
        <small>새 창에서 열립니다. 기기 상태에 따라 실제 작업 내용이 달라질 수 있습니다.</small>
      </div> : <small>{cases === null ? "관련 수리사례를 찾고 있어요." : cases === false
        ? "지금은 수리사례를 불러올 수 없습니다. 상담은 계속하실 수 있어요."
        : "이 조건에 맞는 공개 수리사례를 찾지 못했습니다. 수리 가능 여부는 담당자가 확인해 드립니다."}</small>}
    </aside>
  );
}

export default function AssistantReferences({ context }) {
  const issues = getAssistantCaseIssues(context.turns.join(" "));
  if (!issues.length) return null;
  return <MatchingReferences key={[context.branch, context.family, context.model, issues.join("-")].join("/")}
    context={context} single={issues.length === 1} />;
}
