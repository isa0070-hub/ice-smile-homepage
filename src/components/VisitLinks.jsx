import { languages, locations, visitPath } from "@/lib/visitGuide";
import styles from "./VisitLinks.module.css";

export default function VisitLinks({ branch, desk = false }) {
  const targets = branch ? [branch] : Object.keys(locations);
  if (!targets.every(b => Object.hasOwn(locations, b))) return null;
  return (
    <nav aria-label="외국어 방문 안내" className={styles.line}>
      {targets.map(b => (
        <div key={b}>
          {!branch && <strong lang="en">{locations[b]}</strong>}
          {Object.entries(languages).map(([lang, name]) => (
            <a key={lang} href={visitPath(b, lang) + (desk ? "#desk" : "")} lang={lang} hrefLang={lang} aria-label={locations[b] + " · " + name}>{name}</a>
          ))}
        </div>
      ))}
    </nav>
  );
}
