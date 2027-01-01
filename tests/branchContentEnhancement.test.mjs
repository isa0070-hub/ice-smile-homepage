import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  getBranchServiceCards,
  branchOffersRepairService,
  branchServiceCardKeys,
} from "../src/lib/branchServiceCards.js"
import {
  getGalleryCaseHref,
  getGalleryCaseSearchFilter,
  matchesGalleryGroup,
  selectLatestGalleryCase,
} from "../src/lib/branchGalleryCases.js"

test("branch service cards match each branch's confirmed service scope", () => {
  assert.deepEqual(branchServiceCardKeys.seolleung, [
    "iphone",
    "ipad",
    "macbook",
    "appleWatch",
    "surface",
    "lenovo",
    "notebookTablet",
  ])
  assert.deepEqual(branchServiceCardKeys.gangbyeon, [
    "iphone",
    "ipad",
    "macbook",
    "surface",
    "notebookTablet",
  ])
  assert.deepEqual(branchServiceCardKeys.sindorim, [
    "iphone",
    "ipad",
    "surface",
    "notebookTablet",
  ])

  for (const slug of Object.keys(branchServiceCardKeys)) {
    const cards = getBranchServiceCards(slug)
    const hrefs = cards.map((card) => card.href)

    assert.equal(new Set(hrefs).size, hrefs.length)
    assert.ok(cards.every((card) => card.href.startsWith("/repair-services/")))
    assert.ok(cards.every((card) => card.title.length > 0))
    assert.ok(cards.every((card) => card.parts.length >= 2))
  }
})

test("service hubs only link to branches that offer the service", () => {
  assert.equal(branchOffersRepairService("gangbyeon", "macbook"), true)
  assert.equal(branchOffersRepairService("seolleung", "macbook"), true)
  assert.equal(branchOffersRepairService("sindorim", "macbook"), false)

  assert.equal(branchOffersRepairService("gangbyeon", "lenovo"), false)
  assert.equal(branchOffersRepairService("seolleung", "lenovo"), true)
  assert.equal(branchOffersRepairService("sindorim", "lenovo"), false)

  for (const slug of Object.keys(branchServiceCardKeys)) {
    assert.equal(branchOffersRepairService(slug, "apple"), true)
    assert.equal(branchOffersRepairService(slug, "notebook-tablet"), true)
  }
})

test("homepage and footer expose balanced branch links without losing map links", () => {
  const homeSource = readFileSync(
    new URL("../src/app/page.js", import.meta.url),
    "utf8",
  )
  const layoutSource = readFileSync(
    new URL("../src/app/layout.js", import.meta.url),
    "utf8",
  )

  for (const slug of ["gangbyeon", "seolleung", "sindorim"]) {
    assert.match(homeSource, new RegExp(`href="/branches/${slug}"`))
    assert.match(layoutSource, new RegExp(`href="/branches/${slug}"`))
  }

  assert.equal(
    [...homeSource.matchAll(/https:\/\/map\.naver\.com\/p\/entry\/place\//g)]
      .length,
    3,
  )
  assert.equal([...homeSource.matchAll(/네이버지도 보기/g)].length, 3)
  assert.match(layoutSource, /rel="alternate"/)
  assert.match(layoutSource, /type="application\/rss\+xml"/)
  assert.match(layoutSource, /href="\/rss\.xml"/)
})

test("latest gallery case is deterministic and limited to branch and device", () => {
  const cases = [
    {
      id: "5",
      branch: "강변점",
      slug: "newer-other-branch",
      device: "아이폰",
      model: "아이폰17프로",
      title: "아이폰 액정 교체",
      created_at: "2026-11-04T10:00:00Z",
    },
    {
      id: "4",
      branch: "선릉점",
      slug: "unsafe/path",
      device: "아이폰",
      model: "아이폰17프로",
      title: "아이폰 액정 교체",
      created_at: "2026-11-04T09:00:00Z",
    },
    {
      id: "3",
      branch: "선릉점",
      slug: "latest-seolleung-iphone",
      device: "아이폰",
      model: "아이폰15프로",
      title: "아이폰15프로 액정 교체",
      created_at: "2026-11-04T08:00:00Z",
    },
    {
      id: "2",
      branch: "선릉점",
      slug: "seolleung-surface",
      device: "마이크로소프트 서피스",
      model: "서피스프로9",
      title: "서피스 액정 교체",
      created_at: "2026-11-04T07:00:00Z",
    },
  ]

  const latest = selectLatestGalleryCase(cases, {
    branchNames: ["선릉점", "아이스마일어게인 선릉점"],
    group: "iphone",
  })

  assert.equal(latest?.slug, "latest-seolleung-iphone")
  assert.equal(
    getGalleryCaseHref(latest, "iphone"),
    "/repair-cases/latest-seolleung-iphone",
  )
})

test("gallery device matching separates tablet, notebook and Surface cases", () => {
  assert.equal(
    matchesGalleryGroup(
      { device: "레노버 태블릿", model: "Y700 4세대" },
      "tablet",
    ),
    true,
  )
  assert.equal(
    matchesGalleryGroup(
      { device: "레노버 노트북", model: "아이디어패드 T490s" },
      "tablet",
    ),
    false,
  )
  assert.equal(
    matchesGalleryGroup(
      { device: "마이크로소프트 서피스", model: "Surface Pro 9" },
      "surface",
    ),
    true,
  )
  assert.match(getGalleryCaseSearchFilter("surface"), /device\.ilike\.%서피스%/)
  assert.equal(
    getGalleryCaseHref(null, "iphone"),
    "/repair-cases?device=iphone",
  )
  assert.match(getGalleryCaseHref(null, "surface"), /category=/)
})

test("branch page renders semantic links and immediate case revalidation", () => {
  const pageSource = readFileSync(
    new URL("../src/app/branches/[slug]/page.js", import.meta.url),
    "utf8",
  )
  const revalidationSource = readFileSync(
    new URL("../src/lib/adminRevalidation.js", import.meta.url),
    "utf8",
  )

  assert.match(pageSource, /href=\{item\.href\}/)
  assert.match(pageSource, /href=\{href\}/)
  assert.match(pageSource, /id="branch-recent-cases"/)
  assert.match(pageSource, /getLatestBranchGalleryCase/)
  assert.doesNotMatch(pageSource, /Math\.random/)
  assert.match(
    revalidationSource,
    /revalidatePath\("\/branches\/\[slug\]", "page"\)/,
  )
})

test("branch quick menu links to real sections with a recent-case fallback", () => {
  const pageSource = readFileSync(
    new URL("../src/app/branches/[slug]/page.js", import.meta.url),
    "utf8",
  )
  const cssSource = readFileSync(
    new URL("../src/app/branches/[slug]/page.module.css", import.meta.url),
    "utf8",
  )

  assert.match(pageSource, /href: "#branch-services"/)
  assert.match(pageSource, /href: "#branch-visit"/)
  assert.match(
    pageSource,
    /recentCases\.length > 0 \? "#branch-recent-cases" : "\/repair-cases"/,
  )
  assert.match(pageSource, /href: contactHref/)
  assert.match(pageSource, /id="branch-services"/)
  assert.match(pageSource, /id="branch-visit"/)
  assert.match(pageSource, /id="branch-recent-cases"/)
  assert.match(pageSource, /페이지 바로가기/)
  assert.match(cssSource, /grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/)
  assert.match(cssSource, /scroll-margin-top: 110px/)
})

test("Seolleung and Gangbyeon iPhone guides link to the shop, cases and the right contact channel", () => {
  const page = readFileSync(
    new URL("../src/app/branches/[slug]/page.js", import.meta.url),
    "utf8",
  )
  const form = readFileSync(new URL("../src/app/contact/page.js", import.meta.url), "utf8")
  assert.match(page, /강남 아이폰 수리 상담/)
  assert.match(page, /광진구 아이폰 수리 사례/)
  assert.match(page, /\/repair-cases\/iphone-15-screen-water-damage-no-display-repair/)
  assert.match(page, /\/repair-cases\/iphone-13-battery-swelling-boot-issue-repair/)
  assert.ok(page.includes("https://ismileagain-gangbyeon.co.kr/repair-cases/iphone-16-display-touch-2/"))
  assert.match(page, /seolleung:\s*\{\s*placeId: "ChIJp9U36A-kfDUR5jN9UX4fyzo"/)
  assert.match(page, /gangbyeon:\s*\{\s*placeId: "ChIJa0Re5TylfDURDlyUy8006mg"/)
  assert.match(page, /const googleMap = seo\.googleMap/)
  assert.match(page, /href=\{googleMap\}/)
  assert.match(page, /destination_place_id: place\.placeId/)
  assert.match(page, /href=\{branch\.naver_map\}/)
  assert.match(page, /href=\{seo\.googleDirections\}/)
  assert.match(page, /href=\{seo\.talkUrl\}[^>]*>\s*네이버톡톡 사진 문의/)
  assert.match(page, /href=\{iphoneContactHref \|\| contactHref\}/)
  assert.ok(page.includes("${contactHref}&device=iphone"))
  assert.match(form, /iphone: "아이폰"/)
  assert.match(form, /seolleung: "선릉점"/)
  assert.match(form, /gangbyeon: "강변점"/)
})

test("verified branch examples and directions are reachable before the device catalog", () => {
  const page = readFileSync(
    new URL("../src/app/branches/[slug]/page.js", import.meta.url),
    "utf8",
  )
  const hero = page.slice(page.indexOf("<h1"), page.indexOf('<section style={styles.content}'))
  assert.match(hero, /href=\{googleDirections\}/)
  assert.match(hero, /href="#branch-iphone-cases"/)
  assert.match(page, /href="#branch-gallery"/)
  assert.match(page, /id="branch-gallery"/)
  const selected = page.slice(page.indexOf('id="branch-iphone-cases"'), page.indexOf('id="branch-services"'))
  const [seolleung, gangbyeon] = selected.split(") : (")
  for (const [section, slug] of [
    [seolleung, "iphone-15-pro-screen-damage-replacement-2"],
    [seolleung, "iphone-15-pro-screen-touch-issue-replacement"],
    [seolleung, "iphone-15-screen-water-damage-no-display-repair"],
    [seolleung, "iphone-12-mini-battery-replacement"],
    [seolleung, "iphone-14-pro-battery-drain-replacement"],
    [seolleung, "iphone-15-pro-back-glass-damage-replacement-2"],
    [seolleung, "iphone-13-pro-camera-lens"],
    [gangbyeon, "iphone-16-pro-screen-damage-replacement-2"],
    [gangbyeon, "iphone-13-battery-swelling-boot-issue-repair"],
    [gangbyeon, "iphone-16-display-touch-2/"],
  ]) {
    const link = `/repair-cases/${slug}"`
    assert.ok(section.includes(link), slug)
    assert.equal(page.split(link).length - 1, 1, slug)
  }
})

test("the legacy Cafe link points directly to Seolleung without rerouting other stores", async () => {
  const { default: config } = await import("../next.config.mjs")
  const redirects = await config.redirects()
  assert.deepEqual(redirects.filter((r) => r.source === "/store/store_5.asp"), [
    { source: "/store/store_5.asp", destination: "/branches/seolleung", statusCode: 301 },
  ])
  assert.equal(redirects.find((r) => r.source === "/store/store_gb.asp")?.destination, "/branches/gangbyeon")
  assert.equal(redirects.filter((r) => r.destination === "/branches/seolleung").length, 1)
})

test("the home hero and iPhone guide link to branches before the case list", () => {
  const page = path => readFileSync(new URL("../src/app/" + path, import.meta.url), "utf8")
  const home = page("page.js").split('className="home-hero-buttons"')[0]
  for (const slug of ["gangbyeon", "seolleung", "sindorim"]) {
    assert.ok(home.includes('href="/branches/' + slug + '"'))
  }
  const intro = page("repair-services/[slug]/page.js").split('<AssistantDiscovery kind=')[0]
  assert.ok(intro.includes('service.slug === "iphone" && activeBranches.length > 0'))
  assert.ok(intro.includes('className="iphone-branch-links"'))
  assert.ok(intro.includes('href={`/branches/${seo.slug}`}'))
  assert.ok(intro.includes("seo.iphoneVisitLabel"))
})

test("the Seolleung update preserves the other branches and branch directory dates", () => {
  const sitemapSource = readFileSync(
    new URL("../src/app/sitemap.js", import.meta.url),
    "utf8",
  )

  assert.match(
    sitemapSource,
    /BRANCH_CONTENT_LAST_MODIFIED = new Date\("2026-11-04T00:00:00\+09:00"\)/,
  )
  const overrides = sitemapSource.match(/const BRANCH_PAGE_UPDATES = \{([^}]+)\}/)?.[1]
  assert.ok(overrides)
  assert.ok(overrides.includes('seolleung: new Date("2027-01-01")'))
  assert.ok(sitemapSource.includes('BRANCH_DIRECTORY_UPDATED = new Date("2026-12-26T09:42:00+09:00")'))
  assert.ok(sitemapSource.includes('lastModified: BRANCH_DIRECTORY_UPDATED,'))
  assert.ok(sitemapSource.includes('getMostRecentDate(latestCaseDate, HOME_BRANCH_LINKS_UPDATED)'))
  assert.ok(overrides.includes('gangbyeon: new Date("2026-12-26T09:42:00+09:00")'))
  assert.doesNotMatch(overrides, /sindorim/)
  assert.match(sitemapSource, /lastModified: BRANCH_PAGE_UPDATES\[slug\] \?\? BRANCH_CONTENT_LAST_MODIFIED/)
})
