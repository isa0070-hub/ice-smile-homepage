import { notFound } from "next/navigation";
import { getVisit, languages, locations, visitPath } from "@/lib/visitGuide";
import { records, caseLabels } from "@/lib/visitCases";
import css from "../page.module.css";

export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(records).flatMap(branch =>
    Object.keys(languages).flatMap(lang =>
      Object.keys(records[branch]).map(repair => ({branch, lang, repair}))));

}

function details({ branch, lang, repair }) {
  const guide = getVisit(branch, lang);
  if (!guide || !Object.hasOwn(records[branch], repair)) notFound();
  const entry = records[branch][repair];
  const [title, description, tip] = entry[lang];
  const url = code => visitPath(branch, code) + "/" + repair;
  return { guide, title, description, tip, url, original: "/repair-cases/" + entry.slug };
}

export async function generateMetadata({ params }) {
  const route = await params;
  const { title, description, url, original } = details(route);
  const localized = Object.fromEntries(Object.keys(languages).map(l => [l,url(l)]));
  return { title: { absolute: title + " | i-Smile Again " + locations[route.branch] }, description,
    alternates: { canonical: url(route.lang), languages: { ...localized, ko:original, "x-default":url("en") } } };
}

export default async function Repair({ params }) {
  const route = await params;
  const { branch, lang } = route;
  const { guide, title, description, tip, url, original } = details(route);
  const [heading, report, prompt] = caseLabels[lang];
  const home = visitPath(branch, lang);
  return <main lang={lang} className={css.wrap}>
    <nav className={css.bar} aria-label={guide.label.guide}>
      <a href={home}>← i-Smile Again · {locations[branch]}</a>
      <div><a lang="ko" href={original}>한국어</a>
        {Object.entries(languages).map(([l,name]) => <a key={l} hrefLang={l} lang={l} href={url(l)} aria-current={l===lang?"page":undefined}>{name}</a>)}
      </div>
    </nav>
    <article className={css.record}>
      <p className={css.eyebrow}>{heading} · {guide.item.stop}</p>
      <h1>{title}</h1>
      <p>{description}</p>
      <a href={original} hrefLang="ko">{report} ↗</a>
      <section className={css.info}><h2>{prompt}</h2><p>{tip}</p></section>
      <p>{guide.item.way}</p>
      <div className={css.actions}>
        <a href={home+"#desk"}>{guide.label.request} ↗</a>
        <a href={home+"#location"}>{guide.label.directions}</a>
      </div>
    </article>
  </main>;
}
