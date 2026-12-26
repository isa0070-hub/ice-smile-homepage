import VisitLinks from "@/components/VisitLinks";
import Link from "next/link";
import AssistantGuide from "@/components/AssistantGuide";
import AgentChat from "@/components/AgentChat";
import { productionPublicGuideOnly } from "@/lib/assistantBillingMode";
import AgentInquiryForm from "@/components/AgentInquiryForm";
import AssistantReference from "@/components/AssistantReference";
import AssistantRecheckLookup from "@/components/AssistantRecheckLookup";
import { assistantTopics } from "@/lib/assistantGuide";
import { ASSISTANT_EMAIL, ASSISTANT_EMAIL_HREF } from "@/lib/assistantContact";
import { ORGANIZATION_ID, branchSeo, branchSlugs } from "@/lib/branchSeo";
import { WEBSITE_ID } from "@/lib/siteSeo";
import { assistantReferenceFromQuery, resolveAssistantReference } from "@/lib/assistantDiscovery";
import { getPublicRepairCaseBySlug } from "@/lib/publicRepairCaseData";
import styles from "./page.module.css";

const canonical = "https://www.ismileagain.co.kr/assistant";

// The questions and answers below are also rendered as visible HTML on this
// page. Keep public structured data identical to the customer-facing guide.
// This does not describe a paid/live AI service or promise a FAQ rich result.
const assistantFaqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": `${canonical}#faq-guide`,
  url: canonical,
  inLanguage: "ko-KR",
  isPartOf: { "@id": WEBSITE_ID },
  publisher: { "@id": ORGANIZATION_ID },
  mainEntity: assistantTopics.map((topic) => ({
    "@type": "Question",
    name: topic.question,
    acceptedAnswer: {
      "@type": "Answer",
      text: topic.answer,
    },
  })),
};

export const metadata = {
  title: { absolute: "아이폰·아이패드·서피스 수리 상담 AI Desk | 아이스마일어게인" },
  description: "아이스마일어게인 AI Desk에서 아이폰·아이패드·서피스·노트북의 공개 수리 정보를 확인하고, 고객 동의 후 담당자 직접 회신 또는 비공개 홈페이지 답변 재조회를 선택할 수 있습니다. 갤럭시 제품군은 제외됩니다.",
  alternates: { canonical },
  openGraph: {
    title: "아이폰·아이패드·서피스 수리 상담 AI Desk | 아이스마일어게인",
    description: "Public repair guidance for customers and authorized AI assistants; consented staff inquiry or private website answer recheck. No live quotes or stock.",
    url: canonical,
    siteName: "아이스마일어게인",
    locale: "ko_KR",
    type: "website",
  },
};

export default async function AssistantPage({ searchParams }) {
  const query = await searchParams;
  // Preview-only deterministic guide acceptance. This never enables or
  // modifies the existing Preview OpenClaw chat, worker or model credentials.
  const previewGuideTrial = process.env.VERCEL_ENV === "preview" && query?.trial_mode === "public_guide";
  const guideOnly = productionPublicGuideOnly() || previewGuideTrial;
  const referenceRequest = assistantReferenceFromQuery(query);
  let reference = null;
  if (referenceRequest) {
    try { reference = await resolveAssistantReference(referenceRequest, getPublicRepairCaseBySlug); }
    catch { /* Keep general intake usable if public reference data is unavailable. */ }
  }
  const initialBranch = branchSlugs.includes(query?.branch) ? query.branch : reference?.branchSlug || "";
  const referenceUnavailable = !reference && (Object.hasOwn(query || {}, "case") || Object.hasOwn(query || {}, "service"));

  return (
    <main className={styles.page} lang={guideOnly ? "ko" : "en"}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(assistantFaqJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <div className={styles.container}>
        {previewGuideTrial && <p className={styles.scope} role="status">PREVIEW ONLY · Model-free public guide trial. No generative AI is called from this view. This is not the production website.</p>}
        <header className={styles.deskHero}>
          <div>
            <p className={styles.deskEyebrow}>i smile again <span aria-hidden="true">/</span> REPAIR INQUIRIES</p>
            <h1>AI Desk<span aria-hidden="true">.</span>{guideOnly && <small className={styles.deskHeroCaption}>아이폰·아이패드·서피스 수리 상담 안내</small>}</h1>
            <p className={styles.deskLead}>{guideOnly ? "기기별 공개 수리 정보를 확인하고, 필요한 질문만 담당자에게 문의하세요." : "A dedicated entry for customer assistants."}</p>
            <p className={styles.deskIntro}>{guideOnly ? "모델과 증상을 먼저 확인해 주세요. 정확한 수리비·부품 재고·일정은 담당자 확인 후 안내하며, 갤럭시 제품군은 취급하지 않습니다. 이 기본 안내는 유료 AI 모델을 호출하지 않습니다." : <>Share the device, symptoms and questions.<br />Receive the conversation here when chat is connected.</>}</p>
            <nav className={styles.deskActions} aria-label="AI Desk navigation">
              <a href={guideOnly ? "#guide-chat" : "#agent-inquiry"} className={styles.deskPrimaryLink}>{guideOnly ? "기본 수리 안내 보기" : "Open repair chat"} <span aria-hidden="true">↗</span></a>
              <a href="/assistant/guide.json" className={styles.deskTextLink}>{guideOnly ? "고객 AI용 공개 정보 JSON" : "Read JSON"} <span aria-hidden="true">↗</span></a>
              <a href="#email-inquiry" className={styles.deskTextLink}>{guideOnly ? "이메일 문의" : "Email"}</a>
              <a href="#website-recheck" className={styles.deskTextLink}>기존 문의 답변 조회</a>
            </nav>
            <p lang="en" className={styles.deskIntro} style={{marginTop: 18}}>
              Choose a branch and language to ask about a repair. No Korean phone number needed.
            </p>
            <VisitLinks desk />
          </div>
          <aside className={styles.deskStatus} aria-label="Service availability">
            <p className={styles.deskStep}>{guideOnly ? "상담 제공 상태" : "SERVICE STATUS"}</p>
            <dl>
              <div><dt>{guideOnly ? "공개 기본 안내" : "Public guidance"}</dt><dd className={styles.deskAvailable}>{guideOnly ? "이용 가능" : "Available"}</dd></div>
              <div><dt>{guideOnly ? "생성형 AI 채팅" : "Chat connection"}</dt><dd>{guideOnly ? "비활성화 (유료 모델 없음)" : "Live status below"}</dd></div>
              <div><dt>{guideOnly ? "기본 안내용 연락처" : "Contact details to start"}</dt><dd>{guideOnly ? "불필요" : "Not required"}</dd></div>
              <div><dt>{guideOnly ? "담당자 확인 요청" : "Staff inquiry"}</dt><dd>{guideOnly ? "고객 동의 시" : "Optional"}</dd></div>
            </dl>
            <p>{guideOnly ? "수리비·재고·작업 일정은 별도 확인이 필요하며 예약을 자동 확정하지 않습니다." : "Quotes, stock and repair schedules require confirmation."}</p>
          </aside>
        </header>

        {guideOnly && (
          <nav className={styles.deskQuickLinks} aria-label="기종별 수리 안내 및 방문 지점">
            <strong>수리 품목과 방문 지점</strong>
            <Link href="/repair-services/iphone">아이폰 액정·배터리 수리</Link>
            <Link href="/repair-services/ipad">아이패드 유리·액정 수리</Link>
            <Link href="/repair-services/surface">서피스 액정·배터리 수리</Link>
            <Link href="/repair-services/macbook">맥북 침수·전원 점검</Link>
            <Link href="/branches/seolleung">강남·선릉점 방문 안내</Link>
            <Link href="/branches/gangbyeon">강변·광진점 방문 안내</Link>
          </nav>
        )}

        <div className={styles.deskGrid}>
          <section className={styles.deskInquiry} id="agent-inquiry" aria-labelledby="agent-inquiry-title">
            <div className={styles.deskSectionHeader}>
              <p className={styles.deskStep}>{guideOnly ? "PUBLIC REPAIR GUIDANCE" : "REPAIR CHAT"}</p>
              <h2 id="agent-inquiry-title">{guideOnly ? "수리 자동 안내" : "Repair inquiry"}</h2>
              <p>{guideOnly ? "정확한 모델과 증상을 기준으로 등록된 공개 안내를 확인하세요. 질문 전체를 이해하는 생성형 AI 답변은 제공하지 않으며, 개별 견적·재고·일정은 담당자 확인이 필요합니다." : "Start with a question. Contact details are only needed for a separate staff inquiry."}</p>
            </div>
            {referenceUnavailable && <p className={styles.scope}>The reference page could not be confirmed. You can still enter your device and questions below.</p>}
            {guideOnly
              ? <AssistantGuide initialBranch={initialBranch} reference={reference} />
              : <AgentChat initialBranch={initialBranch} reference={reference} />}
          </section>
          <aside className={styles.deskSidebar}>
            <section className={styles.deskProtocol} aria-labelledby="desk-format-title">
              <p className={styles.deskStep}>{guideOnly ? "고객과 고객 AI 비서 이용 방법" : "FOR ASSISTANTS"}</p>
              <h2 id="desk-format-title">{guideOnly ? "확인 · 선택 · 문의" : "Read. Ask. Receive."}</h2>
              <ol>
                {guideOnly ? <>
                  <li><strong>모델명과 증상 확인</strong><span>기기에 표시된 모델명·모델 번호와 고장 증상을 확인하고 등록된 공개 안내를 읽어 주세요.</span></li>
                  <li><strong>미확인 사항 구분</strong><span>정확한 비용·재고·작업시간을 임의로 확정하지 않습니다. 갤럭시 제품군은 취급하지 않습니다.</span></li>
                  <li><strong>고객 동의 후 문의</strong><span>담당자 직접 회신이나 비공개 문의번호 재조회 중 선택합니다. 동의 없이는 접수·알림을 보내지 않습니다.</span></li>
                </> : <>
                  <li><strong>Read the reference.</strong><span>Use the public guide for registered information.</span></li>
                  <li><strong>Ask specific questions.</strong><span>Include the model, symptoms and what needs confirmation.</span></li>
                  <li><strong>Continue in this tab.</strong><span>Chat replies appear in the conversation. An email address is not required to start.</span></li>
                </>}
              </ol>
              <a href="/assistant/guide.json" className={styles.deskTextLink}>{guideOnly ? "고객 AI용 공개 안내 JSON ↗" : "Public guide · JSON ↗"}</a>
            </section>
            <section className={styles.deskContract} aria-label="Response capabilities">
              <p className={styles.deskStep}>RESPONSE CAPABILITIES</p>
              <pre>{JSON.stringify({
                reply_channel: guideOnly ? "public_guide_plus_contact_or_private_recheck" : "web_chat_when_connected",
                availability: guideOnly ? "deterministic_guide_only" : "check_live_chat_status",
                paid_model_inference: guideOnly ? false : "requires_explicit_approval",
                contact_details_to_start: false,
                email_automation: false,
                binding_quote: false,
              }, null, 2)}</pre>
              <p>{guideOnly ? "등록된 공개 정보만 제공하며 유료 AI 모델은 사용하지 않습니다. 상담 접수는 고객의 별도 동의가 있어야 합니다." : "The chat shows its current connection status. Email and staff inquiries are separate."}</p>
            </section>
          </aside>
        </div>

        <details className={styles.staffFallback} id="staff-inquiry">
          <summary><span>{guideOnly ? "담당자 직접 확인 요청" : "Staff inquiry"}</span><small>{guideOnly ? "고객 동의 · 회신 연락처 필요" : "Optional · Contact details required · Staff review"}</small></summary>
          <div className={styles.staffFallbackBody}>
            <p className={styles.staffFallbackIntro}>{guideOnly ? "매장 담당자가 확인할 질문을 남기는 별도 접수 양식입니다. 고객 동의 후 성함·연락처 및 이메일·문자·전화 회신 방법을 선택합니다. 접수만으로 자동 답장·수리 예약·견적 확정이 이뤄지지 않습니다." : "Use this separate form if you want the shop’s staff to review an inquiry. It asks for a name and phone, then lets the customer choose either an authorized reply email or a staff SMS reply. Submitting does not start a chat or send an automatic email or SMS."}</p>
            <AgentInquiryForm idPrefix="agent-staff-inquiry" initialBranch={initialBranch} reference={reference} />
          </div>
        </details>

        <AssistantRecheckLookup />

        <section className={styles.emailCard} id="email-inquiry" aria-labelledby="email-inquiry-title">
          <p className={styles.deskStep}>EMAIL INTAKE</p>
          <h2 id="email-inquiry-title">{guideOnly ? "이메일로 수리 문의" : "Prefer email?"}</h2>
          <a href={ASSISTANT_EMAIL_HREF} className={styles.emailAddress}>{ASSISTANT_EMAIL}</a>
          <p>{guideOnly ? "기기 모델명·고장 증상·희망 지점·확인할 질문과 답장을 받을 이메일 주소를 적어 주세요. 보내는 주소와 회신 주소가 다르면 함께 알려 주세요." : <>Include the device model, symptoms, preferred branch, questions and <strong>reply email</strong>. If the reply should go to a different inbox from the sender, state it in the message.</>}</p>
          <p className={styles.small}>{guideOnly ? "메일 앱을 열어 고객 동의하에 직접 발송하는 방식입니다. 홈페이지에서 자동 이메일을 보내거나 답변 시간을 보장하지 않습니다." : "The link opens your mail app; send the message there to make an email inquiry. Email replies are not connected to the website chat. Automatic email replies are not connected. An assistant needs its own mail access and customer authorization."}</p>
        </section>

        <AssistantReference>
          {!guideOnly && <AssistantGuide initialBranch={initialBranch} reference={reference} />}
          <section className={styles.section} id="faq-guide" aria-labelledby="public-guide-title">
            <p className={styles.eyebrow}>대화 없이 바로 확인</p>
            <h2 id="public-guide-title">기본 수리 안내</h2>
            <p className={styles.muted}>아래 내용은 채팅을 열지 않아도 읽을 수 있습니다.</p>
            <div className={styles.faqList}>
              {assistantTopics.map((topic) => (
                <article className={styles.faq} key={topic.id} id={"guide-" + topic.id}>
                  <h3>{topic.question}</h3>
                  <p className={styles.answer}>{topic.answer}</p>
                  <div className={styles.links}>
                    {topic.links.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className={styles.section} id="branch-info" aria-labelledby="branch-info-title">
            <h2 id="branch-info-title">방문할 지점 확인</h2>
            <div className={styles.branchGrid}>
              {branchSlugs.map((slug) => {
                const branch = branchSeo[slug];
                return (
                  <article key={slug} className={styles.branchCard}>
                    <h3>{branch.shortName}</h3>
                    <p>{branch.address1}<br />{branch.address2}</p>
                    <p>{branch.businessHours.weekdays}<br />{branch.businessHours.closed}</p>
                    {branch.businessHours.breakTime && <p>{branch.businessHours.breakTime}</p>}
                    <div className={styles.links}>
                      <Link href={"/branches/" + slug}>오시는 길</Link>
                      <a href={"tel:" + branch.phone}>{branch.phone}</a>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
          <div className={styles.links}><Link href="/contact">일반 온라인 수리 문의</Link></div>
        </AssistantReference>
      </div>
    </main>
  );
}
