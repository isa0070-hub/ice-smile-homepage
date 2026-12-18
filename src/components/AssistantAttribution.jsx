"use client";

import { useEffect, useRef } from "react";
import { trackAssistantEvent } from "@/lib/assistantAttribution";

export { trackAssistantEvent } from "@/lib/assistantAttribution";

// Mount once inside /assistant. Interactions are tracked explicitly by the
// page, so this component never adds a second document-level click listener.
export default function AssistantAttribution({ actor, branch }) {
  const visitStarted = useRef(false);

  useEffect(() => {
    if (visitStarted.current) return;

    // Delay until the next task so StrictMode's initial cleanup cancels the
    // first attempt rather than recording two visits during development.
    const timer = window.setTimeout(() => {
      visitStarted.current = true;
      void trackAssistantEvent("assistant_visit", { actor, branch });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [actor, branch]);

  return null;
}
