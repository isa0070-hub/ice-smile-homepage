import { stories, storyPath } from "@/lib/iphoneStories";
import { records } from "@/lib/visitCases";
import LanguageHint from "./LanguageHint";
import { languages, locations, visitPath } from "@/lib/visitGuide";
import styles from "./VisitLinks.module.css";

export default function VisitLinks({ branch, desk = false, caseSlug }) {
  const targets = branch ? [branch] : Object.keys(locations);
  if (!targets.every(b => Object.hasOwn(locations, b))) return null;
  const story = caseSlug && Object.keys(stories).find(key => stories[key].source === caseSlug);
  const repair = branch && caseSlug && Object.keys(records[branch]).find(key => records[branch][key].slug === caseSlug);
  const suffix = repair ? "/" + repair : desk ? "#desk" : "";
  return (
    <nav aria-label="외국어 방문 안내" className={styles.line}>
      <LanguageHint single={Boolean(branch)} />
      {targets.map(b => (
        <div key={b}>
          <strong lang="en">{locations[b]}</strong>
          {Object.entries(languages).map(([lang, name]) => (
            <a key={lang} href={story ? storyPath(story, lang) : visitPath(b, lang) + suffix} lang={lang} hrefLang={lang} aria-label={locations[b] + " · " + name}>{name}</a>
          ))}
        </div>
      ))}
    </nav>
  );
}
