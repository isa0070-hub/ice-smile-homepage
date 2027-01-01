import Link from "next/link";
import AssistantDiscovery from "@/components/AssistantDiscovery";
import { getAssistantDiscoveryPage } from "@/lib/assistantDiscovery";
import Image from "@/components/SiteImage";
import { notFound } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  getRepairService,
  getRepairServiceSlugs,
} from "@/lib/repairServices";
import {
  decodePublicRepairCaseSlug,
  getPublicRepairCasePath,
  isPublicRepairCaseSlug,
} from "@/lib/publicRepairCases";
import { getOrganizationJsonLd } from "@/lib/siteSeo";
import { getLegacyRepairCaseTitle } from "@/lib/legacyRepairCasePresentation";
import { branchOffersRepairService } from "@/lib/branchServiceCards";
import {
  getServiceCaseGroups,
  getIphoneModelGroups,
  getServiceEvidenceSlugs,
  matchesServiceCase,
} from "@/lib/repairServiceCases";
import {
  applyRepairCasePublicPresentation,
  getRepairCasePublicFacts,
} from "@/lib/repairCasePublicFacts";
import {
  branchSeo,
  getBranchCanonicalUrl,
  getBranchDisplayData,
  getBranchDisplayName,
  getBranchLocalBusinessId,
  getBranchSeoForRecord,
} from "@/lib/branchSeo";

export const revalidate = 1800;

const baseUrl = "https://www.ismileagain.co.kr";

const contactDeviceSlugs = new Set([
  "iphone",
  "ipad",
  "macbook",
  "surface",
  "lenovo",
]);

async function getActiveServiceBranches(serviceSlug) {
  let branchRows = [];
  let branchQueryFailed = false;

  try {
    const { data, error } = await supabase
      .from("branches")
      .select("id, name, phone, is_active, sort_order")
      .order("sort_order", { ascending: true });

    if (error) {
      console.error("repair service branches error:", error);
      branchQueryFailed = true;
    } else {
      branchRows = data || [];
    }
  } catch (error) {
    console.error("repair service branches exception:", error);
    branchQueryFailed = true;
  }

  const rowsBySlug = new Map(
    branchRows.flatMap((branch) => {
      const seo = getBranchSeoForRecord(branch);
      return seo ? [[seo.slug, branch]] : [];
    }),
  );

  return Object.values(branchSeo)
    .filter((seo) => {
      const databaseBranch = rowsBySlug.get(seo.slug);

      // A transient query failure must not remove every verified location from
      // this service hub. Only a successfully read, explicit inactive flag
      // removes a branch link.
      return (
        branchOffersRepairService(seo.slug, serviceSlug) &&
        (branchQueryFailed || databaseBranch?.is_active !== false)
      );
    })
    .map((seo) => ({
      seo,
      display: getBranchDisplayData(seo, rowsBySlug.get(seo.slug)),
    }))
    .sort((left, right) => left.display.sort_order - right.display.sort_order);
}

function getBranchContactHref(branchSlug, serviceSlug) {
  const params = new URLSearchParams({ branch: branchSlug });

  if (contactDeviceSlugs.has(serviceSlug)) {
    params.set("device", serviceSlug);
  }

  return `/contact?${params.toString()}`;
}

async function getRecentServiceCases(service) {
  if (service.showRecentCases === false) return { rows: [], available: true };
  try {
    const query = supabase
      .from("repair_cases")
      .select("id, slug, title, image_url, alt_text, branch, device, model, symptom, created_at")
      .eq("category", service.category)
      .not("slug", "is", null)
      .neq("slug", "")
      .order("created_at", { ascending: false });
    // Filter before limiting so new iPad and Mac posts cannot hide older iPhones.
    const { data, error } = await (service.slug === "iphone"
      ? query.or("model.ilike.*아이폰*,model.ilike.*iphone*,device.ilike.*아이폰*,device.ilike.*iphone*,slug.like.iphone-*").limit(1000)
      : query.limit(120));
    if (error) throw error;
    return { rows: data || [], available: true };
  } catch (error) {
    console.error("repair service cases error:", error);
    return { rows: [], available: false };
  }
}

async function getServiceEvidenceCases(service) {
  const slugs = getServiceEvidenceSlugs(service);
  if (!slugs.length) return [];
  try {
    // Only the few linked evidence records need their complete body. Keep the
    // larger recent-case query light and do not infer facts from a slug alone.
    const { data, error } = await supabase
      .from("repair_cases")
      .select("*")
      .in("slug", slugs);
    if (error) throw error;
    return (data || [])
      .filter((item) => isPublicRepairCaseSlug(item?.slug) && matchesServiceCase(item, service))
      .map(applyRepairCasePublicPresentation);
  } catch (error) {
    console.error("repair service evidence error:", error);
    return [];
  }
}

function getEvidenceRows(item) {
  const facts = getRepairCasePublicFacts(item);
  if (!facts) return [];
  return [
    ["기기", facts.model],
    ["접수 지점", getBranchDisplayName(item.branch)],
    ["접수 증상", facts.symptom],
    ["진행한 작업", facts.repairAction],
    ["확인 결과", facts.verification],
  ].filter(([, value]) => value);
}

export function generateStaticParams() {
  return getRepairServiceSlugs().map((slug) => ({
    slug,
  }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const service = getRepairService(slug);

  if (!service) {
    return {
      title: {
        absolute: "수리품목을 찾을 수 없습니다 | 아이스마일어게인",
      },
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const canonicalUrl = `${baseUrl}/repair-services/${service.slug}`;

  return {
    title: {
      absolute: service.title,
    },

    description: service.description,

    alternates: {
      canonical: canonicalUrl,
    },

    openGraph: {
      title: service.title,
      description: service.description,
      url: canonicalUrl,
      siteName: "아이스마일어게인",
      locale: "ko_KR",
      type: "website",
      images: [
        {
          url: `${baseUrl}${service.image}`,
          alt: service.heading,
        },
      ],
    },

    robots: {
      index: true,
      follow: true,
    },
  };
}

export default async function RepairServicePage({ params }) {
  const { slug } = await params;
  const service = getRepairService(slug);

  if (!service) {
    notFound();
  }

  const showRecentCases = service.showRecentCases !== false;
  const [recentCases, evidenceCases, activeBranches] = await Promise.all([
    getRecentServiceCases(service),
    getServiceEvidenceCases(service),
    getActiveServiceBranches(service.slug),
  ]);
  const caseDataAvailable = recentCases.available;
  const evidenceBySlug = new Map(evidenceCases.map((item) => [item.slug, item]));
  const focusCases = (service.focusCases || []).map((section) => ({
    ...section,
    links: section.links.map((link) => {
      const evidenceSlug = link.href.startsWith("/repair-cases/")
        ? decodePublicRepairCaseSlug(link.href.slice("/repair-cases/".length)) : "";
      const evidence = evidenceBySlug.get(evidenceSlug);
      return { ...link, rows: evidence ? getEvidenceRows(evidence) : [] };
    }),
  }));

  const canonicalUrl = `${baseUrl}/repair-services/${service.slug}`;

  const assistantDiscovery = getAssistantDiscoveryPage({ kind: "repair_service", slug: service.slug });
  const pageJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        "@id": `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "홈",
            item: baseUrl,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: service.name,
            item: canonicalUrl,
          },
        ],
      },
      getOrganizationJsonLd(),
      {
        "@type": "Service",
        "@id": `${canonicalUrl}#service`,
        url: canonicalUrl,
        name: service.name,
        description: service.description,
        serviceType: service.name,
        image: `${baseUrl}${service.image}`,
        areaServed: {
          "@type": "Country",
          name: "대한민국",
        },
        provider: {
          "@id": `${baseUrl}/#organization`,
        },
        ...(evidenceCases.length ? {
          subjectOf: evidenceCases.map((item) => ({
            "@type": "Article",
            "@id": `${baseUrl}${getPublicRepairCasePath(item.slug)}#article`,
            url: `${baseUrl}${getPublicRepairCasePath(item.slug)}`,
            headline: getLegacyRepairCaseTitle(item.slug, item.title) || item.title,
          })),
        } : {}),
        availableChannel: activeBranches.map(({ seo }) => ({
          "@type": "ServiceChannel",
          serviceLocation: {
            "@id": getBranchLocalBusinessId(seo),
          },
          serviceUrl: getBranchCanonicalUrl(seo),
        })),
      },
      ...(focusCases.some(({ title }) => title.endsWith("?")) ? [{
        "@type": "FAQPage",
        "@id": `${canonicalUrl}#faq`,
        mainEntity: focusCases.filter(({ title }) => title.endsWith("?")).map((section) => ({
          "@type": "Question",
          name: section.title,
          acceptedAnswer: {
            "@type": "Answer",
            text: [
              section.description,
              ...section.links.flatMap(({ rows }) => rows.map(([label, value]) => `${label}: ${value}`)),
            ].join(" "),
          },
        })),
      }] : []),
      ...(assistantDiscovery ? [assistantDiscovery] : []),
    ],
  };

  const caseGroups = getServiceCaseGroups(
    recentCases.rows.map((item) => evidenceBySlug.get(item.slug) || item), service,
  );
  const modelGroups = getIphoneModelGroups(recentCases.rows, service);
  const hasRecentCases = caseGroups.some((group) => group.cases.length > 0);
  const caseArchiveHref =
    service.caseArchive?.href ||
    `/repair-cases?category=${encodeURIComponent(service.category)}`;
  const caseArchiveLabel = service.caseArchive?.label || "전체 수리사례 보기";

  return (
    <main className="repair-service-page" style={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(pageJsonLd).replace(
            /</g,
            "\\u003c"
          ),
        }}
      />

<section className="repair-service-hero" data-service={service.slug} style={styles.hero}>
  <Image
    src={service.image}
    alt={service.imageAlt}
    fill
    priority
    sizes="(max-width: 1220px) calc(100vw - 40px), 1180px"
    quality={78}
    style={styles.heroBgImage}
  />

  <div style={styles.heroOverlay} />

  <div className="repair-service-hero-inner" style={styles.heroInner}>
    <p style={styles.breadcrumb}>
      <Link href="/" style={styles.heroLink}>
        홈
      </Link>
      {" > "}
      {service.name}
    </p>

    <h1 style={styles.heroTitle}>
  {service.heading.split("\n").map((line, index) => (
    <span
      key={`${service.slug}-${index}`}
      style={styles.heroTitleLine}
    >
      {line}
    </span>
  ))}
</h1>

<p
  className="repair-service-description-desktop"
  style={styles.heroDescription}
>
  {service.heroDescription || service.description}
</p>

<p
  className="repair-service-description-mobile"
  style={styles.heroDescription}
>
  {service.mobileHeroDescription ||
    service.heroDescription ||
    service.description}
</p>
  </div>
</section>

      <div style={styles.container}>
        <section style={styles.introCard} className={service.slug === "iphone" ? "iphone-visit-intro" : undefined}>
          <h2 style={styles.sectionTitle}>{service.name} 안내</h2>
          {service.slug === "iphone" && activeBranches.length > 0 && (
            <nav aria-label="지역별 아이폰 수리 지점" className="iphone-branch-links">
              {activeBranches.map(({ seo }) => (
                <Link key={seo.slug} href={`/branches/${seo.slug}`} prefetch={false}>
                  {seo.iphoneVisitLabel || `${seo.locality} 아이폰 수리 · ${seo.shortName}`}
                  <span aria-hidden="true">→</span>
                </Link>
              ))}
            </nav>
          )}
          <p style={styles.paragraph}>{service.intro}</p>
        </section>

        <AssistantDiscovery kind="repair_service" slug={service.slug} />

        <section style={styles.threeGrid}>
          <article style={styles.infoCard}>
            <h2 style={styles.cardTitle}>수리 가능한 제품</h2>

            <ul style={styles.list}>
              {service.models.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>

          <article style={styles.infoCard}>
            <h2 style={styles.cardTitle}>주요 수리 항목</h2>

            <ul style={styles.list}>
              {service.repairs.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>

          <article style={styles.infoCard}>
            <h2 style={styles.cardTitle}>자주 접수되는 증상</h2>

            <ul style={styles.list}>
              {service.symptoms.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>
        </section>

        <section style={styles.noticeCard}>
          <h2 style={styles.cardTitle}>접수 전 확인사항</h2>
          <p style={styles.paragraph}>{service.notice}</p>

          <div style={styles.buttonWrap}>
            <Link href="/contact" style={styles.primaryButton}>
              온라인 수리문의
            </Link>

            <Link href="/branches" style={styles.secondaryButton}>
              가까운 지점 확인
            </Link>
          </div>
        </section>

        {service.guidance && (
          <section style={styles.guidanceSection}>
            <p style={styles.sectionLabel}>정확한 상담을 위한 정보</p>
            <h2 style={styles.sectionTitle}>{service.guidance.title}</h2>
            <p style={styles.paragraph}>{service.guidance.description}</p>

            <ol style={styles.guidanceList}>
              {service.guidance.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
          </section>
        )}

        {focusCases.map(({ title, description, links }) => (
          <section key={title} style={styles.focusCase}>
            <p style={styles.sectionLabel}>수리사례로 보는 점검 기준</p>
            <h2 style={styles.focusCaseTitle}>{title}</h2>
            <p style={styles.paragraph}>{description}</p>

            {links.map(({ href, label, rows }) => (
              <div key={href}>
                <Link href={href} style={styles.focusCaseLink}>
                  {label}
                </Link>
                {rows.length > 0 && (
                  <dl style={styles.evidenceList}>
                    {rows.map(([name, value]) => (
                      <div key={name} style={styles.evidenceRow}>
                        <dt style={styles.evidenceLabel}>{name}</dt>
                        <dd style={styles.evidenceValue}>{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            ))}
          </section>
        ))}

        {caseDataAvailable && (
        <section style={styles.caseSection}>
          <div style={styles.sectionHeader}>
            <div>
              <p style={styles.sectionLabel}>실제 작업 사례</p>
              <h2 style={styles.sectionTitle}>
                {showRecentCases
                  ? `최근 ${service.name.replace(/ 수리$/, "")} 수리사례`
                  : `${service.name.replace(/ 수리$/, "")} 수리사례`}
              </h2>
            </div>

            <Link
              href={caseArchiveHref}
              style={styles.textLink}
            >
              {caseArchiveLabel}
            </Link>
          </div>

          {showRecentCases && hasRecentCases ? (
            <div>
            {caseGroups.filter((group) => group.cases.length > 0).map((group) => (
            <div key={group.key} style={styles.caseGroup}>
              {group.title && <h3 style={styles.cardTitle}>{group.title}</h3>}
              <div style={styles.caseGrid}>
              {group.cases.map((item) => {
                const reviewedTitle = getLegacyRepairCaseTitle(
                  item.slug,
                  item.title,
                );
                const displayTitle = reviewedTitle || item.title;
                const CaseHeading = group.title ? "h4" : "h3";
                const facts = getRepairCasePublicFacts(item);

                return (
                  <Link
                    key={item.id}
                    href={getPublicRepairCasePath(item.slug)}
                    style={styles.caseLink}
                  >
                    <article style={styles.caseCard}>
                      <div style={styles.caseImageFrame}>
                        <Image
                          src={item.image_url || service.image}
                          alt={
                            reviewedTitle
                              ? `${displayTitle} 대표 이미지`
                              : item.alt_text || displayTitle
                          }
                          fill
                          sizes="(max-width: 760px) 100vw, (max-width: 1100px) 50vw, 33vw"
                          quality={72}
                          loading="lazy"
                          style={styles.caseImage}
                        />
                      </div>

                      <div style={styles.caseBody}>
                        <p style={styles.caseMeta}>
                          {getBranchDisplayName(item.branch) || "아이스마일어게인"}
                          {(facts?.model || item.model) ? ` · ${facts?.model || item.model}` : ""}
                        </p>

                        <CaseHeading style={styles.caseTitle}>{displayTitle}</CaseHeading>

                        {item.symptom && (
                          <p style={styles.caseSymptom}>
                            증상: {item.symptom}
                          </p>
                        )}
                      </div>
                    </article>
                  </Link>
                );
              })}
              </div>
            </div>
            ))}
            </div>
          ) : showRecentCases ? (
            <div style={styles.emptyCard}>
              해당 품목의 수리사례를 준비 중입니다.
            </div>
          ) : (
            <div style={styles.emptyCard}>
              맥북은 모델·칩·증상에 따라 점검 범위가 달라, 모델별 실제
              수리사례 목록에서 확인할 수 있습니다.
            </div>
          )}
        </section>
        )}

        {modelGroups.length > 0 && (
          <section aria-labelledby="iphone-models" style={styles.caseSection}>
            <h2 id="iphone-models" style={styles.sectionTitle}>모델별 아이폰 수리사례</h2>
            <p style={styles.paragraph}>기종을 선택하면 해당 모델의 증상과 수리 기록을 확인할 수 있습니다.</p>
            {modelGroups.map(({ label, cases }) => (
              <details key={label} style={styles.modelGroup}>
                <summary style={styles.modelSummary}>
                  {label} <span style={styles.modelCount}>{cases.length}건</span>
                </summary>
                <ul style={styles.modelList}>
                  {cases.map((item) => (
                    <li key={item.slug}>
                      <Link href={getPublicRepairCasePath(item.slug)} prefetch={false} style={styles.modelLink}>
                        {getLegacyRepairCaseTitle(item.slug, item.title) || item.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </section>
        )}

        {activeBranches.length > 0 && (
        <section style={styles.branchSection}>
          <div style={styles.sectionHeader}>
            <div>
              <p style={styles.sectionLabel}>방문 접수</p>
              <h2 style={styles.sectionTitle}>
                {service.name} 방문 접수 지점
              </h2>
            </div>
          </div>

          <div style={styles.branchGrid}>
            {activeBranches.map(({ seo, display }) => (
              <article key={seo.slug} style={styles.branchCard}>
                <Link
                  href={`/branches/${seo.slug}`}
                  style={styles.branchDetailsLink}
                >
                  <strong style={styles.branchName}>
                    {service.slug === "iphone" && seo.iphoneVisitLabel
                      ? seo.iphoneVisitLabel
                      : `${seo.serviceAreaLabel} ${service.name} 방문 접수`}
                  </strong>
                  <span>{display.address1}</span>
                  <span>{display.address2}</span>
                  {display.business_hours && (
                    <span style={styles.branchHours}>
                      {display.business_hours.weekdays}
                      {service.slug === "iphone" && display.business_hours.closed && (
                        <><br />{display.business_hours.closed}</>
                      )}
                    </span>
                  )}
                  <span style={styles.phone}>{display.phone}</span>
                </Link>

                <Link
                  href={getBranchContactHref(seo.slug, service.slug)}
                  style={styles.branchContactLink}
                >
                  {display.name} 온라인 접수
                </Link>
              </article>
            ))}
          </div>
        </section>
        )}
      </div>
    </main>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    paddingTop: "96px",
    paddingBottom: "80px",
    background: "#f4f8fc",
    color: "#111827",
  },

  hero: {
    position: "relative",
    overflow: "hidden",
  
    /* 아래 텍스트 박스와 좌우 선 맞춤 */
    width: "calc(100% - 40px)",
    maxWidth: "1180px",
    margin: "0 auto",
  
    /* 위아래 높이는 다시 넉넉하게 */
    minHeight: "390px",
  
    borderRadius: "26px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    color: "#ffffff",
    boxSizing: "border-box",
    boxShadow: "0 14px 38px rgba(15, 23, 42, 0.12)",
  },
  
  heroBgImage: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    objectPosition: "center center",
    filter: "brightness(1.12) contrast(1.02)",
  },
  
  heroOverlay: {
    position: "absolute",
    inset: 0,
    background:
      "linear-gradient(135deg, rgba(15,23,42,0.22), rgba(15,23,42,0.34))",
  },
  
  heroInner: {
    position: "relative",
    zIndex: 2,
    width: "100%",
    padding: "58px 36px",
    boxSizing: "border-box",
  },

  breadcrumb: {
    margin: "0 0 18px",
    fontSize: "14px",
    opacity: 0.9,
  },

  heroLink: {
    color: "#ffffff",
    textDecoration: "none",
  },

  heroTitle: {
    maxWidth: "900px",
    margin: "0 auto",
    fontSize: "clamp(32px, 4vw, 48px)",
    lineHeight: 1.2,
    letterSpacing: "-1.4px",
    fontWeight: 900,
    wordBreak: "keep-all",
    textAlign: "center",
    textShadow: "0 3px 14px rgba(0,0,0,0.72)",
  },
  heroTitleLine: {
    display: "block",
    width: "100%",
    textAlign: "center",
    whiteSpace: "nowrap",
  },

  heroDescription: {
    width: "fit-content",
    maxWidth: "780px",
    margin: "24px auto 0",
    padding: "13px 20px",
    borderRadius: "16px",
    background: "rgba(15, 23, 42, 0.07)",
    backdropFilter: "blur(6px)",
    WebkitBackdropFilter: "blur(6px)",
    color: "#ffffff",
    fontSize: "clamp(16px, 1.8vw, 19px)",
    fontWeight: 700,
    lineHeight: 1.75,
    letterSpacing: "-0.2px",
    textAlign: "center",
    textShadow: "0 2px 9px rgba(0,0,0,0.7)",
    wordBreak: "keep-all",
    whiteSpace: "pre-line",
  },

  container: {
    maxWidth: "1180px",
    margin: "30px auto 0",
    padding: "0 24px",
    boxSizing: "border-box",
  },

  introCard: {
    padding: "34px",
    background: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: "24px",
    boxShadow: "0 12px 35px rgba(15, 23, 42, 0.06)",
  },

  sectionTitle: {
    margin: 0,
    fontSize: "clamp(27px, 4vw, 36px)",
    lineHeight: 1.3,
    fontWeight: 900,
    wordBreak: "keep-all",
  },

  paragraph: {
    margin: "18px 0 0",
    color: "#475569",
    fontSize: "17px",
    lineHeight: 1.9,
    wordBreak: "keep-all",
  },

  threeGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(auto-fit, minmax(260px, 1fr))",
    gap: "22px",
    marginTop: "24px",
  },

  infoCard: {
    padding: "28px",
    background: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: "22px",
    boxShadow: "0 10px 28px rgba(15, 23, 42, 0.05)",
  },

  cardTitle: {
    margin: 0,
    fontSize: "23px",
    lineHeight: 1.4,
    fontWeight: 900,
  },

  list: {
    margin: "20px 0 0",
    paddingLeft: "21px",
    display: "grid",
    gap: "12px",
    color: "#334155",
    fontSize: "16px",
    lineHeight: 1.75,
  },

  noticeCard: {
    marginTop: "24px",
    padding: "32px",
    background: "#eff6ff",
    border: "1px solid #bfdbfe",
    borderRadius: "24px",
  },

  guidanceSection: {
    marginTop: "24px",
    padding: "32px",
    background: "#ffffff",
    border: "1px solid #dbeafe",
    borderRadius: "24px",
    boxShadow: "0 10px 28px rgba(15, 23, 42, 0.05)",
  },

  guidanceList: {
    margin: "22px 0 0",
    paddingLeft: "24px",
    display: "grid",
    gap: "12px",
    color: "#334155",
    fontSize: "16px",
    lineHeight: 1.75,
  },

  modelGroup: {
    borderBottom: "1px solid #dbe4ee",
  },
  modelSummary: {
    cursor: "pointer",
    padding: "15px 4px",
    fontWeight: 800,
    color: "#0f2948",
  },
  modelCount: {
    marginLeft: "6px",
    fontSize: "14px",
    color: "#52657b",
  },
  modelList: {
    paddingLeft: "20px",
    margin: "0 0 12px",
  },
  modelLink: {
    display: "block",
    padding: "11px 4px",
    color: "#174ca3",
    lineHeight: 1.6,
    wordBreak: "keep-all",
    overflowWrap: "anywhere",
    textDecoration: "underline",
    textUnderlineOffset: "3px",
  },
  focusCase: {
    marginTop: "24px",
    padding: "32px",
    background: "#f8fafc",
    border: "1px solid #cbd5e1",
    borderRadius: "24px",
  },

  focusCaseTitle: {
    margin: 0,
    fontSize: "clamp(24px, 3vw, 31px)",
    lineHeight: 1.35,
    fontWeight: 900,
    wordBreak: "keep-all",
  },

  focusCaseLink: {
    display: "block",
    width: "fit-content",
    marginTop: "22px",
    color: "#1d4ed8",
    fontWeight: 900,
    textDecoration: "underline",
    textUnderlineOffset: "4px",
  },

  evidenceList: {
    margin: "18px 0 0",
    padding: "16px 18px",
    border: "1px solid #e2e8f0",
    borderRadius: "12px",
    background: "#ffffff",
    lineHeight: 1.7,
  },

  evidenceRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: "4px 16px",
    padding: "5px 0",
  },

  evidenceLabel: {
    flex: "0 0 84px",
    fontWeight: 800,
  },

  evidenceValue: {
    flex: "1 1 220px",
    margin: 0,
    color: "#334155",
    overflowWrap: "anywhere",
  },

  buttonWrap: {
    display: "flex",
    gap: "10px",
    flexWrap: "wrap",
    marginTop: "24px",
  },

  primaryButton: {
    display: "inline-block",
    padding: "14px 20px",
    borderRadius: "12px",
    background: "#1d4ed8",
    color: "#ffffff",
    textDecoration: "none",
    fontWeight: 900,
  },

  secondaryButton: {
    display: "inline-block",
    padding: "14px 20px",
    borderRadius: "12px",
    background: "#ffffff",
    color: "#1d4ed8",
    border: "1px solid #93c5fd",
    textDecoration: "none",
    fontWeight: 900,
  },

  caseSection: {
    marginTop: "58px",
  },

  sectionHeader: {
    display: "flex",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: "20px",
    marginBottom: "22px",
    flexWrap: "wrap",
  },

  sectionLabel: {
    margin: "0 0 8px",
    color: "#1d4ed8",
    fontSize: "14px",
    fontWeight: 900,
  },

  textLink: {
    color: "#1d4ed8",
    textDecoration: "none",
    fontWeight: 900,
  },

  caseGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(auto-fit, minmax(260px, 1fr))",
    gap: "22px",
  },

  caseGroup: {
    marginBottom: "30px",
  },

  caseLink: {
    color: "inherit",
    textDecoration: "none",
  },

  caseCard: {
    height: "100%",
    overflow: "hidden",
    background: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: "20px",
    boxShadow: "0 10px 28px rgba(15, 23, 42, 0.06)",
  },

  caseImageFrame: {
    position: "relative",
    width: "100%",
    height: "210px",
    overflow: "hidden",
    background: "#e2e8f0",
  },

  caseImage: {
    display: "block",
    width: "100%",
    height: "100%",
    objectFit: "cover",
    background: "#e2e8f0",
  },

  caseBody: {
    padding: "20px",
  },

  caseMeta: {
    margin: "0 0 8px",
    color: "#64748b",
    fontSize: "14px",
    fontWeight: 700,
  },

  caseTitle: {
    margin: 0,
    fontSize: "20px",
    lineHeight: 1.5,
    fontWeight: 900,
    wordBreak: "keep-all",
  },

  caseSymptom: {
    margin: "12px 0 0",
    color: "#475569",
    fontSize: "15px",
    lineHeight: 1.6,
  },

  emptyCard: {
    padding: "34px",
    textAlign: "center",
    background: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: "20px",
    color: "#64748b",
  },

  branchSection: {
    marginTop: "58px",
  },

  branchGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(auto-fit, minmax(240px, 1fr))",
    gap: "18px",
  },

  branchCard: {
    display: "flex",
    flexDirection: "column",
    padding: "24px",
    background: "#0f172a",
    color: "#ffffff",
    borderRadius: "18px",
  },

  branchDetailsLink: {
    display: "flex",
    flexDirection: "column",
    gap: "7px",
    color: "#ffffff",
    textDecoration: "none",
  },

  branchName: {
    fontSize: "23px",
    fontWeight: 900,
  },

  phone: {
    marginTop: "6px",
    color: "#bfdbfe",
    fontWeight: 900,
    fontSize: "18px",
  },

  branchHours: {
    marginTop: "5px",
    color: "#cbd5e1",
    fontSize: "14px",
  },

  branchContactLink: {
    display: "inline-block",
    alignSelf: "flex-start",
    marginTop: "18px",
    padding: "10px 14px",
    borderRadius: "10px",
    background: "#ffffff",
    color: "#1d4ed8",
    textDecoration: "none",
    fontWeight: 900,
  },
};
