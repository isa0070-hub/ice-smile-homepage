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
  const { title, description, photo, item } = guide;
  const canonical = visitPath(branch, lang);
  return {
    title: { absolute: title }, description,
    alternates: { canonical, languages: alternatesFor(branch) },
    openGraph: { title, description, url: canonical, siteName: "i-Smile Again",
      locale: {en:"en_US", ja:"ja_JP", "zh-Hans":"zh_CN"}[lang],
      images: [{url: photo, alt: item.alt}] },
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
        <strong>i-Smile Again · {locations[branch]}</strong>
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
          <p className={css.station}>{item.stop}<br/>{item.room}</p>
          <div className={css.actions}>
            <a href="#desk">{label.request} ↘</a>
            <a href="#location">{label.directions}</a>
          </div>
        </section>
        <figure>
          <Image src={photo} alt={item.alt} width={branch==="seolleung"?1200:1280} height={branch==="seolleung"?900:720} priority unoptimized />
          <figcaption>{item.room}</figcaption>
        </figure>
      </div>
      <div id="location" className={css.location}>
        <section>
          <h2>{label.directions}</h2>
          <p>{item.way}</p>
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
        <h2>{label.what}</h2><p>{label.services}</p><p>{label.note}</p>
      </section>
      <section>
        <h2>{caseLabels[lang][0]}</h2>
        <div className={css.examples}>
          {Object.entries(records[branch]).map(([repair,entry]) =>
            <a key={repair} href={visitPath(branch,lang)+"/"+repair}>{entry[lang][0]} →</a>)}
        </div>
      </section>
      <VisitorDesk lang={lang} branch={branch} />
    </main>
  );
}
