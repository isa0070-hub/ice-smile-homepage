"use client";

import { useSyncExternalStore } from "react";

function subscribe(notify) {
  window.addEventListener("languagechange", notify);
  return () => window.removeEventListener("languagechange", notify);
}

const readLanguage = () => navigator.language.split("-")[0].toLowerCase();
const serverLanguage = () => "";

export default function LanguageHint({ single }) {
  const lang = useSyncExternalStore(subscribe, readLanguage, serverLanguage);
  return <span lang={lang || "ko"}>{(single ? {en:"Visitor guide",ja:"ご来店案内",zh:"到店指南"} : {en:"Choose your branch",ja:"店舗をお選びください",zh:"请选择门店"})[lang] || "Language"}</span>;
}
