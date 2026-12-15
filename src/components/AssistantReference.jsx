"use client";

import { useEffect, useRef } from "react";
import styles from "@/app/assistant/page.module.css";

export default function AssistantReference({ children }) {
  const detailsRef = useRef(null);
  useEffect(() => {
    const revealTarget = () => {
      let id;
      try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { return; }
      if (!id) return;
      const target = document.getElementById(id);
      const details = detailsRef.current;
      if (!target || !details?.contains(target)) return;
      details.open = true;
      window.requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
    };
    revealTarget();
    window.addEventListener("hashchange", revealTarget);
    return () => window.removeEventListener("hashchange", revealTarget);
  }, []);
  return <details ref={detailsRef} id="public-guide" className={styles.deskReference}>
    <summary lang="en"><span>Repair reference</span><small>Registered guidance · Branches · Korean</small></summary>
    <div className={styles.deskReferenceBody} lang="ko">{children}</div>
  </details>;
}
