"use client";

import { useEffect, useRef, useState } from "react";
import { translateLocally, visitorSource } from "@/lib/localTranslation";
import styles from "./StaffTranslator.module.css";

function TranslationLine({ text, source, target, action, originalLabel }) {
  const [result, setResult] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const controller = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function translate() {
    if (busy || !text) return;
    const task = new AbortController();
    controller.current = task;
    setBusy(true);
    setNotice("언어 지원을 확인하고 있습니다.");
    try {
      const translated = await translateLocally(text, source, target, {
        signal: task.signal,
        onProgress: progress => setNotice(progress < 100 ? "언어팩 준비 중 " + progress + "%" : "번역 중…"),
      });
      if (task.signal.aborted) return;
      setResult(translated);
      setNotice("");
    } catch {
      if (!task.signal.aborted) setNotice("이 기기에서 번역하지 못했습니다. 원문을 복사하거나 지원되는 Chrome에서 다시 시도하세요.");
    } finally {
      if (!task.signal.aborted) setBusy(false);
    }
  }

  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice("복사했습니다.");
    } catch {
      setNotice("자동 복사가 차단됐습니다. 본문을 직접 선택해 복사하세요.");
    }
  }

  return <div className={styles.line}>
    <div className={styles.actions}>
      <button type="button" disabled={!text || busy} onClick={translate}>{busy ? "번역 준비 중…" : action}</button>
      <button type="button" disabled={!text} onClick={() => copy(text)}>{originalLabel} 복사</button>
      {result && <button type="button" onClick={() => copy(result)}>번역문 복사</button>}
    </div>
    <div aria-live="polite">
      {notice && <div>{notice}</div>}
      {result && <div className={styles.result} lang={target}>{result}</div>}
    </div>
  </div>;
}

// No setter or submit callback. Only the staff member can change the saved reply.
export default function StaffTranslator({ question, draft }) {
  const visitor = visitorSource(question);
  if (!visitor) return null;
  const { note, label, language } = visitor;
  const reply = draft?.trim();
  return <div className={styles.panel}>
    <strong>{label} 회신 요청 · 기기 내 번역</strong>
    <div>처음 사용하면 언어팩을 다운로드할 수 있습니다. 번역문은 자동 저장·발송되지 않습니다.</div>
    {note && <TranslationLine text={note} source={language} target="ko"
      action="고객 원문을 한국어로 보기" originalLabel="고객 원문" />}
    {draft !== undefined && <>
      <TranslationLine key={reply} text={reply} source="ko" target={language}
        action={label + " 답변 초안 보기"} originalLabel="입력한 답변" />
      <div>위 답변 칸에 한국어로 입력한 뒤 번역을 확인하세요. 모델명·가격·시간을 확인하고, 원하는 문구만 답변 칸에 붙여넣어 저장하세요.</div>
    </>}
  </div>;
}
