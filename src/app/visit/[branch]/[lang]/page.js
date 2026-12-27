import { labels, storyPath } from "@/lib/iphoneStories";
import { records, caseLabels } from "@/lib/visitCases";
import { notFound } from "next/navigation";
import Image from "next/image";
import VisitorDesk from "@/components/VisitorDesk";
import { getBranchLocalBusinessJsonLd } from "@/lib/branchSeo";
import { languages, locations, visitPath, getVisit, alternatesFor } from "@/lib/visitGuide";
import css from "./page.module.css";

const origin = "https://www.ismileagain.co.kr";
export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(locations).flatMap(branch => Object.keys(languages).map(lang => ({ branch, lang })));
}

export async function generateMetadata({ params }) {
  const { branch, lang } = await params;
  const guide = getVisit(branch, lang);
  if (!guide) notFound();
  const { title, description, photo, label } = guide;
  const canonical = visitPath(branch, lang);
  return {
    title: { absolute: title }, description,
    alternates: { canonical, languages: alternatesFor(branch) },
    openGraph: { title, description, url: canonical, siteName: "i-Smile Again",
      locale: {en:"en_US", ja:"ja_JP", "zh-Hans":"zh_CN"}[lang],
      images: [{url: photo, alt: label.alt}] },
  };
}

export default async function Visit({ params }) {
  const { branch, lang } = await params;
  const guide = getVisit(branch, lang);
  if (!guide) notFound();
  const { seo, label, item, times, title, description, phone, photo } = guide;
  const sibling = branch === "gangbyeon" ? "seolleung" : "gangbyeon";
  const shop = getBranchLocalBusinessJsonLd(seo);
  const graph = { "@context":"https://schema.org", "@graph": [shop,
    { "@type":"WebPage", url:origin + visitPath(branch,lang), name:title, description, inLanguage:lang,
      about:{"@id":shop["@id"]}, primaryImageOfPage:{"@type":"ImageObject", url:origin+photo} }] };
  return (
    <main lang={lang} className={css.wrap}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html:JSON.stringify(graph).replace(/</g, "\\u003c") }} />
      <nav className={css.bar} aria-label={label.guide}>
        <strong><svg aria-hidden="true" width="34" height="34" viewBox="0 0 36 36"><rect width="36" height="36" rx="12" fill="#095bde"/><path d="M9 19q9 14 18 0M13 11v2m10-2v2" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round"/></svg> i-Smile Again <span>{locations[branch]}</span></strong>
        <div>
          <a href={"/branches/"+branch} lang="ko">한국어</a>
          {Object.entries(languages).map(([code,name]) => (
            <a key={code} lang={code} hrefLang={code} href={visitPath(branch,code)} aria-current={lang===code?"page":undefined}>{name}</a>
          ))}
        </div>
      </nav>
      <div className={css.hero}>
        <section>
          <p className={css.eyebrow}>{label.independent}</p>
          <h1>{item.title}</h1>
          <p className={css.summary}>{label.services}</p>
          <p className={css.station}><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22S4 14 4 10a8 8 0 1 1 16 0c0 4-8 12-8 12Z"/><circle cx="12" cy="10" r="3"/></svg>{item.stop}</p>
          <div className={css.actions}>
            <a href="#desk">{label.request} ↘</a>
            <a href="#location">{label.directions}</a>
          </div>
        </section>
        <figure>
          <Image src={photo} alt={label.alt} width={1200} height={800} priority unoptimized />
          <figcaption>{{en:"AI illustration",ja:"AI生成イメージ","zh-Hans":"AI 生成示意图"}[lang]}</figcaption>
        </figure>
      </div>
      <section className={css.repairs}>
        <h2>{caseLabels[lang][0]}</h2>
        <div className={css.examples}>
          {Object.entries(records[branch]).map(([repair,entry],i) =>
            <a key={repair} href={visitPath(branch,lang)+"/"+repair}>
              <svg aria-hidden="true" viewBox="0 0 48 48" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                {i===2 ? <><path d="M15 11l2-8h14l2 8m-18 26 2 8h14l2-8m6-17v5"/><rect x="11" y="11" width="26" height="26" rx="8"/><path d="M24 17v7l5 3"/></> :
                  <><rect x={i?7:12} y="4" width={i?34:24} height="40" rx="6"/><path d="M20 39h8"/>{!i&&<path d="M21 9h6"/>}</>}
              </svg>
              <strong>{["iPhone","iPad","Apple Watch"][i]}</strong>
              <span>{entry[lang][0]}</span><b aria-hidden="true">↗</b>
            </a>)}
        </div>
      </section>
      <nav className={css.stories} aria-label={labels[lang][0]}>
        <strong>{labels[lang][0]}</strong>
        <a href={storyPath("iphone-screen",lang)}>iPhone 16 Pro · {labels[lang][7]} →</a>
        <a href={storyPath("iphone-battery",lang)}>iPhone 14 · {labels[lang][8]} →</a>
      </nav>
      <div id="location" className={css.location}>
        <section>
          <h2>{label.directions}</h2>
          <strong>{item.room}</strong><p>{item.way}</p>
          <div className={css.maps}><a href={seo.googleMap} rel="noreferrer" target="_blank">Google Maps ↗</a>
            <a href={seo.naverMap} rel="noreferrer" target="_blank">NAVER Map ↗</a></div>
          <div className={css.address}>
            <small>{label.taxi}</small>
            <address lang="ko">{seo.address1}<br/>{seo.address2} · {seo.name}</address>
          </div>
        </section>
        <section>
          <h2>{label.hours}</h2>
          <small>{label.time}</small>
          <dl>
            {times.map((time,i) => <div key={time}><dt>{i?label.sat:label.weekday}</dt><dd>{time}</dd></div>)}
          </dl>
          <p>{item.closed}</p>
          <a className={css.phone} href={"tel:"+phone.replaceAll(" ","")}>{phone}</a>
          <p>{label.other} · <a href={visitPath(sibling,lang)}>{locations[sibling]} →</a></p>
        </section>
      </div>
      <section className={css.info}>
        <h2>{label.what}</h2><p>{label.note}</p>
      </section>
      <VisitorDesk lang={lang} branch={branch} />
    </main>
  );
}
