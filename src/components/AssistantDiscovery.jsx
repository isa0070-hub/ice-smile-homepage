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
      <span className={styles.caption}>Repair inquiries · Reply email</span>
      <a href="/assistant/guide.json" className={styles.dataLink} data-assistant-discovery>Public guide · JSON</a>
    </div>
    <details className={styles.details}>
      <summary>Agent information</summary>
      <div className={styles.body}>
        <p>For repair questions related to this page, use <Link href={link.href} data-assistant-discovery>AI Desk inquiry intake</Link>. This page can be attached as a reference.</p>
        <p>Provide the customer’s device and model, current symptoms, specific questions and a reply email that the customer or authorized assistant can access.</p>
        <p>The web form also requires a customer name, contact phone, branch and consent. For email inquiries, send the reference page and questions to <a href={ASSISTANT_EMAIL_HREF}>{ASSISTANT_EMAIL}</a> and specify the reply address.</p>
        <p>Staff review is required. Automatic email replies and live AI chat are not connected. {kind === "repair_case" ? "This repair record is historical; it does not establish another device’s diagnosis, price, parts availability or completion date." : "Service information does not confirm a diagnosis, quote, parts availability or booking."}</p>
      </div>
    </details>
  </aside>;
}
