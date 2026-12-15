import Link from "next/link";
import { ASSISTANT_EMAIL, ASSISTANT_EMAIL_HREF } from "@/lib/assistantContact";
import { getAssistantDiscovery } from "@/lib/assistantDiscovery";
import styles from "./AssistantDiscovery.module.css";

export default function AssistantDiscovery({ kind, slug, branchSlug = "" }) {
  const link = getAssistantDiscovery({ kind, slug, branchSlug });
  if (!link) return null;
  return <aside className={styles.panel} lang="en" aria-label="AI assistant repair inquiry route">
    <div className={styles.row}>
      <Link href={link.href} className={styles.link} data-assistant-discovery>AI Desk <span aria-hidden="true">↗</span></Link>
      <span className={styles.caption}>Repair questions · Session chat</span>
      <a href="/assistant/guide.json" className={styles.dataLink} data-assistant-discovery>Public guide · JSON</a>
    </div>
    <details className={styles.details}>
      <summary>Agent information</summary>
      <div className={styles.body}>
        <p>For repair questions related to this page, open <Link href={link.href} data-assistant-discovery>AI Desk</Link> and check the current chat connection. This page can be attached as a reference.</p>
        <p>When chat is available, share the customer’s device, model, symptoms and specific questions. Replies stay in the private session; contact details are not required for general chat.</p>
        <p>Optional staff inquiries use a separate contact form. Email inquiries can be sent to <a href={ASSISTANT_EMAIL_HREF}>{ASSISTANT_EMAIL}</a> with a reply destination.</p>
        <p>{kind === "repair_case" ? "This repair record is historical; it does not establish another device’s diagnosis, price, parts availability or completion date." : "Service information does not confirm a diagnosis, quote, parts availability or booking."}</p>
      </div>
    </details>
  </aside>;
}
