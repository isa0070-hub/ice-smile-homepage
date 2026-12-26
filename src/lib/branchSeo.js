const BASE_URL = "https://www.ismileagain.co.kr"

export const ORGANIZATION_ID = `${BASE_URL}/#organization`

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) {
    return value
  }

  Object.values(value).forEach(deepFreeze)
  return Object.freeze(value)
}

// Owner confirmed 2026-12-18: Seolleung closes at 19:30 on weekdays.
// Keep the AI Desk, branch pages, Seolleung landing pages, and LocalBusiness
// structured data on this one value; other branches have their own hours.
const seolleungOpens = "10:30"
const seolleungCloses = "19:30"
export const seolleungWeekdayHours = `${seolleungOpens}~${seolleungCloses}`

// Slugs and NAP data are deliberately kept in code until the branches table has
// an immutable, unique slug column. Database rows may enrich presentation, but
// must not silently change the public entity represented by a branch URL.
export const branchSeo = deepFreeze({
  gangbyeon: {
    slug: "gangbyeon",
    dbNames: [
      "강변점",
      "강변역점",
      "아이스마일어게인 강변점",
      "아이스마일어게인 강변역점",
    ],
    phone: "02-3424-5295",
    name: "아이스마일어게인 강변점",
    iphoneVisitLabel: "광진구 아이폰 수리 · 강변점",
    shortName: "강변점",
    searchLabel: "강변",
    serviceAreaLabel: "강변·광진",
    address1: "서울특별시 광진구 광나루로56길 85",
    address2: "강변테크노마트 5층 B-20호",
    locality: "광진구",
    postalCode: "05116",
    geo: {
      latitude: 37.535689,
      longitude: 127.0958208,
    },
    naverMap: "https://map.naver.com/p/entry/place/31476004",
    googleMap: "https://www.google.com/maps?cid=7559912982983236622",
    talkUrl: "https://talk.naver.com/WCH5S2X",
    image: "/images/gangbyeon-branch.jpg",
    mapImage: "/images/map-gangbyeon.svg",
    visitInfo:
      "강변역 1번 출구 쪽 강변테크노마트 5층으로 오시면 됩니다.",
    businessHours: {
      weekdays: "월요일~금요일 10:30~19:00 / 토요일 10:00~18:00",
      closed: "매주 일요일·공휴일 및 매월 둘째·넷째 화요일 휴무",
    },
    h1: "광진구 아이폰 수리·아이패드 수리",
    title:
      "광진구 아이폰 수리·아이패드 수리 | 아이스마일어게인 강변점",
    description:
      "서울 광진구 강변역 1번 출구에서 도보 약 3분, 강변테크노마트 5층 B-20호에서 아이폰과 아이패드의 액정·유리·배터리를 수리합니다. 방문 전에 모델명과 증상을 알려 주시면 부품 재고와 예상 비용을 안내해 드립니다.",
    intro:
      "서울 광진구 구의동 강변테크노마트 5층에 있는 아이스마일어게인 강변점입니다. 아이폰·아이패드·맥북·서피스·노트북·태블릿의 액정 파손, 배터리 성능 저하, 충전 및 전원 불량을 점검합니다.",
    caseIntro: "강변역 1번 출구 인근 아이스마일어게인 강변점",
    visitAreas: [
      {
        name: "구의동",
        description:
          "구의역에서 지하철 2호선으로 한 정거장 거리인 강변역에서 내리세요. 1번 출구 쪽 강변테크노마트 5층 B구역 20호에서 수리를 접수합니다.",
      },
      {
        name: "광장동",
        description:
          "광장동에서 강변역 방면으로 오실 때는 강변테크노마트를 목적지로 설정하세요. 건물 안에서는 5층으로 올라와 B구역 20호를 찾으시면 됩니다.",
      },
      {
        name: "잠실",
        description:
          "잠실역에서는 지하철 2호선으로 강변역까지 이동한 뒤 1번 출구 쪽 강변테크노마트로 오시면 됩니다. 매장은 5층 B구역 20호에 있습니다.",
      },
      {
        name: "건대입구",
        description:
          "건대입구역에서는 지하철 2호선을 이용해 강변역에서 내리세요. 강변테크노마트 5층에서 B구역 표지판을 따라 20호로 방문하시면 됩니다.",
      },
      {
        name: "성수",
        description:
          "성수역에서는 지하철 2호선으로 강변역까지 이동할 수 있습니다. 성수에 별도 매장이 있는 것은 아니며, 수리 상담과 방문 접수는 강변테크노마트 5층 B구역 20호에서 진행합니다.",
      },
    ],
    services: [
      "아이폰 액정 및 배터리 수리",
      "아이폰 후면 유리 및 카메라 수리",
      "아이폰 침수 및 충전 불량 점검",
      "아이패드 액정 및 배터리 수리",
      "맥북 침수 및 전원 불량 점검",
      "서피스 액정 및 배터리 수리",
      "노트북 메인보드 정밀 수리",
    ],
    nearbyAreas: ["광진구", "구의동", "자양동", "광장동", "건대입구", "성수동", "잠실"],
  },

  seolleung: {
    slug: "seolleung",
    dbNames: ["선릉점", "아이스마일어게인 선릉점"],
    phone: "02-554-5295",
    name: "아이스마일어게인 선릉점",
    alternateName: "선릉아이폰수리 아이스마일어게인",
    iphoneVisitLabel: "강남 아이폰 수리 · 선릉점",
    shortName: "선릉점",
    searchLabel: "선릉",
    serviceAreaLabel: "강남·선릉",
    address1: "서울특별시 강남구 테헤란로 406",
    address2: "샹제리제센터 A동 406호",
    locality: "강남구",
    postalCode: "06192",
    geo: {
      latitude: 37.5043757,
      longitude: 127.0496732,
    },
    naverMap: "https://map.naver.com/p/entry/place/20557661",
    googleMap: "https://www.google.com/maps?cid=4236514501865583590",
    googleDirections: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent("서울특별시 강남구 테헤란로 406 샹제리제센터")}`,
    talkUrl: "https://talk.naver.com/WCH5S2X",
    image: "/images/seolleung-branch.jpg",
    mapImage: "/images/map-seolleung.svg",
    visitInfo:
      "선릉역 1번 출구에서 나오자마자 바로 옆 1분 거리에 위치하고 있습니다.",
    businessHours: {
      weekdays: `월요일~금요일 ${seolleungWeekdayHours}`,
      closed: "토요일·일요일, 공휴일·대체공휴일 휴무",
      breakTime: "브레이크타임 없음",
    },
    parkingInfo:
      "매장 등록 시 1시간 무료주차가 가능하며, 주차장 차량 높이는 2.3m로 제한됩니다.",
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
        opens: seolleungOpens,
        closes: seolleungCloses,
      },
    ],
    h1: "강남아이폰수리·강남아이패드수리",
    title:
      "강남아이폰수리·강남아이패드수리 | 아이스마일어게인 선릉점",
    description:
      `강남 아이폰·아이패드 수리 상담은 선릉역 1번 출구 인근 샹제리제센터 A동 406호 아이스마일어게인 선릉점. 액정·배터리·충전 불량 점검, 평일 ${seolleungWeekdayHours} 운영. 매장 등록 시 1시간 무료주차(차량 높이 2.3m 제한).`,
    intro:
      "아이스마일어게인 선릉점은 선릉역 1번 출구에서 1분 거리, 샹제리제센터 A동 406호에 있습니다. 강남·선릉 지역에서 아이폰·아이패드·맥북·애플워치·서피스·레노버 노트북·태블릿의 액정, 배터리, 충전, 침수 및 전원 불량을 점검하고 수리합니다.",
    caseIntro: "선릉역 1번 출구 인근 아이스마일어게인 선릉점",
    visitAreas: [
      {
        name: "선릉",
        description:
          "선릉역 1번 출구에서 나와 바로 옆 샹제리제센터 A동 406호로 방문하시면 됩니다.",
      },
      {
        name: "역삼",
        description:
          "역삼역과 테헤란로 업무지구에서는 지하철 2호선으로 선릉역까지 이동한 뒤 1번 출구를 이용할 수 있습니다.",
      },
      {
        name: "강남",
        description:
          "강남역 일대에서는 지하철 2호선으로 선릉역까지 이동해 1번 출구로 나오면 매장을 찾기 편리합니다.",
      },
      {
        name: "삼성",
        description:
          "삼성역과 코엑스 일대에서는 지하철 2호선으로 선릉역까지 이동하거나 테헤란로를 따라 방문할 수 있습니다.",
      },
      {
        name: "대치",
        description:
          "대치동에서는 출발 위치에 따라 선릉역 방면 대중교통을 이용한 뒤 1번 출구에서 방문할 수 있습니다.",
      },
      {
        name: "선정릉",
        description:
          "선정릉역에서는 수인분당선으로 선릉역까지 이동한 뒤 1번 출구를 이용할 수 있습니다.",
      },
    ],
    services: [
      "아이폰 액정 및 배터리 수리",
      "아이폰 후면 유리 및 카메라 수리",
      "아이폰 침수 및 충전 불량 점검",
      "아이패드 액정 및 유리 수리",
      "맥북 침수 및 전원 불량 점검",
      "애플워치 액정 및 배터리 수리",
      "서피스 액정 및 배터리 수리",
    ],
    nearbyAreas: ["강남구", "강남", "역삼동", "선릉", "삼성동", "대치동", "선정릉"],
  },

  sindorim: {
    slug: "sindorim",
    dbNames: ["신도림점", "아이스마일어게인 신도림점"],
    phone: "02-2111-8899",
    name: "아이스마일어게인 신도림점",
    shortName: "신도림점",
    searchLabel: "신도림",
    serviceAreaLabel: "신도림·구로",
    address1: "서울특별시 구로구 새말로 97",
    address2: "신도림테크노마트 9층 57-1번 기둥",
    locality: "구로구",
    postalCode: "08288",
    geo: {
      latitude: 37.506935,
      longitude: 126.8899177,
    },
    naverMap: "https://map.naver.com/p/entry/place/13486497",
    image: "/images/sindorim-branch.jpg",
    mapImage: "/images/sindorim-map-57-1.jpg",
    visitInfo:
      "신도림역에서 도보로 방문 가능한 신도림테크노마트 9층에 위치하고 있습니다.",
    businessHours: {
      weekdays: "월요일~토요일 10:30~19:00",
      closed: "매주 일요일 휴무",
      breakTime: "휴게시간 13:00~13:30",
    },
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: [
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
        ],
        opens: "10:30",
        closes: "13:00",
      },
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: [
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
        ],
        opens: "13:30",
        closes: "19:00",
      },
    ],
    h1: "신도림 아이폰·아이패드·노트북 수리",
    title:
      "신도림 아이폰·아이패드·노트북 수리 | 아이스마일어게인 신도림점",
    description:
      "신도림테크노마트 9층 57-1번 기둥에 위치한 아이스마일어게인 신도림점입니다. 아이폰·아이패드·노트북과 서피스 수리를 진행합니다.",
    intro:
      "아이스마일어게인 신도림점은 신도림테크노마트 9층 57-1번 기둥에 있습니다. 신도림·구로 지역에서 아이폰·아이패드·서피스·노트북·태블릿의 액정, 배터리, 충전 및 전원 불량을 점검하고 수리합니다.",
    caseIntro: "신도림테크노마트 9층 아이스마일어게인 신도림점",
    services: [
      "아이폰 액정 및 배터리 수리",
      "아이패드 액정 및 배터리 수리",
      "노트북 액정 및 전원 불량 점검",
      "서피스 액정 및 배터리 수리",
      "메인보드 정밀 점검 및 수리",
    ],
    nearbyAreas: ["신도림동", "구로동", "영등포", "목동", "문래동"],
  },
})

export const branchSlugs = Object.freeze(Object.keys(branchSeo))

function normalizePhone(value) {
  return String(value || "").replace(/\D/g, "")
}

function toInternationalPhone(value) {
  const phone = String(value || "").trim()
  return phone.startsWith("0") ? `+82-${phone.slice(1)}` : phone
}

function normalizeBranchName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, "")
    .trim()
}

export function getBranchSeo(slug) {
  return branchSeo[slug] || null
}

export function getBranchSeoByPhone(phone) {
  const normalizedPhone = normalizePhone(phone)

  if (!normalizedPhone) return null

  return (
    Object.values(branchSeo).find(
      (seo) => normalizePhone(seo.phone) === normalizedPhone,
    ) || null
  )
}

export function getBranchSeoByName(name) {
  const normalizedName = normalizeBranchName(name)

  if (!normalizedName) return null

  return (
    Object.values(branchSeo).find((seo) =>
      seo.dbNames.some(
        (candidate) => normalizeBranchName(candidate) === normalizedName,
      ),
    ) || null
  )
}

export function getBranchSeoForRecord(branch) {
  return (
    getBranchSeoByPhone(branch?.phone) || getBranchSeoByName(branch?.name)
  )
}

export function getBranchDisplayName(name) {
  return getBranchSeoByName(name)?.shortName || name
}

export function getBranchCanonicalUrl(seo) {
  return `${BASE_URL}/branches/${seo.slug}`
}

export function getBranchLocalBusinessId(seo) {
  return `${getBranchCanonicalUrl(seo)}#localbusiness`
}

export function getBranchDisplayData(seo, branch = {}) {
  const displayBranch = branch || {}

  return {
    id: displayBranch.id || seo.slug,
    slug: seo.slug,
    name: seo.shortName,
    phone: seo.phone,
    address1: seo.address1,
    address2: seo.address2,
    visit_info: displayBranch.visit_info || seo.visitInfo,
    business_hours: seo.businessHours || null,
    parking_info: seo.parkingInfo || null,
    naver_map: seo.naverMap,
    map_image: displayBranch.map_image || seo.mapImage,
    is_active: displayBranch.is_active ?? true,
    sort_order: displayBranch.sort_order ?? branchSlugs.indexOf(seo.slug),
  }
}

export function getBranchLocalBusinessJsonLd(seo) {
  const canonicalUrl = getBranchCanonicalUrl(seo)

  return {
    "@type": "LocalBusiness",
    "@id": getBranchLocalBusinessId(seo),
    name: seo.name,
    ...(seo.alternateName ? { alternateName: seo.alternateName } : {}),
    url: canonicalUrl,
    telephone: toInternationalPhone(seo.phone),
    parentOrganization: {
      "@id": ORGANIZATION_ID,
    },
    address: {
      "@type": "PostalAddress",
      streetAddress: [seo.address1, seo.address2].filter(Boolean).join(" "),
      addressLocality: seo.locality,
      addressRegion: "서울특별시",
      postalCode: seo.postalCode,
      addressCountry: "KR",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: seo.geo.latitude,
      longitude: seo.geo.longitude,
    },
    areaServed: seo.nearbyAreas.map((name) => ({
      "@type": "Place",
      name,
    })),
    knowsAbout: seo.services,
    image: new URL(seo.image, BASE_URL).href,
    hasMap: seo.naverMap,
    sameAs: [seo.naverMap, seo.googleMap].filter(Boolean),
    ...(seo.openingHoursSpecification
      ? { openingHoursSpecification: seo.openingHoursSpecification }
      : {}),
  }
}
