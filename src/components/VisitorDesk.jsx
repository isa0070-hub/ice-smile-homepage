"use client";

import { useRef, useState } from "react";
import { ASSISTANT_EMAIL, ASSISTANT_EMAIL_HREF } from "@/lib/assistantContact";
import { isAsyncTicketId } from "@/lib/assistantAsyncProtocol";
import { deskCopy } from "@/lib/visitorDeskCopy";
import { buildVisitorTicket, decodeVisitorCode, visitorDevices, visitorIssues, visitorReply } from "@/lib/visitorDesk";
import { translateLocally } from "@/lib/localTranslation";
import styles from "./VisitorDesk.module.css";

const photoTips = {
  en: ["For photos, email a close-up of the damage. Hide faces, notifications and device identifiers.", "Model", "Issue", "Preferred pickup time (Korea)"],
  ja: ["写真は破損箇所のみをメールでお送りください。顔・通知・端末識別番号は隠してください。", "機種", "症状", "受け取り希望日時（韓国時間）"],
  "zh-Hans": ["如需发送照片，请通过邮件发送损坏部位的近照。请遮挡人脸、通知和设备识别码。", "型号", "故障", "希望取机时间（韩国时间）"],
  "zh-Hant": ["如需寄送照片，請以電子郵件寄送損壞部位的近照。請遮住人臉、通知和裝置識別碼。", "型號", "故障", "希望取機時間（韓國時間）"],
};

function PhotoInquiry({ branch, lang, t }) {
  const [tip, ...fields] = photoTips[lang] || photoTips.en;
  const subject = encodeURIComponent(branch + " · " + t.title);
  const body = encodeURIComponent(fields.map(field => field + ": ").join("\r\n"));
  return <p>{tip}<br/>{t.email} <a href={ASSISTANT_EMAIL_HREF + "?subject=" + subject + "&body=" + body}>{ASSISTANT_EMAIL}</a></p>;
}

const endpoint = "/api/assistant-followups";
const options = { cache: "no-store", credentials: "same-origin", redirect: "error", referrerPolicy: "same-origin" };
const translateLabels = {
  en: ["Translate Korean on this device", "Translation unavailable. See the original reply.", "Machine translation. Check the original for details."],
  ja: ["この端末で韓国語を翻訳", "翻訳を利用できません。原文をご覧ください。", "機械翻訳です。詳細は原文をご確認ください。"],
  "zh-Hans": ["在此设备上翻译韩文", "无法翻译，请查看原文。", "机器翻译，详情请以原文为准。"],
  "zh-Hant": ["在此裝置上翻譯韓文", "無法翻譯，請查看原文。", "機器翻譯，詳情請以原文為準。"],
};

function Reply({ answer, lang, t }) {
  const [translation, setTranslation] = useState("");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [translate, unavailable, disclaimer] = translateLabels[lang];
  const matched = visitorReply(answer, t);
  const localize = async () => {
    setLoading(true);
    try {
      const text = await translateLocally(answer, "ko", lang);
      if (!text?.trim()) throw Error();
      setTranslation(text);
    } catch { setFailed(true); }
    finally { setLoading(false); }
  };
  return <div className={styles.answer}>
    <strong>{t.answer}</strong>
    <p>{translation || matched}</p>
    {translation && <p className={styles.note}>{disclaimer}</p>}
    {!translation && /[가-힣]/u.test(matched) && (failed
      ? <p role="status">{unavailable}</p>
      : <button type="button" onClick={localize} disabled={loading}>{loading ? t.busy : translate}</button>)}
    {(translation || answer !== matched) && <details><summary>{t.raw}</summary><p>{answer}</p></details>}
  </div>;
}

function Recheck({ initial, t, lang }) {
  const [code, setCode] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [failed, setFailed] = useState(false);
  async function read(event) {
    event.preventDefault();
    setFailed(false);
    setTicket(null);
    const ref = decodeVisitorCode(code);
    if (!ref) return setFailed(true);
    setBusy(true);
    try {
      const result = await fetch(endpoint + "/" + ref.id, {
        ...options, headers: { Authorization: "Bearer " + ref.token },
      });
      const data = await result.json();
      if (!result.ok || data?.ok !== true || data.ticket?.id !== ref.id) throw Error();
      setTicket(data.ticket);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <details className={styles.lookup} open={Boolean(initial)}>
    <summary>{t.lookup}</summary>
    <form onSubmit={read} autoComplete="off">
      <label>{t.code}
        <input type="password" required disabled={busy} autoComplete="off" maxLength={110} value={code}
          onChange={e => { setCode(e.target.value); setTicket(null); setFailed(false); }}/>
      </label>
      <button type="submit" disabled={busy}>{busy ? t.busy : t.read}</button>
    </form>
    {failed && <p role="alert">{t.fail}</p>}
    {ticket && <div role="status">
      {ticket.status === "answered" && ticket.answer
        ? <Reply answer={ticket.answer} lang={lang} t={t}/>
        : <p>{t.waiting}</p>}
    </div>}
  </details>;
}

export default function VisitorDesk({ lang, branch }) {
  // Keep requests and private keys scoped to one visit, branch and language.
  return <Desk key={branch + lang} lang={lang} branch={branch} t={deskCopy[lang]}/>;
}

function Desk({ lang, branch, t }) {
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const [held, setHeld] = useState(null);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [copyHint, setCopyHint] = useState("");
  const lock = useRef(false);
  async function send(event) {
    event.preventDefault();
    if (lock.current || receipt) return;
    lock.current = true;
    setError("");
    try {
      let body = held;
      if (!body) {
        const values = new FormData(event.currentTarget);
        const form = {
          device: values.get("device"), model: values.get("model"), issue, note: values.get("note"),
          privacyConsent: values.has("privacyConsent"), telegramConsent: values.has("telegramConsent"),
        };
        body = buildVisitorTicket(form, branch, lang, {
          requestId: crypto.randomUUID(),
          accessToken: Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2,"0")).join(""),
        });
        if (!body) return setError(t.invalid);
        setHeld(body);
      }
      setBusy(true);
      const response = await fetch(endpoint, {
        ...options, method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if ([400, 413].includes(response.status)) {
        setHeld(null);
        return setError(t.invalid);
      }
      const data = await response.json();
      if (!response.ok || data?.ok !== true || !isAsyncTicketId(data.id)) throw Error();
      setReceipt({ code: data.id + "." + body.accessToken, notified: data.notification === "sent" });
      setHeld(null);
    } catch { setError(t.uncertain); }
    finally { lock.current = false; setBusy(false); }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(receipt.code); setCopyHint(t.copied); }
    catch { setCopyHint(t.manual); }
  };
  return <section id="desk" className={styles.desk} lang={lang} aria-labelledby="desk-title">
    <div className={styles.intro}>
      <small>AI DESK</small>
      <h2 id="desk-title">{t.title}</h2>
      <p>{t.intro}</p>
      {t.faq.map(([q,a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
      <PhotoInquiry branch={branch} lang={lang} t={t} />
    </div>
    <div className={styles.panel}>
      <Recheck key={receipt ? "new" : "previous"} initial={receipt?.code || ""} t={t} lang={lang}/>
      {receipt ? <div role="status">
        <strong>{t.saved}</strong>
        <p>{t.savedTip}</p>
        <code dir="ltr">{receipt.code}</code>
        <button type="button" onClick={copy}>{t.copy}</button>
        {copyHint && <p>{copyHint}</p>}
        {!receipt.notified && <p>{t.missingNotice}</p>}
      </div> : <form onSubmit={send} autoComplete="off" method="post">
        <fieldset disabled={busy || Boolean(held)}>
          <div className={styles.grid}>
            <label>{t.device}
              <select name="device" required defaultValue="">
                <option value="" disabled>—</option>
                {visitorDevices.map(d => <option key={d}>{d}</option>)}
              </select>
            </label>
            <label>{t.model}<input name="model" maxLength={75} placeholder="iPhone 15 Pro"/></label>
          </div>
          <label>{t.issue}
            <select required value={issue} onChange={e => setIssue(e.target.value)}>
              <option value="" disabled>—</option>
              {visitorIssues.map((item,i) => <option key={item} value={item}>{t.issues[i]}</option>)}
            </select>
          </label>
          <label>{t.note} {issue !== "other" && "(" + t.optional + ")"}
            <textarea rows={2} name="note" maxLength={300} required={issue === "other"}/>
          </label>
          <p className={styles.note}>{t.safe}</p>
          <label className={styles.consent}><input type="checkbox" name="privacyConsent" required/>
            <span>{t.privacy} <a href="/privacy" target="_blank" rel="noreferrer">{t.policy}</a></span>
          </label>
          <label className={styles.consent}><input type="checkbox" name="telegramConsent" required/>
            <span>{t.notify} <a href="/privacy#telegram-transfer" target="_blank" rel="noreferrer">{t.transfer}</a></span>
          </label>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? t.busy : held ? t.retry : t.submit}</button>
      </form>}
    </div>
  </section>;
}
