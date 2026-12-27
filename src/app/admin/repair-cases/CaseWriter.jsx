import { useState } from "react";
import { fields, promptFor, parseDraft, titleIssues, localDraft } from "@/lib/caseWriter.mjs";

const box = {width:"100%", padding:12, borderRadius:10, border:"1px solid #94a3b8", font:"inherit", background:"white", color:"#172554"};
const button = {...box, width:"auto", fontWeight:700, cursor:"pointer"};
const primary = {...button, background:"#075985", color:"white"};

export default function CaseWriter({draft, onApply, saving}) {
  const [note,setNote] = useState("");
  const [answer,setAnswer] = useState("");
  const [status,setStatus] = useState("");
  const [busy,setBusy] = useState(false);
  const [review,setReview] = useState(null);
  const [manual,setManual] = useState("");
  const source = JSON.stringify([draft.device,draft.model,draft.branch,note]);
  const current = review?.source === source ? review.data : null;
  const issues = current ? titleIssues(current.title,draft.model,current.symptom) : [];
  async function run(mode) {
    setStatus(""); setReview(null); setManual("");
    try {
      const prompt = promptFor(draft,note);
      if (mode === "copy") {
        try { await navigator.clipboard.writeText(prompt); setStatus("복사했습니다. ChatGPT에 붙여넣고 답변을 아래에 넣어 주세요."); }
        catch { setManual(prompt); setStatus("아래 요청문을 직접 복사해 주세요."); }
        return;
      }
      let raw = answer;
      if (mode === "local") {
        setBusy(true);
        try { raw = await localDraft(prompt); }
        catch { throw Error("이 PC의 Ollama에 연결할 수 없습니다. 설치·모델·허용 주소를 확인하거나 ChatGPT 복사를 사용하세요."); }
        setAnswer(raw || "");
      }
      setReview({source, data:parseDraft(raw,source)});
    } catch (error) { setStatus(error.message); }
    finally { setBusy(false); }
  }
  return <details style={{padding:18,background:"#f0f9ff",borderRadius:14,color:"#0c4a6e"}}>
    <summary style={{cursor:"pointer",fontWeight:800}}>AI 수리사례 초안 작성 · 선택 사항</summary>
    <fieldset disabled={busy || saving} style={{display:"grid",gap:12,minWidth:0,border:0,padding:"16px 0 0"}}>
      <label>기사 메모 · 고객 이름, 전화번호, 일련번호 등 개인정보 제외
        <textarea style={box} rows={4} maxLength={2000} value={note} placeholder="발생 상황과 증상 / 점검 근거 / 실제 작업 / 확인한 결과를 적으세요."
          onChange={e=>{setNote(e.target.value); setReview(null); setManual(""); setAnswer(""); setStatus("");}}/>
      </label>
      <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
        <button type="button" style={primary} onClick={()=>run("copy")}>ChatGPT 요청문 복사</button>
        <button type="button" style={button} onClick={()=>run("local")}>이 PC의 AI로 작성</button>
      </div>
      <small>복사는 기기·모델·지점·메모만 사용합니다. ChatGPT에 직접 붙여넣을 때 해당 내용이 전송됩니다. 사진은 포함하지 않습니다.</small>
      <details><summary>PC에서 직접 작성하려면</summary>
        같은 컴퓨터에서 Ollama와 qwen2.5:1.5b 모델을 준비하고 OLLAMA_ORIGINS에 신뢰하는 관리자 사이트의 정확한 주소만 허용하세요. 로컬 주소 127.0.0.1을 유지하세요. 모델 다운로드와 PC 자원이 필요합니다.
      </details>
      {manual && <textarea aria-label="복사용 요청문" readOnly rows={6} style={box} value={manual}/>}
      <textarea aria-label="AI 답변" rows={4} style={box} value={answer} placeholder="ChatGPT 답변 전체를 붙여넣으세요." onChange={e=>{setAnswer(e.target.value);setReview(null);setStatus("");}}/>
      <button type="button" style={button} onClick={()=>run("paste")}>답변 검토</button>
      <div role="status">{busy ? "PC에서 초안을 작성하고 있습니다…" : status}</div>
      {current && <>
        <strong>메모와 대조하세요. 기존에 직접 작성한 칸은 유지됩니다.</strong>
        {Object.entries(fields).map(([key,label])=><div key={key}><b>{label}</b> {draft[key].trim() ? "기존 입력 유지" : current[key] || "직접 입력 필요"}</div>)}
        {issues.length > 0 && <div>제목 적용 보류 · {issues.join(" / ")}</div>}
        <button type="button" style={primary} onClick={()=>{
          const changes = Object.fromEntries(Object.entries(current).filter(([key,v])=>v && !draft[key].trim() && (key!=="title" || !issues.length)));
          if (!Object.keys(changes).length) {setStatus("채울 빈칸이 없습니다.");return;}
          onApply(changes); setReview(null); setStatus("작성폼에 반영했습니다. 4단계 내용과 검색 미리보기를 확인하세요. 아직 발행되지 않았습니다.");
        }}>검토한 내용으로 빈칸 채우기</button>
      </>}
    </fieldset>
  </details>;
}
