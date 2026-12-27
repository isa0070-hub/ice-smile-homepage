import Image from "next/image";
import { notFound } from "next/navigation";
import { stories, labels, storyPath } from "@/lib/iphoneStories";
import { languages, locations, visitPath, getVisit } from "@/lib/visitGuide";
import css from "../../../visit/[branch]/[lang]/page.module.css";
import styles from "./story.module.css";

export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(stories).flatMap(topic => Object.keys(languages).map(lang => ({ topic, lang })));
}

function read({topic,lang}) {
  if (!Object.hasOwn(stories,topic) || !Object.hasOwn(languages,lang)) notFound();
  const entry = stories[topic];
  return { topic, lang, story:entry[lang], photos:entry.photos, original:"/repair-cases/"+entry.source,
    url:code=>storyPath(topic,code), other:Object.keys(stories).find(key=>key!==topic) };
}

export async function generateMetadata({params}) {
  const { story, photos, lang, original, url } = read(await params);
  const title = story.title+" | i-Smile Again";
  return { title:{absolute:title}, description:story.lead,
    alternates:{canonical:url(lang), languages:{ko:original,...Object.fromEntries(Object.keys(languages).map(l=>[l,url(l)])),"x-default":url("en")}},
    openGraph:{title,description:story.lead,url:url(lang),type:"article",images:[{url:photos[0],alt:story.captions[0]}]} };
}

export default async function Story({params}) {
  const { story, photos, lang, original, url, other } = read(await params);
  const l = labels[lang];
  const schema = {"@context":"https://schema.org","@type":"Article",headline:story.title,description:story.lead,
    inLanguage:lang,image:photos,mainEntityOfPage:"https://www.ismileagain.co.kr"+url(lang),
    author:{"@type":"Organization",name:"i-Smile Again",url:"https://www.ismileagain.co.kr/"}};
  return <main className={css.wrap} lang={lang}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(schema).replace(/</g,"\\u003c")}}/>
    <nav className={css.bar} aria-label={l[0]}>
      <strong>i-Smile Again</strong>
      <div><a href={original} lang="ko">한국어</a>
        {Object.entries(languages).map(([code,name])=><a key={code} href={url(code)} lang={code} hrefLang={code} aria-current={lang===code?"page":undefined}>{name}</a>)}
      </div>
    </nav>
    <article className={styles.story}>
      <header><p className={css.eyebrow}>{l[0]} · Seoul</p><h1>{story.title}</h1><p>{story.lead}</p></header>
      <div className={styles.pair}>
        {photos.map((src,i)=><figure key={src}>
          <div><Image src={src} unoptimized fill priority={i===0} alt={story.captions[i]} style={{objectFit:"contain"}}/></div>
          <figcaption>{story.captions[i]}</figcaption>
        </figure>)}
      </div>
      {[story.findings,story.work,story.result].map((text,i)=><section key={l[i+1]} className={styles.step}>
        <span aria-hidden="true">0{i+1}</span><div><h2>{l[i+1]}</h2><p>{text}</p></div>
      </section>)}
      <a href={original} hrefLang="ko">{l[6]} ↗</a>
      <section className={styles.contact}><h2>{l[4]}</h2><p>{story.ask}</p><p>{l[5]}</p>
        <div>{Object.entries(locations).map(([key,name])=><a key={key} href={visitPath(key,lang)+"#desk"}>
          <strong>{name} ↗</strong><small>{getVisit(key,lang).item.stop}</small>
        </a>)}</div>
      </section>
      <a href={storyPath(other,lang)}>{stories[other][lang].title} →</a>
    </article>
  </main>;
}
