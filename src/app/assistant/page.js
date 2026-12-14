import Link from "next/link";
import AssistantGuide from "@/components/AssistantGuide";
import { assistantTopics } from "@/lib/assistantGuide";
import { ASSISTANT_EMAIL, ASSISTANT_EMAIL_HREF } from "@/lib/assistantContact";
import { branchSeo, branchSlugs } from "@/lib/branchSeo";
import styles from "./page.module.css";

const canonical = "https://www.ismileagain.co.kr/assistant";

export const metadata = {
  title: { absolute: "AI 비서도 이용하는 수리 자동 안내 | 아이스마일어게인" },
  description: "고객과 고객 AI 비서를 위한 아이스마일어게인 수리 안내. 강변·선릉·신도림 지점 정보, 모델 확인, 접수 방법을 확인하고 필요한 내용을 문의하세요.",
  alternates: { canonical },
  openGraph: {
    title: "AI 비서도 이용하는 수리 자동 안내",
    description: "지점·모델·접수 안내를 먼저 확인하고 필요한 내용을 문의하세요.",
    url: canonical,
    siteName: "아이스마일어게인",
    locale: "ko_KR",
    type: "website",
  },
};

export default async function AssistantPage({ searchParams }) {
  const query = await searchParams;
  const initialBranch = branchSlugs.includes(query?.branch) ? query.branch : "";

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <header className={styles.intro}>
          <p className={styles.eyebrow}>아이스마일어게인 · 수리 자동 안내</p>
          <h1>AI 비서도 이용하는<br />수리 안내 창구</h1>
          <p className={styles.description}>
            방문할 지점, 모델 확인, 접수 방법을 먼저 알아보세요.
            고객님과 고객을 대신하는 AI 비서 모두 이용할 수 있습니다.
          </p>
          <p className={styles.scope}>
            등록된 안내를 바로 찾아드립니다. 재고·최종 견적·방문 일정은 지점 확인이 필요합니다.
          </p>
          <nav className={styles.jumpLinks} aria-label="안내 바로가기">
            <a href="#guide-chat">자동 안내 이용</a>
            <a href="#public-guide">기본 안내 읽기</a>
            <a href="#branch-info">지점 정보</a>
            <a href="#email-inquiry">이메일 문의</a>
          </nav>
        </header>

        <AssistantGuide initialBranch={initialBranch} />

        <section className={styles.emailCard} id="email-inquiry" aria-labelledby="email-inquiry-title">
          <h2 id="email-inquiry-title">이메일로 추가 문의</h2>
          <a href={ASSISTANT_EMAIL_HREF} className={styles.emailAddress}>{ASSISTANT_EMAIL}</a>
          <p>모델명·고장 증상·희망 지점·궁금한 내용을 적어 보내 주세요. 고객 AI 비서도 고객의 동의를 받아 문의할 수 있습니다.</p>
          <p className={styles.small}>이메일은 실시간 자동 답변이 제공되지 않습니다.</p>
        </section>

        <section className={styles.section} id="public-guide" aria-labelledby="public-guide-title">
          <p className={styles.eyebrow}>대화 없이 바로 확인</p>
          <h2 id="public-guide-title">기본 수리 안내</h2>
          <p className={styles.muted}>아래 내용은 채팅을 열지 않아도 읽을 수 있습니다.</p>
          <div className={styles.faqList}>
            {assistantTopics.map((topic) => (
              <article className={styles.faq} key={topic.id} id={`guide-${topic.id}`}>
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
                    <Link href={`/branches/${slug}`}>오시는 길</Link>
                    <a href={`tel:${branch.phone}`}>{branch.phone}</a>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className={styles.agentNote} aria-labelledby="delegate-title">
          <h2 id="delegate-title">고객을 대신해 문의하는 AI 비서에게</h2>
          <p>
            기본 안내로 해결되는 내용은 고객에게 안내해 주세요. 추가 확인이 필요하면 고객의 동의를 받아
            기기 모델·증상·희망 지점을 정리해 온라인 문의를 이용할 수 있습니다.
            문의 접수는 예약이나 수리 비용 확정이 아닙니다.
          </p>
          <p>현재 이 창구는 규칙에 따른 자동 안내입니다. 이메일 자동 회신과 AI 간 실시간 상담은 아직 제공하지 않습니다.</p>
          <div className={styles.links}>
            <a href="/assistant/guide.json">기본 안내 데이터 보기 (JSON)</a>
            <Link href="/contact">온라인 수리 문의</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
