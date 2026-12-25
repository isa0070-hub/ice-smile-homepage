import { isPublicRepairCaseSlug } from "./publicRepairCases.js";

const appleFamilies = {
  iphone: ["아이폰", "iphone"],
  ipad: ["아이패드", "ipad"],
  macbook: ["맥북", "macbook"],
};

function normalize(value) {
  return String(value || "").normalize("NFKC").toLowerCase();
}

function getAppleFamilies(text) {
  return Object.entries(appleFamilies)
    .filter(([, terms]) => terms.some((term) => normalize(text).includes(term)))
    .map(([family]) => family);
}

// Use the recorded device/model before prose, which can mention other devices.
export function matchesServiceCase(item, service) {
  const terms = service?.caseTerms || [];
  if (terms.length === 0) return true;

  const deviceText = normalize([item?.device, item?.model].filter(Boolean).join(" "));
  const widerText = normalize([item?.title, item?.symptom].filter(Boolean).join(" "));
  if (appleFamilies[service?.slug]) {
    if (service.slug === "iphone" && /애플\s*워치|apple\s*watch/.test(deviceText)) return false;
    const primary = getAppleFamilies(deviceText);
    const families = primary.length ? primary : getAppleFamilies(widerText);
    return families.length === 1 && families[0] === service.slug;
  }

  const hasTerm = (text) => terms.some((term) => text.includes(normalize(term)));
  return hasTerm(deviceText) || (!deviceText && hasTerm(widerText));
}

function classifyComputerText(value) {
  const text = normalize(value)
    .replace(/노트북\s*(?:및|[·ㆍ/])\s*태블릿/g, " ");
  // Dedicated Apple and Surface families have their own service hubs.
  if (/아이폰|iphone|아이패드|ipad|맥북|macbook|서피스|surface/.test(text)) {
    return "other";
  }

  const tabletModel = /y700|요가\s*(?:탭|패드)|yoga\s*(?:tab|pad)|샤오신\s*패드|갤럭시\s*탭|galaxy\s*tab|\b(?:p11|p12|tb\d{3}[a-z0-9]*|sm-t\d+[a-z0-9]*)\b/.test(text);
  const notebookModel = /씽크패드|thinkpad|아이디어패드|ideapad|씽크북|thinkbook|lg\s*그램|lg\s*gram|갤럭시\s*북|galaxy\s*book|비보북|vivobook|젠북|zenbook|파빌리온|pavilion|엘리트북|elitebook|프로북|probook/.test(text);
  if (tabletModel && notebookModel) return "ambiguous";
  if (tabletModel) return "tablet";
  if (notebookModel) return "notebook";

  const tablet = /태블릿|테블릿|tablet/.test(text);
  const notebook = /노트북|notebook|laptop/.test(text);
  if (tablet && notebook) return "ambiguous";
  return tablet ? "tablet" : notebook ? "notebook" : null;
}

export function getComputerCaseKind(item) {
  const primary = classifyComputerText([item?.device, item?.model].filter(Boolean).join(" "));
  if (primary) return ["tablet", "notebook"].includes(primary) ? primary : null;
  const fallback = classifyComputerText([item?.title, item?.slug].filter(Boolean).join(" "));
  return ["tablet", "notebook"].includes(fallback) ? fallback : null;
}

export function getServiceCaseGroups(items, service) {
  const seen = new Set();
  const cases = (items || []).filter((item) => {
    if (!isPublicRepairCaseSlug(item?.slug) || seen.has(item.slug) || !matchesServiceCase(item, service)) return false;
    seen.add(item.slug);
    return true;
  });

  if (["lenovo", "notebook-tablet"].includes(service.slug)) {
    const prefix = service.slug === "lenovo" ? "레노버 " : "";
    return [
      { key: "notebook", title: `${prefix}노트북 수리사례` },
      { key: "tablet", title: `${prefix}태블릿 수리사례` },
    ].map((group) => ({
      ...group,
      cases: cases.filter((item) => getComputerCaseKind(item) === group.key).slice(0, 3),
    })).filter((group) => group.cases.length > 0);
  }

  return [{ key: "recent", title: "", cases: cases.slice(0, 6) }];
}

export function getServiceEvidenceSlugs(service) {
  return Array.from(new Set((service?.focusCases || []).flatMap((section) =>
    (section.links || []).flatMap(({ href }) => {
      if (!String(href || "").startsWith("/repair-cases/")) return [];
      try {
        const slug = decodeURIComponent(href.slice("/repair-cases/".length));
        return isPublicRepairCaseSlug(slug) ? [slug] : [];
      } catch {
        return [];
      }
    }),
  )));
}

// Native details panels keep historical cases available in the server HTML.
// Do not infer the device from a URL: older Apple Watch URLs can start with iphone-.
export function getIphoneModelGroups(items, service) {
  if (service?.slug !== "iphone") return [];
  const groups = new Map();
  const seen = new Set();
  for (const item of items || []) {
    if (!isPublicRepairCaseSlug(item?.slug) || !item.title?.trim() ||
        seen.has(item.slug) || !matchesServiceCase(item, service)) continue;
    const model = normalize(item.model).replace(/\s+/gu, "");
    const series = model.match(/^(?:(?:애플|apple))?(?:아이폰|iphone)?(\d{1,2}|se|x)/)?.[1];
    const key = series === "se" ? -1 : series === "x" ? 10 : Number(series || 0);
    const label = key === -1 ? "아이폰 SE" : key === 10 ? "아이폰 X·XS·XR" :
      key ? `아이폰 ${key} 시리즈` : "그 밖의 아이폰";
    if (!groups.has(key)) groups.set(key, { key, label, cases: [] });
    groups.get(key).cases.push(item);
    seen.add(item.slug);
  }
  return [...groups.values()].sort((a, b) => b.key - a.key);
}
