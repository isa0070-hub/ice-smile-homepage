import Link from "next/link"
import { supabase } from "@/lib/supabase"
import {
  branchSeo,
  getBranchDisplayData,
  getBranchLocalBusinessJsonLd,
  getBranchSeoForRecord,
} from "@/lib/branchSeo"
import { getOrganizationJsonLd, getWebSiteJsonLd } from "@/lib/siteSeo"

export const revalidate = 3600

export const metadata = {
  title: {
    absolute:
      "강변·선릉·신도림 아이폰·아이패드 수리센터 | 지점안내",
  },

  description:
    "강변·선릉·신도림 아이폰·아이패드 수리센터 위치와 전화번호를 확인하세요. 맥북·서피스·노트북 수리, 네이버지도와 방문 안내를 제공합니다.",

  alternates: {
    canonical: "https://www.ismileagain.co.kr/branches",
  },

  openGraph: {
    title:
      "강변·선릉·신도림 아이폰·아이패드 수리센터 | 지점안내",
    description:
      "강변점·선릉점·신도림점의 주소, 전화번호, 네이버지도와 방문 안내를 확인하세요.",
    url: "https://www.ismileagain.co.kr/branches",
    siteName: "아이스마일어게인",
    locale: "ko_KR",
    type: "website",
    images: [
      {
        url: "https://www.ismileagain.co.kr/opengraph-image.jpg",
        alt: "아이스마일어게인 강변·선릉·신도림 지점 안내",
      },
    ],
  },

  robots: {
    index: true,
    follow: true,
  },
}

export default async function BranchesPage() {
  const { data: branchRows, error } = await supabase
    .from("branches")
    .select(
      "id,name,phone,address1,address2,visit_info,naver_map,map_image,is_active,sort_order",
    )
    .order("sort_order", { ascending: true })

  const rowsBySlug = new Map(
    (error ? [] : branchRows || []).flatMap((branch) => {
      const seo = getBranchSeoForRecord(branch)
      return seo ? [[seo.slug, branch]] : []
    }),
  )

  const branches = Object.values(branchSeo)
    .filter((seo) => {
      const databaseBranch = rowsBySlug.get(seo.slug)

      // A database outage or a missing row should not erase a verified branch
      // from this index. Only an explicit inactive flag hides it.
      return error || databaseBranch?.is_active !== false
    })
    .map((seo) => getBranchDisplayData(seo, rowsBySlug.get(seo.slug)))
    .sort((left, right) => left.sort_order - right.sort_order)

  const localBusinesses = branches.map((branch) =>
    getBranchLocalBusinessJsonLd(branchSeo[branch.slug]),
  )

  const branchesJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      getWebSiteJsonLd(),
      getOrganizationJsonLd(),
      {
        "@type": "ItemList",
        "@id": "https://www.ismileagain.co.kr/branches#branch-list",
        name: "아이스마일어게인 지점 안내",
        numberOfItems: localBusinesses.length,
        itemListElement: localBusinesses.map((business, index) => ({
          "@type": "ListItem",
          position: index + 1,
          item: { "@id": business["@id"] },
        })),
      },
      ...localBusinesses,
    ],
  }

  return (
    <main style={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(branchesJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <section style={styles.hero}>
        <p style={styles.breadcrumb}>
          <Link href="/" style={styles.breadcrumbLink}>
            홈
          </Link>
          {" > "}
          지점안내
        </p>

        <h1 className="branches-main-title" style={styles.title}>
  강변·선릉·신도림
  <br className="seo-mobile-title-break" aria-hidden="true" />
  {" "}
  <span className="seo-mobile-title-line">
    아이폰·아이패드 수리센터
  </span>
</h1>

<p style={styles.subtitle}>
  아이폰·아이패드·맥북·서피스·노트북 수리가 가능한
  강변점·선릉점·신도림점의 주소, 전화번호, 약도와 방문 안내를
  확인하세요.
</p>
      </section>

      <section style={styles.list}>
        {branches.map((branch) => {
          const detailUrl = `/branches/${branch.slug}`
          const displayName = branch.name
          const location = branchSeo[branch.slug]

          return (
            <article
              key={branch.id}
              className="branch-card"
              style={styles.card}
            >
              <div style={styles.mapBox}>
                <Link
                  href={detailUrl}
                  aria-label={`${displayName} 상세 안내 보기`}
                >
                  {/* Map URLs can be replaced in admin and have mixed dimensions. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={branch.map_image}
                    alt={`아이스마일어게인 ${displayName} 위치 약도`}
                    style={styles.mapImage}
                  />
                </Link>
              </div>

              <div style={styles.info}>
                {detailUrl ? (
                  <h2 style={styles.branchName}>
                    <Link
                      href={detailUrl}
                      style={styles.branchNameLink}
                    >
                      {displayName}
                    </Link>
                  </h2>
                ) : (
                  <h2 style={styles.branchName}>{displayName}</h2>
                )}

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
                    <a
                      href={`tel:${branch.phone}`}
                      style={styles.phone}
                    >
                      {branch.phone}
                    </a>
                  </p>
                </div>

                <div style={styles.infoRow}>
                  <strong>방문안내</strong>
                  <p>{branch.visit_info}</p>
                </div>

                <div
                  className="branch-buttons"
                  style={styles.buttons}
                >
                  {detailUrl && (
                    <Link
                      href={detailUrl}
                      style={styles.detailButton}
                    >
                      {location.iphoneVisitLabel || `${displayName} 상세보기`}
                    </Link>
                  )}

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

                  {location.googleMap && (
                    <a
                      href={location.googleMap}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${displayName} 구글 지도 보기`}
                      style={styles.secondaryButton}
                    >
                      구글 지도 보기
                    </a>
                  )}

                  <Link
                    href={`/contact?branch=${branch.slug}`}
                    style={styles.secondaryButton}
                  >
                    온라인 문의
                  </Link>
                </div>
              </div>
            </article>
          )
        })}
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
    fontSize: "17px",
    color: "#475569",
    marginTop: "14px",
    lineHeight: 1.8,
  },

  list: {
    maxWidth: "1180px",
    margin: "0 auto",
    display: "grid",
    gap: "28px",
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
  },

  mapImage: {
    width: "100%",
    display: "block",
  },

  info: {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
  },

  branchName: {
    fontSize: "32px",
    fontWeight: 900,
    margin: "0 0 22px",
  },

  branchNameLink: {
    color: "#111827",
    textDecoration: "none",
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

  detailButton: {
    backgroundColor: "#0f172a",
    color: "#ffffff",
    padding: "13px 18px",
    borderRadius: "12px",
    textDecoration: "none",
    fontWeight: 800,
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
}
