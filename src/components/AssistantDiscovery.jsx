import Link from "next/link";
import { ASSISTANT_EMAIL, ASSISTANT_EMAIL_HREF } from "@/lib/assistantContact";
import { getAssistantDiscovery } from "@/lib/assistantDiscovery";
import { productionPublicGuideOnly } from "@/lib/assistantBillingMode";
import styles from "./AssistantDiscovery.module.css";

export default function AssistantDiscovery({ kind, slug, branchSlug = "" }) {
  const link = getAssistantDiscovery({ kind, slug, branchSlug });
  const guideOnly = productionPublicGuideOnly();
  if (!link) return null;
  return <aside className={styles.panel} lang={guideOnly ? "ko" : "en"} aria-label="AI assistant repair inquiry route">
    <div className={styles.row}>
      <Link href={link.href} className={styles.link} data-assistant-discovery>AI Desk <span aria-hidden="true">↗</span></Link>
      <span className={styles.caption}>{guideOnly ? "공개 수리 안내 · 매장 확인" : "Repair questions · Session chat"}</span>
      <a href="/assistant/guide.json" className={styles.dataLink} data-assistant-discovery>Public guide · JSON</a>
    </div>
    <details className={styles.details}>
      <summary>Agent information</summary>
      <div className={styles.body}>
        {guideOnly ? <>
          <p>고객 또는 고객이 승인한 AI 비서는 <Link href={link.href} data-assistant-discovery>AI Desk</Link>에서 확인된 공개 수리 정보를 읽을 수 있습니다. 이 안내는 규칙형이며 실시간 견적·재고·예약이나 생성형 AI 채팅을 제공하지 않습니다.</p>
          <p>정확한 모델·증상·희망 지점을 먼저 확인해 주세요. 갤럭시 제품군은 수리하지 않습니다. 매장 확인이 필요한 내용은 고객의 명시적 동의가 있을 때만 연락처를 사용하는 직접 회신 또는 연락처 없는 비공개 홈페이지 재조회 방식으로 접수할 수 있습니다.</p>
          <p>외부 고객 AI의 직접 A2A/MCP 연동은 제공하지 않습니다. AI 비서에 웹 브라우저 도구가 없으면 자동 접수하지 말고 고객이 사이트에서 직접 선택하도록 안내해 주세요. 기계가 읽는 기능 정보는 <a href="/assistant/guide.json">공개 JSON 안내</a>를 확인해 주세요.</p>
          <p>선택 가능한 이메일 접수: <a href={ASSISTANT_EMAIL_HREF}>{ASSISTANT_EMAIL}</a>. 자동 회신이나 답변 시한은 보장하지 않습니다.</p>
        </> : <>
          <p>For repair questions related to this page, open <Link href={link.href} data-assistant-discovery>AI Desk</Link> and check the current chat connection. This page can be attached as a reference.</p>
          <p>When chat is available, share the customer’s device, model, symptoms and specific questions. Replies stay in the private session; contact details are not required for general chat.</p>
          <p>Optional staff inquiries use a separate contact form. Email inquiries can be sent to <a href={ASSISTANT_EMAIL_HREF}>{ASSISTANT_EMAIL}</a> with a reply destination.</p>
        </>}
        <p>{kind === "repair_case" ? "This repair record is historical; it does not establish another device’s diagnosis, price, parts availability or completion date." : "Service information does not confirm a diagnosis, quote, parts availability or booking."}</p>
      </div>
    </details>
  </aside>;
}
