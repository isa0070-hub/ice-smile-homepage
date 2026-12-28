"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { adminFetch } from "@/lib/adminClient";
import { rateFamilies, rateIssues, validateRate, formatRate, koreaDay } from "@/lib/assistantRates";
import { branchSeo, branchSlugs } from "@/lib/branchSeo";
import base from "../page.module.css";
import styles from "./page.module.css";

const endpoint = "/api/admin/assistant-chat/rates";
const branches = Object.fromEntries(branchSlugs.map(slug => [slug, branchSeo[slug].shortName]));
const empty = {
  branch: "", family: "", issue: "", model: "", validUntil: "",
  priceMin: "", priceMax: "", minutesMin: "", minutesMax: "",
};

function sameFields(a, b) {
  return a && b && Object.keys(empty).every(key => String(a[key] ?? "") === String(b[key] ?? ""));
}

function title(rate) {
  return [branches[rate.branch], rateFamilies[rate.family], rate.model, rateIssues[rate.issue]].join(" · ");
}

function status(row, today) {
  if (!row.live) return "비공개";
  if (row.live.validUntil < today) return "공개 만료";
  return sameFields(row.live, row.draft) ? "공개 중" : "기존 안내 공개 중";
}

function Options({ values }) {
  return Object.entries(values).map(([key, label]) => <option key={key} value={key}>{label}</option>);
}

function Editor({ initial, onUpdate, onClose, onRefresh }) {
  const [row, setRow] = useState(initial);
  const [draft, setDraft] = useState(initial.draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const submitting = useRef(false);
  const dialog = useRef(null);
  const dirty = !sameFields(draft, row.draft);
  const today = koreaDay();
  const current = row.live && row.live.validUntil >= today;
  const { error: validation, value } = validateRate(draft);
  const canPublish = row.id && !dirty && value && !sameFields(row.draft, row.live);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = event => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);

  function leave(done) {
    if (!submitting.current && (!dirty || window.confirm("저장하지 않은 입력 내용을 버릴까요?"))) done();
  }

  function field(name) {
    return {
      name, value: draft[name] ?? "",
      onChange: event => {
        setDraft({ ...draft, [name]: event.target.value });
        setError("");
        setNotice("");
      },
    };
  }

  async function submit(action) {
    if (submitting.current) return;
    if (action === "save" && (!dirty || !value)) return;
    if (action === "publish" && (!canPublish || !window.confirm([
      title(row.draft), formatRate(row.draft), row.draft.validUntil + "까지 (한국 시간)",
      current ? "현재 공개된 안내를 이 내용으로 교체할까요?" : "위 내용을 승인하고 고객에게 공개할까요?",
    ].join("\n")))) return;
    if (action === "hide" && (!row.live || dirty || !window.confirm(
      title(row.live) + "\n이 안내를 비공개로 바꿀까요? 저장된 초안은 유지됩니다.",
    ))) return;

    submitting.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const payload = { action };
      if (row.id) Object.assign(payload, { id: row.id, revision: row.revision });
      if (action === "save") payload.draft = value;
      const { row: saved } = await adminFetch(endpoint, { method: "POST", body: JSON.stringify(payload) });
      if (!saved?.id || !Number.isSafeInteger(saved.revision) ||
          (row.id && (saved.id !== row.id || saved.revision !== row.revision + 1)) ||
          !sameFields(saved.draft, action === "save" ? value : row.draft) ||
          (action === "publish" && !sameFields(saved.live, row.draft)) ||
          (action === "hide" && saved.live !== null)) {
        throw new Error("처리 결과를 확인할 수 없습니다.");
      }
      setRow(saved);
      setDraft(saved.draft);
      onUpdate(saved);
      setNotice({
        save: "초안을 저장했습니다. 고객에게 보이는 내용은 그대로입니다.",
        publish: "안내를 승인하고 공개했습니다.",
        hide: "안내를 비공개로 바꿨습니다.",
      }[action]);
    } catch (err) {
      setError((err?.message || "처리 결과를 확인할 수 없습니다.") + " 다시 시도하기 전에 최신 목록을 확인해 주세요.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog className={styles.dialog} ref={dialog} aria-labelledby="editor-title"
      onCancel={event => { event.preventDefault(); leave(onClose); }}>
      <div className={styles.bar}>
        <h2 id="editor-title">{row.id ? "수리 안내 편집" : "수리 안내 추가"}</h2>
        <button className={base.secondaryButton} type="button" disabled={busy} onClick={() => leave(onClose)}>닫기</button>
      </div>
      {row.live && <div className={styles.live}>
        <strong>{current ? "현재 공개 중" : "공개 만료"} · {row.live.validUntil}까지</strong>
        <p>{title(row.live)}</p>
        <p>{formatRate(row.live)}</p>
      </div>}
      <form autoComplete="off" onSubmit={event => { event.preventDefault(); void submit("save"); }}>
        <fieldset disabled={busy} className={styles.fields}>
          <label>지점<select {...field("branch")} required><option value="">지점 선택</option><Options values={branches} /></select></label>
          <label>제품군<select {...field("family")} required><option value="">제품 선택</option><Options values={rateFamilies} /></select></label>
          <label className={styles.wide}>정확한 모델명 또는 모델번호<input {...field("model")} required maxLength={64} placeholder={draft.family === "lg" ? "하이픈 뒤까지 전체 모델 코드" : "고객 정보와 일련번호는 제외하세요"} /></label>
          <label>수리 항목<select {...field("issue")} required><option value="">항목 선택</option><Options values={rateIssues} /></select></label>
          <label>공개 종료일 (한국 시간)<input {...field("validUntil")} type="date" min={today} required /></label>
          <p className={styles.wide}>수리비와 작업시간 중 한 가지 이상 입력하세요. 고정값은 양쪽에 같은 수치를 입력하고, 안내하지 않을 항목은 두 칸 모두 비워 두세요.</p>
          {[
            ["priceMin", "최소 수리비 (원)"], ["priceMax", "최대 수리비 (원)"],
            ["minutesMin", "최소 작업시간 (분)"], ["minutesMax", "최대 작업시간 (분)"],
          ].map(([name, label]) => <label key={name}>{label}<input {...field(name)} inputMode="numeric" pattern="[0-9]+" placeholder="숫자만 입력" /></label>)}
        </fieldset>
        <div className={styles.preview} aria-live="polite">
          <strong>{dirty ? "저장 전" : row.id ? "저장된 초안" : "새 초안"} · 고객 안내 미리보기</strong>
          {value ? <><p>{title(value)}</p><p>{formatRate(value)}</p><p>{value.validUntil}까지 유효</p></> : <p>{validation}</p>}
        </div>
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <button className={base.primaryButton} disabled={busy || !dirty || !value}>초안 저장</button>
          <button type="button" className={base.primaryButton} disabled={busy || !canPublish} onClick={() => submit("publish")}>승인 후 공개</button>
          {row.live && <button type="button" className={base.secondaryButton} disabled={busy || dirty} onClick={() => submit("hide")}>{current ? "비공개 전환" : "기존 승인 해제"}</button>}
          {dirty && <button type="button" className={base.secondaryButton} disabled={busy} onClick={() => leave(() => {
            setDraft(row.draft);
            setError("");
            setNotice("");
          })}>입력 취소</button>}
          {error && <button type="button" className={base.secondaryButton} disabled={busy} onClick={() => leave(onRefresh)}>최신 목록 확인</button>}
        </div>
      </form>
    </dialog>
  );
}

export default function AssistantRatesPage() {
  const [rows, setRows] = useState([]);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState("");
  const [branch, setBranch] = useState("");
  const today = koreaDay();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    adminFetch(endpoint, { signal }).then(result => {
      if (!Array.isArray(result.rows)) throw new Error("안내 목록을 확인할 수 없습니다.");
      if (!signal.aborted) setRows(result.rows);
    }).catch(err => {
      if (!signal.aborted) setError(err?.message || "안내 목록을 불러올 수 없습니다.");
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [refresh]);

  function reload() {
    setEditing(null);
    setLoading(true);
    setError("");
    setRefresh(n => n + 1);
  }

  function update(saved) {
    setRows(prior => [saved, ...prior.filter(item => item.id !== saved.id)]);
  }

  const compact = text => text.toLowerCase().replace(/\s/g, "");
  const visible = rows.filter(row => [row.draft, row.live].some(rate =>
    rate && (!branch || rate.branch === branch) && compact(title(rate)).includes(compact(query))));

  return (
    <main className={base.page + " " + styles.page}>
      <header className={base.header}>
        <div>
          <p className={base.eyebrow}>AI DESK · 관리자</p>
          <h1>수리비·작업시간 관리</h1>
          <p className={base.description}>승인한 범위는 지점·모델·수리 항목이 일치하는 비용이나 작업시간 문의에 안내합니다.<br />
            복합 증상이나 위험 징후가 있으면 담당자가 확인합니다. 종료일 다음 날 0시(한국 시간)에 공개가 끝납니다.</p>
        </div>
        <Link href="/admin/assistant-chat" className={base.secondaryButton}>AI 상담 내역으로</Link>
      </header>
      <div className={styles.toolbar}>
        <select value={branch} aria-label="지점으로 찾기" onChange={event => setBranch(event.target.value)}>
          <option value="">전체 지점</option><Options values={branches} />
        </select>
        <input aria-label="제품군, 모델명 또는 수리 항목 검색" type="search" placeholder="제품군, 모델명 또는 수리 항목" value={query} onChange={event => setQuery(event.target.value)} />
        <button type="button" className={base.secondaryButton} onClick={reload} disabled={loading}>새로고침</button>
        <button type="button" className={base.primaryButton} onClick={() => setEditing({draft:empty})} disabled={loading || !!error}>안내 추가</button>
      </div>
      {loading ? <p role="status">목록을 불러오는 중입니다.</p> : error ? <p className={styles.error} role="alert">{error}</p> : <>
        <p className={styles.count} role="status">{!rows.length ? "등록된 안내가 없습니다. 안내 추가로 첫 초안을 작성하세요." :
          !visible.length ? "조건에 맞는 안내가 없습니다." : "전체 " + rows.length + "건 중 " + visible.length + "건"}</p>
        <ul className={styles.list}>
          {visible.map(row => <li key={row.id}>
            <div>
              <span className={row.live?.validUntil >= today ? styles.active : styles.off}>{status(row, today)}</span>
              <h2>{title(row.draft)}</h2>
              <p>{sameFields(row.draft, row.live) ? "" : "초안 · "}{formatRate(row.draft)} · {row.draft.validUntil}까지</p>
              {row.live && !sameFields(row.draft, row.live) && <p>
                {row.live.validUntil >= today ? "공개 중" : "만료"} · {title(row.live)} · {formatRate(row.live)} · {row.live.validUntil}까지
              </p>}
            </div>
            <button className={base.secondaryButton} type="button" onClick={() => setEditing(row)} aria-label={title(row.draft) + " 편집"}>편집</button>
          </li>)}
        </ul>
      </>}
      {editing && <Editor initial={editing} onUpdate={update} onClose={() => setEditing(null)} onRefresh={reload} />}
    </main>
  );
}
