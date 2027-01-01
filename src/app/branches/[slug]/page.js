import VisitLinks from "@/components/VisitLinks";
import { alternatesFor } from "@/lib/visitGuide";
import Link from "next/link"
import { notFound } from "next/navigation"
import Image from "@/components/SiteImage"
import { supabase } from "@/lib/supabase"
import branchStyles from "./page.module.css"
import {
  getBranchCanonicalUrl,
  getBranchDisplayData,
  getBranchLocalBusinessJsonLd,
  getBranchSeo,
  getBranchSeoForRecord,
  branchSlugs,
} from "@/lib/branchSeo"
import { getOrganizationJsonLd, getWebSiteJsonLd } from "@/lib/siteSeo"
import {
  getPublicRepairCasePath,
  isPublicRepairCaseSlug,
} from "@/lib/publicRepairCases"
import {
  getGalleryCaseHref,
  getGalleryCaseSearchFilter,
  selectLatestGalleryCase,
} from "@/lib/branchGalleryCases"
import { getBranchServiceCards } from "@/lib/branchServiceCards"
import { getLegacyRepairCaseTitle } from "@/lib/legacyRepairCasePresentation"

export const revalidate = 3600

// The shops share their buildings with other businesses. Route to the shop
// itself and keep the street address as a fallback for Maps clients.
const googlePlaces = {
  seolleung: { placeId: "ChIJp9U36A-kfDUR5jN9UX4fyzo" },
  gangbyeon: { placeId: "ChIJa0Re5TylfDURDlyUy8006mg" },
}

function getGoogleDirections(seo) {
  const place = googlePlaces[seo.slug]
  if (!place) return null

  const query = new URLSearchParams({
    api: "1",
    destination: `${seo.name}, ${seo.address1} ${seo.address2}`,
    destination_place_id: place.placeId,
  })
  return `https://www.google.com/maps/dir/?${query}`
}

const branchGalleries = {
  seolleung: [
    {
      src: "/images/branches/seolleung/seolleung-entrance.jpg",
      alt: "서울 강남구 테헤란로 406 샹제리제센터 A동 406호 아이스마일어게인 선릉점 출입구",
      caption: "샹제리제센터 A동 406호 선릉점 출입구",
      linkLabel: "선릉점 최근 수리사례 보기",
      width: 1200,
      height: 900,
    },
    {
      src: "/images/branches/seolleung/seolleung-iphone-screen-repair.jpg",
      alt: "아이스마일어게인 선릉점 아이폰 파손 액정 교체 전후 비교",
      caption: "아이폰 파손 액정 교체 작업",
      caseGroup: "iphone",
      linkLabel: "최신 아이폰 수리사례 보기",
      width: 1280,
      height: 960,
    },
    {
      src: "/images/branches/seolleung/seolleung-device-repair-workbench.jpg",
      alt: "아이스마일어게인 선릉점 마이크로소프트 서피스 메인보드 분해 점검",
      caption: "서피스 메인보드 분해·점검 작업",
      caseGroup: "surface",
      linkLabel: "최신 서피스 수리사례 보기",
      width: 1280,
      height: 960,
    },
  ],
}

export function generateStaticParams() {
  return branchSlugs.map((slug) => ({ slug }))
}

function getBranchFaqs(seo) {
  return [
    ...(seo.slug === "gangbyeon" ? [{
      question: "강변역에서 아이폰 수리를 맡기려면 테크노마트 어디로 가면 되나요?",
      answer: `강변역 1번 출구 쪽 강변테크노마트로 들어오세요. 5층에서 B구역 표지판을 따라 20호를 찾으시면 됩니다. ${seo.businessHours.closed}이므로 방문 전에 영업일을 확인해 주세요.`,
    }] : []),
    ...(seo.slug === "gangbyeon" ? [{
      question: "토요일에 강변점에서 아이폰을 수리하려면 몇 시까지 가야 하나요?",
      answer: "토요일은 오전 10시부터 오후 6시까지 운영하며 공휴일은 쉽니다. 마감 전 수리 완료를 원하시면 모델명과 증상을 먼저 알려 주세요. 부품 재고와 작업 시간을 확인해 방문 가능 시간을 안내해 드립니다.",
    }] : []),
    ...(seo.slug === "seolleung" ? [{
      question: "점심시간에 선릉점에서 아이폰 액정 교체를 마칠 수 있나요?",
      answer: "선릉점은 점심시간에도 접수합니다. 아이폰 15 프로 액정 교체와 기능 확인에 약 15~30분이 걸린 사례가 있습니다. 대기 시간과 부품 재고에 따라 달라지므로 방문 전에 모델명과 돌아가셔야 하는 시간을 알려 주세요.",
    }, {
      question: "선릉역에서 수리점을 찾을 때 어느 건물로 들어가나요?",
      answer: "선릉역 1번 출구에서 도보 1분 거리인 샹제리제센터로 오세요. A동 엘리베이터를 타고 4층에서 내려 406호 입구의 아이스마일어게인 간판을 확인해 주세요.",
    }, {
      question: "강남에서 아이폰 액정 수리를 문의하려면 어디로 방문하면 되나요?",
      answer: `아이스마일어게인 선릉점은 선릉역 1번 출구에서 약 1분 거리인 ${seo.address1} ${seo.address2}에 있습니다. ${seo.businessHours.weekdays} 운영하며, 정확한 모델명과 액정 파손·터치·화면 표시 증상을 확인해 주세요. 수리비·부품 재고·작업 시간은 담당자 확인 후 안내합니다.`,
    }] : []),
    {
      question: `${seo.shortName} 방문 전에 무엇을 확인해야 하나요?`,
      answer:
        "기기 모델명과 고장 증상을 먼저 알려주세요. 액정 파손은 사진을 함께 보내주시면 부품 재고와 점검 범위를 확인하는 데 도움이 됩니다.",
    },
    {
      question: "수리 비용과 시간은 바로 알 수 있나요?",
      answer:
        "같은 모델도 손상 상태와 필요한 부품이 다를 수 있습니다. 기기 상태를 확인한 뒤 예상 비용과 소요 시간을 안내하며, 부품 재고에 따라 일정이 달라질 수 있습니다.",
    },
    {
      question: "방문이 어려우면 택배 접수도 가능한가요?",
      answer:
        "방문이 어려운 경우 전국 택배 접수를 상담할 수 있습니다. 발송 전에 기기 모델과 증상을 알려주시면 포장과 접수 방법을 안내합니다.",
    },
  ]
}

async function getRecentBranchCases(seo) {
  const { data, error } = await supabase
    .from("repair_cases")
    .select("id,slug,title,device,model,symptom,created_at")
    .in("branch", seo.dbNames)
    .not("slug", "is", null)
    .neq("slug", "")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(12)

  if (error) {
    console.error("branch recent repair cases error:", error)
    return []
  }

  return (data || [])
    .filter((item) => isPublicRepairCaseSlug(item?.slug))
    .slice(0, 3)
}

async function getLatestBranchGalleryCase(seo, group) {
  const searchFilter = getGalleryCaseSearchFilter(group)

  if (!searchFilter) return null

  const { data, error } = await supabase
    .from("repair_cases")
    .select("id,branch,slug,title,device,model,symptom,created_at")
    .in("branch", seo.dbNames)
    .not("slug", "is", null)
    .neq("slug", "")
    .or(searchFilter)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(40)

  if (error) {
    console.error(`branch ${group} gallery case error:`, error)
    return null
  }

  return selectLatestGalleryCase(data, {
    branchNames: seo.dbNames,
    group,
  })
}

function ServiceCardIcon({ type }) {
  if (type === "phone") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="7" y="2" width="10" height="20" rx="2.5" />
        <path d="M10 18.5h4" />
      </svg>
    )
  }

  if (type === "tablet") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="4" y="2" width="16" height="20" rx="2.5" />
        <path d="M11.5 18.5h1" />
      </svg>
    )
  }

  if (type === "watch") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 2h6l1 4H8l1-4Z" />
        <rect x="6.5" y="6" width="11" height="12" rx="3" />
        <path d="m8 18 1 4h6l1-4" />
      </svg>
    )
  }

  if (type === "surface") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="18" height="14" rx="2" />
        <path d="M9 21h6M12 17v4" />
      </svg>
    )
  }

  if (type === "tools") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14.5 6.5a4 4 0 0 0-5-5L12 4l-2 2-2.5-2.5a4 4 0 0 0 5 5L20 16l-4 4-7.5-7.5" />
        <path d="m5 14-3 3 5 5 3-3" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="4" width="16" height="11" rx="2" />
      <path d="M2 19h20M9 15v4M15 15v4" />
    </svg>
  )
}

export async function generateMetadata({ params }) {
  const { slug } = await params
  const seo = getBranchSeo(slug)

  if (!seo) {
    return {
      title: {
        absolute: "지점 정보를 찾을 수 없습니다 | 아이스마일어게인",
      },
      robots: {
        index: false,
        follow: false,
      },
    }
  }

  const canonicalUrl = getBranchCanonicalUrl(seo)

  return {
    title: {
      absolute: seo.title,
    },
    description: seo.description,

    alternates: {
      canonical: canonicalUrl,
      languages: alternatesFor(slug),
    },

    openGraph: {
      title: seo.title,
      description: seo.description,
      url: canonicalUrl,
      siteName: "아이스마일어게인",
      locale: "ko_KR",
      type: "website",
      images: [
        {
          url: new URL(seo.image, canonicalUrl).href,
          alt: `${seo.name} 위치 및 수리 안내`,
        },
      ],
    },

    robots: {
      index: true,
      follow: true,
    },
  }
}

export default async function BranchDetailPage({ params }) {
  const { slug } = await params
  const seo = getBranchSeo(slug)

  if (!seo) {
    notFound()
  }

  const { data: branchRows, error } = await supabase
    .from("branches")
    .select(
      "id,name,phone,address1,address2,visit_info,naver_map,map_image,is_active,sort_order",
    )

  const databaseBranch = error
    ? null
    : (branchRows || []).find(
        (branch) => getBranchSeoForRecord(branch)?.slug === seo.slug,
      )

  // An explicitly disabled branch remains unavailable. A missing row or a
  // transient database error must not turn a verified, static branch URL into
  // a temporary 404 that search engines could deindex.
  if (!error && databaseBranch?.is_active === false) {
    notFound()
  }

  const branch = getBranchDisplayData(seo, databaseBranch)
  const canonicalUrl = getBranchCanonicalUrl(seo)
  const branchFaqs = getBranchFaqs(seo)
  const recentCases = await getRecentBranchCases(seo)
  const branchGallery = branchGalleries[seo.slug] || []
  const serviceCards = getBranchServiceCards(seo.slug)
  const galleryCaseGroups = Array.from(
    new Set(branchGallery.map((photo) => photo.caseGroup).filter(Boolean)),
  )
  const galleryCaseEntries = await Promise.all(
    galleryCaseGroups.map(async (group) => [
      group,
      await getLatestBranchGalleryCase(seo, group),
    ]),
  )
  const latestGalleryCases = Object.fromEntries(galleryCaseEntries)
  const contactHref = `/contact?branch=${encodeURIComponent(seo.slug)}`
  const iphoneContactHref =
    seo.slug === "seolleung" || seo.slug === "gangbyeon"
      ? `${contactHref}&device=iphone`
      : null
  const googleMap = seo.googleMap
  const googleDirections = getGoogleDirections(seo)
  const quickMenuItems = [
    {
      key: "services",
      href: "#branch-services",
      eyebrow: "기기별 안내",
      title: "수리 가능 품목",
      description: `${serviceCards.length}개 품목 바로 보기`,
    },
    {
      key: "cases",
      href:
        recentCases.length > 0 ? "#branch-recent-cases" : "/repair-cases",
      eyebrow: "실제 작업",
      title: "최근 수리사례",
      description: "최근 등록 사례 확인하기",
    },
    {
      key: "visit",
      href: "#branch-visit",
      eyebrow: "오시는 길",
      title: "방문 안내",
      description: "인근 지역·방문 경로 보기",
    },
    {
      key: "contact",
      href: contactHref,
      eyebrow: "빠른 상담",
      title: "온라인 문의",
      description: seo.talkUrl ? "모델명과 증상 입력하기" : "모델·증상 사진으로 문의",
    },
  ]
  const seolleungIpadContactHref =
    seo.slug === "seolleung"
      ? "/contact?branch=seolleung&device=ipad"
      : null

  const branchLocalBusinessJsonLd = getBranchLocalBusinessJsonLd(seo)

  if (branchGallery.length > 0) {
    branchLocalBusinessJsonLd.image = [
      branchLocalBusinessJsonLd.image,
      ...branchGallery.map((photo) => new URL(photo.src, canonicalUrl).href),
    ]
  }

  const localBusinessJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      getWebSiteJsonLd(),
      getOrganizationJsonLd(),
      branchLocalBusinessJsonLd,
    ],
  }

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "홈",
        item: "https://www.ismileagain.co.kr",
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "지점안내",
        item: "https://www.ismileagain.co.kr/branches",
      },
      {
        "@type": "ListItem",
        position: 3,
        name: seo.shortName,
        item: canonicalUrl,
      },
    ],
  }

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${canonicalUrl}#faq`,
    mainEntity: branchFaqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  }

  return (
    <main style={styles.page}>
      <VisitLinks branch={slug} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(localBusinessJsonLd).replace(
            /</g,
            "\\u003c"
          ),
        }}
      />

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c"),
        }}
      />

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbJsonLd).replace(
            /</g,
            "\\u003c"
          ),
        }}
      />

      <section style={styles.hero}>
        <p style={styles.breadcrumb}>
          <Link href="/" style={styles.breadcrumbLink}>
            홈
          </Link>
          {" > "}
          <Link href="/branches" style={styles.breadcrumbLink}>
            지점안내
          </Link>
          {" > "}
          {seo.shortName}
        </p>

        <h1 className="branch-detail-title" style={styles.title}>
  {seo.h1 || "아이스마일어게인"}{" · "}
  <br className="seo-mobile-title-break" aria-hidden="true" />
  <span className="seo-mobile-title-line">{seo.shortName}</span>
</h1>
        <p style={styles.subtitle}>{seo.description}</p>

        {googleDirections && iphoneContactHref && (
          <nav
            aria-label={`${seo.shortName} 길찾기와 아이폰 수리 사례`}
            style={{ ...styles.buttons, justifyContent: "center" }}
          >
            <a
              href={googleDirections}
              target="_blank"
              rel="noreferrer"
              style={styles.serviceHubLink}
            >
              {seo.shortName} 길찾기
            </a>
            {seo.slug === "seolleung" && (
              <a href="#branch-iphone-cases" style={styles.serviceHubLink}>
                수리비와 소요 시간
              </a>
            )}
            <a href={seo.slug === "seolleung" ? "#seolleung-iphone-examples" : "#branch-iphone-cases"} style={styles.serviceHubLink}>
              아이폰 수리 사례
            </a>
          </nav>
        )}
      </section>

      <section style={styles.content}>
        <article className="branch-card" style={styles.card}>
        <div className="branch-detail-map-box" style={styles.mapBox}>
            {branch.map_image ? (
              // Map URLs can be replaced in admin and have mixed dimensions.
              // eslint-disable-next-line @next/next/no-img-element
              <img
              className="branch-detail-map-image"
              src={branch.map_image}
              alt={`${seo.name} 위치 약도`}
              style={styles.mapImage}
            />
            ) : (
              <div style={styles.noImage}>지점 약도 준비 중</div>
            )}
          </div>

          <div style={styles.info}>
            <h2 style={styles.sectionTitle}>지점 위치 및 연락처</h2>

            <div style={styles.infoRow}>
              <strong>주소</strong>
              <p>
                {branch.address1}
                <br />
                {branch.address2}
              </p>
            </div>

            <div style={styles.infoRow}>
              <strong>전화번호</strong>
              <p>
                <a href={`tel:${branch.phone}`} style={styles.phone}>
                  {branch.phone}
                </a>
              </p>
            </div>

            <div style={styles.infoRow}>
              <strong>방문안내</strong>
              <p>{branch.visit_info}</p>
              {seo.slug === "seolleung" && (
                <a href="#branch-gallery" style={styles.inlineLink}>
                  샹제리제센터 A동 4층 406호 출입구 사진 보기
                </a>
              )}
              {seo.slug === "gangbyeon" && (
                <p>5층에서 B구역 표지판을 따라 20호로 오세요.</p>
              )}
            </div>

            {branch.business_hours && (
              <div style={styles.infoRow}>
                <strong>영업시간</strong>
                <p>
                  {branch.business_hours.weekdays}
                  <br />
                  {branch.business_hours.closed}
                  <br />
                  {branch.business_hours.breakTime}
                </p>
              </div>
            )}

            {branch.parking_info && (
              <div style={styles.infoRow}>
                <strong>주차안내</strong>
                <p>{branch.parking_info}</p>
              </div>
            )}

            <div className="branch-buttons" style={styles.buttons}>
              {branch.naver_map && (
                <a
                  href={branch.naver_map}
                  target="_blank"
                  rel="noreferrer"
                  style={styles.primaryButton}
                >
                  네이버지도 보기
                </a>
              )}

              {seo.talkUrl && (
                <a
                  href={seo.talkUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={styles.secondaryButton}
                >
                  네이버톡톡 사진 문의
                </a>
              )}

              <Link href={iphoneContactHref || contactHref} style={styles.secondaryButton}>
                {iphoneContactHref ? "아이폰 수리 문의" : "온라인 문의"}
              </Link>

              {seolleungIpadContactHref && (
                <Link
                  href={seolleungIpadContactHref}
                  style={styles.secondaryButton}
                >
                  아이패드 수리 문의
                </Link>
              )}
            </div>
          </div>
        </article>

        {iphoneContactHref && (
          <article
            id="branch-iphone-cases"
            className={branchStyles.anchorSection}
            style={seo.slug === "seolleung"
              ? { ...styles.textCard, padding: "clamp(16px, 5vw, 32px)" }
              : styles.textCard}
          >
            {seo.slug === "seolleung" ? (
              <>
                <h2 style={styles.sectionTitle}>강남 아이폰 수리 상담 전 확인할 점</h2>
                <div className={branchStyles.iphoneComparison}>
                  <div>
                    <h3 id="seolleung-price-title" style={styles.areaTitle}>선릉점 아이폰 수리비</h3>
                    <table className={branchStyles.priceList} aria-labelledby="seolleung-price-title">
                      <thead>
                        <tr><th scope="col">기종과 수리 항목</th><th scope="col">예상 비용</th></tr>
                      </thead>
                      <tbody>
                        <tr><th scope="row">아이폰 16·16 프로 <span>액정 수리</span></th><td>15만~37만 원</td></tr>
                        <tr><th scope="row">아이폰 15·15 프로 <span>배터리 교체</span></th><td>5만~7만 5천 원</td></tr>
                        <tr><th scope="row">아이폰 14·14 프로 <span>액정 수리</span></th><td>14만~28만 원</td></tr>
                        <tr><th scope="row">아이폰 8~11 <span>액정 수리</span></th><td>4만~23만 원</td></tr>
                      </tbody>
                    </table>
                    <p className={branchStyles.comparisonNote}>
                      <a href={seo.naverMap} target="_blank" rel="noreferrer" style={styles.inlineLink}>선릉점 네이버 플레이스 가격표</a>
                      {" "}(2027년 1월 1일 기준)에서 발췌한 금액입니다.
                      모델과 파손 상태에 따라 달라지며, 아이폰 17·17 프로 액정은 개별 문의해 주세요.
                    </p>
                  </div>
                  <div>
                    <h3 id="seolleung-iphone-examples" className={branchStyles.anchorSection} style={styles.areaTitle}>
                      선릉점 아이폰 수리 사례와 실제 작업 시간
                    </h3>
                    <ul className={branchStyles.timedCases}>
                      <li>
                        <Link href="/repair-cases/iphone-15-pro-screen-damage-replacement-2" prefetch={false}>
                          <strong>아이폰 15 프로 액정 교체</strong>
                          <b>약 15~30분</b>
                          <span>화면이 켜지지 않아 액정을 교체하고 화면 표시와 터치 반응을 확인했습니다.</span>
                        </Link>
                      </li>
                      <li>
                        <Link href="/repair-cases/iphone-14-pro-battery-drain-replacement" prefetch={false}>
                          <strong>아이폰 14 프로 배터리 교체</strong>
                          <b>약 20분</b>
                          <span>충전 후 잔량이 빠르게 줄어 배터리를 교체하고 충전과 전원, 화면, 터치를 점검했습니다.</span>
                        </Link>
                      </li>
                      <li>
                        <Link href="/repair-cases/iphone-15-screen-water-damage-no-display-repair" prefetch={false}>
                          <strong>아이폰 15 침수 수리</strong>
                          <b>약 90분</b>
                          <span>세척과 건조를 거쳐 액정을 교체하고 커넥터를 보수한 뒤 기능을 검사했습니다.</span>
                        </Link>
                      </li>
                    </ul>
                    <p className={branchStyles.comparisonNote}>
                      각 사례를 누르면 작업 사진과 점검 과정을 볼 수 있습니다.
                      표시한 시간은 해당 기기의 작업 기록입니다. 손상 상태와 부품 재고, 대기 인원에 따라 완료 시간은 달라집니다.
                    </p>
                  </div>
                </div>
                <h3 style={{ ...styles.areaTitle, marginTop: "16px" }}>
                  액정 수리와 배터리 교체 비용은 어떻게 정해지나요?
                </h3>
                <p style={styles.areaText}>
                  <strong>액정 수리</strong>는 모델과 화면 손상 범위에 따라 견적이 달라집니다.
                  아이폰 17 프로 액정 수리를 문의하실 때는 유리만 깨졌는지,
                  화면에 줄이 생겼는지, 터치가 끊기는지도 알려 주세요.
                  화면이 켜진 상태의 사진이 있으면 점검 범위를 좁힐 수 있습니다.
                </p>
                <p style={styles.areaText}>
                  <strong>배터리 교체</strong>는 충전 후 사용 시간이 짧아진 경우와
                  케이블을 연결해도 충전 표시가 뜨지 않는 경우를 구분해 주세요.
                  충전이 되지 않으면 배터리 교체를 결정하기 전에 충전 단자도 확인합니다.
                </p>
                <p style={styles.areaNotice}>
                  선릉점에 모델명과 증상, 방문 희망 시간을 보내 주시면 예상 비용과
                  부품 재고, 당일 수리 가능 여부를 안내해 드립니다.
                  정확한 견적은 기기 점검 후 확인할 수 있습니다.
                </p>
                <div style={styles.buttons}>
                  <Link href={iphoneContactHref} style={styles.serviceHubLink}>
                    선릉점 아이폰 견적 문의
                  </Link>
                  <Link href="/repair-services/iphone" prefetch={false} style={styles.serviceHubLink}>
                    증상별 점검 절차
                  </Link>
                </div>
                <h3 style={{ ...styles.areaTitle, marginTop: "24px" }}>증상별 아이폰 수리 사례</h3>
                <ul className={branchStyles.iphoneExamples}>
                  <li>
                    <Link
                      href="/repair-cases/iphone-15-pro-screen-touch-issue-replacement"
                      prefetch={false}
                      className={branchStyles.caseLink}
                    >
                      <strong>터치 불량 · 아이폰 15 프로</strong>
                      <span>화면이 떨리고 터치가 끊겨 액정을 교체했습니다.</span>
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/repair-cases/iphone-12-mini-battery-replacement"
                      prefetch={false}
                      className={branchStyles.caseLink}
                    >
                      <strong>배터리 · 아이폰 12 미니</strong>
                      <span>충전 잔량이 남아 있는데도 전원이 꺼져 배터리를 교체했습니다.</span>
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/repair-cases/iphone-15-pro-back-glass-damage-replacement-2"
                      prefetch={false}
                      className={branchStyles.caseLink}
                    >
                      <strong>후면 유리 · 아이폰 15 프로</strong>
                      <span>떨어뜨려 깨진 뒷유리를 교체하고 무선 충전을 확인했습니다.</span>
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/repair-cases/iphone-13-pro-camera-lens"
                      prefetch={false}
                      className={branchStyles.caseLink}
                    >
                      <strong>카메라 · 아이폰 13 프로</strong>
                      <span>후면 카메라의 깨진 렌즈 유리를 교체하고 초점과 줌을 확인했습니다.</span>
                    </Link>
                  </li>
                </ul>
                <details style={{ marginTop: "16px" }}>
                  <summary style={{ cursor: "pointer", fontWeight: 700 }}>
                    선릉점 액정·배터리 수리 사례 4건 더 보기
                  </summary>
                  <ul style={styles.serviceList}>
                    <li>
                      <Link href="/repair-cases/iphone-screen-damage-replacement" prefetch={false} style={styles.inlineLink}>
                        삼성동에서 맡긴 아이폰 XS 액정 파손
                      </Link>
                    </li>
                    <li>
                      <Link href="/repair-cases/iphone-13-pro-screen-repair" prefetch={false} style={styles.inlineLink}>
                        아이폰 13 프로 화면 전체가 하얗게 변한 경우
                      </Link>
                    </li>
                    <li>
                      <Link href="/repair-cases/iphone-14-battery-replacement-2" prefetch={false} style={styles.inlineLink}>
                        추울 때 아이폰 14 배터리 잔량이 급격히 줄어든 경우
                      </Link>
                    </li>
                    <li>
                      <Link href="/repair-cases/iphone-battery-repair-replacement" prefetch={false} style={styles.inlineLink}>
                        아이폰 14 프로 속도 저하와 반복 재부팅
                      </Link>
                    </li>
                  </ul>
                </details>
              </>
            ) : (
              <>
                <h2 style={styles.sectionTitle}>광진구 아이폰 수리 사례와 강변점 상담 안내</h2>
                <p style={styles.areaText}>
                  광진구 구의동과 광장동, 건대에서 강변점에 맡겨 주신 아이폰 수리 기록입니다.
                  액정이 깨졌다면 화면 색이 변했는지, 터치가 끊기는 곳이 있는지 확인해 주세요.
                  배터리 문의는 성능 최대치와 갑자기 꺼지는 증상이 있는지 알려 주시면 됩니다.
                </p>
                <ul className={branchStyles.iphoneExamples}>
                  <li>
                    <a
                      href="https://ismileagain-gangbyeon.co.kr/repair-cases/iphone-16-display-touch-2/"
                      className={branchStyles.caseLink}
                    >
                      <strong>구의동 · 아이폰 16 액정</strong>
                      <span>깨진 액정을 교체한 뒤 화면과 터치, 충전 상태를 확인했습니다. 작업에는 약 30분이 걸렸습니다.</span>
                    </a>
                  </li>
                  <li>
                    <Link
                      href="/repair-cases/iphone-16-battery-replacement"
                      prefetch={false}
                      className={branchStyles.caseLink}
                    >
                      <strong>구의동 · 아이폰 16 배터리</strong>
                      <span>배터리 성능이 77%로 떨어지고 서비스 메시지가 표시된 사례입니다.</span>
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/repair-cases/iphone-15-pro-max-screen-damage-replacement-2"
                      prefetch={false}
                      className={branchStyles.caseLink}
                    >
                      <strong>광장동 · 아이폰 15 프로 맥스 액정</strong>
                      <span>기기를 떨어뜨린 뒤 검은 멍이 번지고 화면이 하얗게 변했습니다.</span>
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/repair-cases/iphone-15-pro-back-glass-damage-repair"
                      prefetch={false}
                      className={branchStyles.caseLink}
                    >
                      <strong>광장동 · 아이폰 15 프로 후면 유리</strong>
                      <span>깨진 후면 유리를 교체한 과정과 수리 후 상태를 사진으로 확인하세요.</span>
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/repair-cases/iphone-14-pro-battery-replacement"
                      prefetch={false}
                      className={branchStyles.caseLink}
                    >
                      <strong>건대 · 아이폰 14 프로 배터리</strong>
                      <span>성능 최대치가 73%로 떨어져 배터리를 교체했습니다.</span>
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/repair-cases/iphone-16-pro-screen-damage-replacement-2"
                      prefetch={false}
                      className={branchStyles.caseLink}
                    >
                      <strong>아이폰 16 프로 · 세로줄</strong>
                      <span>액정 파손 후 화면에 세로줄이 생겨 액정을 교체했습니다.</span>
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/repair-cases/iphone-13-battery-swelling-boot-issue-repair"
                      prefetch={false}
                      className={branchStyles.caseLink}
                    >
                      <strong>아이폰 13 · 부팅 불량</strong>
                      <span>애플 로고가 나타난 뒤 전원이 꺼져 팽창한 배터리를 교체했습니다.</span>
                    </Link>
                  </li>
                </ul>
              </>
            )}
            <p style={styles.areaNotice}>
              {seo.slug === "seolleung"
                ? "모델명과 증상을 알려 주세요. 파손 사진이 있으면 함께 보내 주세요. 방문 전에 부품 재고와 예상 비용, 당일 수리 가능 여부를 안내해 드립니다. 수리 후 보증 범위와 기간은 작업 항목별로 문의해 주세요."
                : `${seo.shortName}에 모델명과 증상을 보내 주시면 방문 전 부품 재고와 예상 비용, 작업 시간을 확인해 드립니다.`}
            </p>
            <div style={styles.buttons}>
              <Link href={iphoneContactHref} style={styles.primaryButton}>
                {seo.shortName} 아이폰 수리 문의
              </Link>
            </div>
          </article>
        )}

        <article
          className={branchStyles.quickMenuSection}
          style={styles.textCard}
        >
          <header className={branchStyles.quickMenuHeader}>
            <div>
              <p className={branchStyles.quickMenuEyebrow}>
                필요한 정보로 바로 이동
              </p>
              <h2 className={branchStyles.quickMenuTitle}>
                {seo.shortName} 빠른 메뉴
              </h2>
            </div>
            <p className={branchStyles.quickMenuDescription}>
              방문 전에 수리 품목과 실제 사례를 확인하고 바로 문의할 수
              있습니다.
            </p>
          </header>

          <nav
            aria-label={`${seo.shortName} 페이지 바로가기`}
            className={branchStyles.quickMenuGrid}
          >
            {quickMenuItems.map((item, index) => (
              <Link
                key={item.key}
                href={item.href}
                className={branchStyles.quickMenuItem}
              >
                <span className={branchStyles.quickMenuNumber}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className={branchStyles.quickMenuEyebrowText}>
                  {item.eyebrow}
                </span>
                <strong className={branchStyles.quickMenuItemTitle}>
                  {item.title}
                </strong>
                <span className={branchStyles.quickMenuItemDescription}>
                  {item.description}
                </span>
                <span className={branchStyles.quickMenuArrow} aria-hidden="true">
                  →
                </span>
              </Link>
            ))}
          </nav>
        </article>

        {branchGallery.length > 0 && (
          <article
            id="branch-gallery"
            className={branchStyles.anchorSection}
            style={styles.textCard}
          >
            <h2 style={styles.sectionTitle}>{seo.shortName} 매장·수리 현장</h2>
            <p style={styles.paragraph}>
              실제 방문 위치와 매장에서 진행하는 기기 분해·점검 환경을
              사진으로 확인해 보세요.
            </p>

            <div className="branch-gallery" style={styles.galleryGrid}>
              {branchGallery.map((photo) => {
                const href = photo.caseGroup
                  ? getGalleryCaseHref(
                      latestGalleryCases[photo.caseGroup],
                      photo.caseGroup,
                    )
                  : recentCases.length > 0
                    ? "#branch-recent-cases"
                    : "/repair-cases"

                return (
                  <Link
                    key={photo.src}
                    href={href}
                    className={branchStyles.galleryLink}
                    aria-label={`${photo.caption} - ${photo.linkLabel}`}
                  >
                    <figure style={styles.galleryItem}>
                      <Image
                        src={photo.src}
                        alt={photo.alt}
                        width={photo.width}
                        height={photo.height}
                        sizes="(max-width: 760px) 100vw, 33vw"
                        style={styles.galleryImage}
                      />
                      <figcaption
                        className={branchStyles.galleryCaption}
                        style={styles.galleryCaption}
                      >
                        <span className={branchStyles.galleryCaptionText}>
                          {photo.caption}
                        </span>
                        <span className={branchStyles.galleryCta}>
                          {photo.linkLabel} →
                        </span>
                      </figcaption>
                    </figure>
                  </Link>
                )
              })}
            </div>
          </article>
        )}

        <article
          id="branch-services"
          className={branchStyles.anchorSection}
          style={styles.textCard}
        >
          <header className={branchStyles.serviceHeader}>
            <div>
              <p className={branchStyles.serviceEyebrow}>
                {seo.serviceAreaLabel} · {seo.shortName}
              </p>
              <h2 className={branchStyles.serviceTitle}>
                {seo.shortName} 수리 가능 품목
              </h2>
            </div>
            <span className={branchStyles.serviceLocation}>
              {branch.address2}
            </span>
          </header>

          <p className={branchStyles.serviceIntro}>{seo.intro}</p>

          <nav
            aria-label={`${seo.shortName} 기기별 수리 안내`}
            className={branchStyles.serviceGrid}
            data-count={serviceCards.length}
          >
            {serviceCards.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                className={branchStyles.serviceCard}
                aria-label={`${seo.shortName} ${item.title} 안내 보기`}
              >
                <span className={branchStyles.serviceIcon}>
                  <ServiceCardIcon type={item.icon} />
                </span>
                <h3 className={branchStyles.serviceCardTitle}>{item.title}</h3>
                <p className={branchStyles.serviceParts}>
                  {item.parts.join(" · ")}
                </p>
                <span className={branchStyles.serviceLink}>
                  수리 안내 보기 →
                </span>
              </Link>
            ))}
          </nav>

          <p style={styles.independentNotice}>
            아이스마일어게인은 제조사가 직접 운영하거나 공인한 공식 서비스센터가
            아닌 독립 스마트기기 전문 수리센터입니다.
          </p>
        </article>

        <article
          id="branch-visit"
          className={branchStyles.anchorSection}
          style={styles.textCard}
        >
          <h2 style={styles.sectionTitle}>인근 지역 방문 안내</h2>
          {googleDirections && (
            <p style={{ ...styles.buttons, marginTop: 0, marginBottom: "16px" }}>
              {googleMap && (
                <a
                  href={googleMap}
                  target="_blank"
                  rel="noreferrer"
                  style={styles.serviceHubLink}
                >
                  구글 지도에서 {seo.alternateName || seo.shortName} 보기
                </a>
              )}
              {seo.googleDirections && (
                <a
                  href={seo.googleDirections}
                  target="_blank"
                  rel="noreferrer"
                  style={styles.serviceHubLink}
                >
                  샹제리제센터 건물 길찾기
                </a>
              )}
            </p>
          )}

          {seo.visitAreas ? (
            <div style={styles.areaGrid}>
              {seo.visitAreas.map((area) => (
                <section key={area.name} style={styles.areaItem}>
                  <h3 style={styles.areaTitle}>{area.name} 방문 안내</h3>
                  <p style={styles.areaText}>{area.description}</p>
                </section>
              ))}
            </div>
          ) : (
            <p style={styles.paragraph}>
              {seo.nearbyAreas.join(", ")} 등 인근 지역에서도 방문하실 수
              있습니다.
            </p>
          )}

          <p style={styles.areaNotice}>
            제품의 증상과 부품 재고에 따라 수리 시간은 달라질 수 있으므로
            방문 전에 전화 또는 온라인 문의로 확인해 주세요.
          </p>

          <Link href="/repair-cases" style={styles.caseButton}>
            최근 수리사례 확인하기
          </Link>
          {seo.slug === "gangbyeon" && (
            <p style={styles.areaNotice}>
              위 안내는 강변점까지의 방문 경로입니다. 출발 전에는 휴무일과
              필요한 부품 재고를 확인해 주세요. 매장별 점검 내용과 비용은
              기기 상태에 따라 달라집니다.
            </p>
          )}
        </article>

        <article style={styles.textCard}>
          <h2 style={styles.sectionTitle}>사진으로 보는 수리 기록과 점검 가이드</h2>
          <p style={styles.paragraph}>
            실제 수리 기록과 증상별 확인사항을 블로그에서 살펴보세요.
            글 속 기기와 같은 증상이어도 원인은 다를 수 있으므로,
            방문하실 지점에 모델명과 현재 증상을 알려주세요.
          </p>
          <nav aria-label="수리 블로그와 지점 상담" style={styles.serviceHubLinks}>
            <a href="https://notion38862.tistory.com/" style={styles.serviceHubLink}>
              사진과 함께 보는 수리 기록
            </a>
            <a href="https://repaircheck-note.tistory.com/" style={styles.serviceHubLink}>
              고장 증상별 수리 전 점검 가이드
            </a>
            <Link href={contactHref} style={styles.serviceHubLink}>
              {seo.shortName}에 내 기기 증상 문의하기
            </Link>
          </nav>
        </article>

        {recentCases.length > 0 && (
          <article
            id="branch-recent-cases"
            className={branchStyles.anchorSection}
            style={styles.textCard}
          >
            <h2 style={styles.sectionTitle}>{seo.shortName} 최근 수리사례</h2>
            <p style={styles.paragraph}>
              실제 접수된 기기의 증상과 점검·수리 내용을 확인해 보세요.
            </p>

            <div style={styles.caseGrid}>
              {recentCases.map((item) => {
                const casePath = getPublicRepairCasePath(item.slug)
                const displayTitle =
                  getLegacyRepairCaseTitle(item.slug, item.title) || item.title

                return (
                  <Link key={item.id} href={casePath} style={styles.caseItem}>
                    <span style={styles.caseMeta}>
                      {[item.device, item.model].filter(Boolean).join(" · ") ||
                        seo.shortName}
                    </span>
                    <strong style={styles.caseTitle}>{displayTitle}</strong>
                    {item.symptom && (
                      <span style={styles.caseSymptom}>증상: {item.symptom}</span>
                    )}
                  </Link>
                )
              })}
            </div>
          </article>
        )}

        <article style={styles.textCard}>
          <h2 style={styles.sectionTitle}>방문·택배 접수 전 확인사항</h2>

          <div style={styles.checkGrid}>
            <section style={styles.checkItem}>
              <h3 style={styles.checkTitle}>1. 정확한 모델명</h3>
              <p style={styles.checkText}>
                설정 화면 또는 제품 뒷면의 모델명을 확인하면 호환 부품과
                재고를 더 정확하게 안내할 수 있습니다.
              </p>
            </section>

            <section style={styles.checkItem}>
              <h3 style={styles.checkTitle}>2. 증상과 파손 사진</h3>
              <p style={styles.checkText}>
                {seo.talkUrl ? (
                  <>
                    온라인 문의에는 모델명과 증상을 적어 주세요. 파손 사진은{" "}
                    <a href={seo.talkUrl} target="_blank" rel="noreferrer" style={styles.inlineLink}>
                      네이버톡톡
                    </a>
                    으로 방문할 지점명({seo.shortName})과 함께 보내 주세요.
                  </>
                ) : (
                  <>
                    화면, 배터리, 충전, 전원 등 불편한 증상과 파손 사진을 함께
                    보내주시면 필요한 점검 범위를 정하는 데 도움이 됩니다.
                  </>
                )}
              </p>
            </section>

            <section style={styles.checkItem}>
              <h3 style={styles.checkTitle}>3. 재고·일정 확인</h3>
              <p style={styles.checkText}>
                부품 재고와 기기 상태에 따라 비용과 시간이 달라질 수 있으므로
                방문 또는 발송 전에 상담해 주세요.
              </p>
            </section>
          </div>

          <div style={styles.buttons}>
            <a href={`tel:${branch.phone}`} style={styles.primaryButton}>
              {seo.shortName} 전화 상담
            </a>
            <Link href={contactHref} style={styles.secondaryButton}>
              {seo.talkUrl ? "온라인 증상 문의" : "사진·증상 온라인 문의"}
            </Link>
            <Link href={`/assistant?entry=branch&branch=${seo.slug}#agent-inquiry`} style={styles.secondaryButton}>
              AI Desk 기본 수리 안내
            </Link>
          </div>
        </article>

        <article style={styles.textCard}>
          <h2 style={styles.sectionTitle}>{seo.shortName} 자주 묻는 질문</h2>

          <div style={styles.faqList}>
            {branchFaqs.map((faq) => (
              <section key={faq.question} style={styles.faqItem}>
                <h3 style={styles.faqQuestion}>{faq.question}</h3>
                <p style={styles.faqAnswer}>{faq.answer}</p>
              </section>
            ))}
          </div>
        </article>
      </section>
    </main>
  )
}

const styles = {
    page: {
        backgroundColor: "#f4f8fc",
        minHeight: "100vh",
        padding: "140px 24px 80px",
        color: "#111827",
      },

  hero: {
    maxWidth: "1180px",
    margin: "0 auto 34px",
    textAlign: "center",
  },

  breadcrumb: {
    fontSize: "14px",
    color: "#64748b",
    marginBottom: "12px",
  },

  breadcrumbLink: {
    color: "#64748b",
    textDecoration: "none",
  },

  title: {
    fontSize: "42px",
    fontWeight: 900,
    margin: 0,
  },

  subtitle: {
    maxWidth: "760px",
    margin: "14px auto 0",
    fontSize: "17px",
    color: "#475569",
    lineHeight: 1.8,
  },

  content: {
    maxWidth: "1180px",
    margin: "0 auto",
    display: "grid",
    gap: "28px",
  },

  galleryGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
    gap: "16px",
  },

  galleryItem: {
    margin: 0,
    overflow: "hidden",
    border: "1px solid #e2e8f0",
    borderRadius: "18px",
    backgroundColor: "#f8fafc",
  },

  galleryImage: {
    display: "block",
    width: "100%",
    height: "260px",
    objectFit: "cover",
  },

  galleryCaption: {
    padding: "12px 14px",
    color: "#475569",
    fontSize: "14px",
    lineHeight: 1.6,
  },

  card: {
    display: "grid",
    gridTemplateColumns: "1.2fr 0.8fr",
    gap: "28px",
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: "28px",
    padding: "28px",
    boxShadow: "0 18px 45px rgba(15,23,42,0.08)",
  },

  mapBox: {
    borderRadius: "22px",
    overflow: "hidden",
    border: "1px solid #e5e7eb",
    backgroundColor: "#f8fafc",
    minHeight: "320px",
  },

  mapImage: {
    width: "100%",
    height: "100%",
    display: "block",
    objectFit: "cover",
  },

  noImage: {
    minHeight: "320px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#64748b",
  },

  info: {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
  },

  sectionTitle: {
    fontSize: "28px",
    fontWeight: 900,
    margin: "0 0 22px",
  },

  infoRow: {
    marginBottom: "18px",
    fontSize: "16px",
    lineHeight: 1.7,
  },

  phone: {
    color: "#1d4ed8",
    fontWeight: 900,
    textDecoration: "none",
    fontSize: "22px",
  },

  buttons: {
    display: "flex",
    gap: "10px",
    marginTop: "10px",
    flexWrap: "wrap",
  },

  primaryButton: {
    backgroundColor: "#1d4ed8",
    color: "#ffffff",
    padding: "13px 18px",
    borderRadius: "12px",
    textDecoration: "none",
    fontWeight: 800,
  },

  secondaryButton: {
    backgroundColor: "#ffffff",
    color: "#1d4ed8",
    padding: "13px 18px",
    borderRadius: "12px",
    textDecoration: "none",
    fontWeight: 800,
    border: "1px solid #bfdbfe",
  },

  textCard: {
    backgroundColor: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: "24px",
    padding: "32px",
    boxShadow: "0 12px 35px rgba(15,23,42,0.06)",
  },

  paragraph: {
    margin: 0,
    color: "#475569",
    fontSize: "17px",
    lineHeight: 1.9,
  },

  serviceList: {
    margin: "16px 0 0",
    paddingLeft: "22px",
    display: "grid",
    gap: "12px",
    lineHeight: 1.65,
    wordBreak: "keep-all",
    overflowWrap: "anywhere",
  },

  serviceItem: {
    color: "#1f2937",
    fontSize: "16px",
    lineHeight: 1.7,
  },

  serviceHubLinks: {
    display: "flex",
    flexWrap: "wrap",
    gap: "10px",
    marginTop: "24px",
  },

  inlineLink: {
    color: "#1d4ed8",
    textDecoration: "underline",
    textUnderlineOffset: "3px",
  },

  serviceHubLink: {
    display: "inline-block",
    padding: "10px 14px",
    border: "1px solid #bfdbfe",
    borderRadius: "999px",
    color: "#1d4ed8",
    backgroundColor: "#eff6ff",
    textDecoration: "none",
    fontWeight: 800,
  },

  independentNotice: {
    margin: "24px 0 0",
    padding: "14px 16px",
    borderRadius: "14px",
    backgroundColor: "#f8fafc",
    color: "#475569",
    fontSize: "14px",
    lineHeight: 1.7,
  },

  caseButton: {
    display: "inline-block",
    marginTop: "24px",
    backgroundColor: "#0f172a",
    color: "#ffffff",
    padding: "13px 18px",
    borderRadius: "12px",
    textDecoration: "none",
    fontWeight: 800,
  },

  areaGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
    gap: "14px",
  },

  areaItem: {
    padding: "20px",
    border: "1px solid #dbeafe",
    borderRadius: "16px",
    backgroundColor: "#f8fbff",
  },

  areaTitle: {
    margin: "0 0 9px",
    fontSize: "18px",
    color: "#1e3a8a",
  },

  areaText: {
    margin: 0,
    color: "#475569",
    fontSize: "15px",
    lineHeight: 1.75,
  },

  areaNotice: {
    margin: "20px 0 0",
    color: "#475569",
    fontSize: "15px",
    lineHeight: 1.75,
  },

  caseGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
    gap: "14px",
    marginTop: "22px",
  },

  caseItem: {
    display: "flex",
    flexDirection: "column",
    gap: "9px",
    padding: "20px",
    border: "1px solid #e2e8f0",
    borderRadius: "16px",
    color: "#111827",
    textDecoration: "none",
    backgroundColor: "#ffffff",
  },

  caseMeta: {
    color: "#1d4ed8",
    fontSize: "14px",
    fontWeight: 800,
  },

  caseTitle: {
    fontSize: "18px",
    lineHeight: 1.5,
  },

  caseSymptom: {
    color: "#64748b",
    fontSize: "14px",
    lineHeight: 1.6,
  },

  checkGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: "14px",
    marginBottom: "24px",
  },

  checkItem: {
    border: "1px solid #dbeafe",
    borderRadius: "16px",
    backgroundColor: "#f8fbff",
    padding: "20px",
  },

  checkTitle: {
    margin: "0 0 10px",
    fontSize: "18px",
    color: "#1e3a8a",
  },

  checkText: {
    margin: 0,
    color: "#475569",
    fontSize: "15px",
    lineHeight: 1.75,
  },

  faqList: {
    display: "grid",
    gap: "14px",
  },

  faqItem: {
    borderTop: "1px solid #e2e8f0",
    paddingTop: "18px",
  },

  faqQuestion: {
    margin: "0 0 8px",
    fontSize: "18px",
    color: "#111827",
  },

  faqAnswer: {
    margin: 0,
    color: "#475569",
    fontSize: "16px",
    lineHeight: 1.8,
  },
}
