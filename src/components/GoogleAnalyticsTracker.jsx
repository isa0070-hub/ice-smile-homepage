"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { trackPaidAdAction } from "@/lib/adActionTracker";
import {
  createAdContactClickHandler,
  registerAdContactClickTracking,
} from "@/lib/adContactTracking";

const GA_MEASUREMENT_ID = "G-YELJDXWV3G";
const PHONE_LIST_OPEN_SESSION_KEY = "ismile_phone_list_open_ga";
let phoneListOpenSentInMemory = false;

const EXCLUDED_PATHS = [
  "/admin",
  "/morning",
  "/api",
];

function isExcludedPath(pathname = "") {
  return EXCLUDED_PATHS.some(
    (prefix) =>
      pathname === prefix ||
      pathname.startsWith(`${prefix}/`)
  );
}

function cleanLabel(value = "") {
  return String(value)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

function currentPageParameters() {
  const path = window.location.pathname;
  // The assistant uses in-memory question state. Keep its entire query and
  // inbound referrer out of ordinary GA events as well as assistant events.
  if (path === "/assistant" || path.startsWith("/assistant/")) {
    return { page_location: window.location.origin + path, page_path: path, page_referrer: "" };
  }
  return { page_location: window.location.href, page_path: path + window.location.search };
}

function sendGoogleEvent(eventName, parameters = {}, attempt = 0) {
  if (typeof window === "undefined") {
    return Promise.resolve(false);
  }

  if (typeof window.gtag === "function") {
    window.gtag("event", eventName, {
      ...parameters,
      page_title: document.title,
      ...currentPageParameters(),
      send_to: GA_MEASUREMENT_ID,
    });

    return Promise.resolve(true);
  }

  if (attempt >= 8) {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    window.setTimeout(() => {
      resolve(sendGoogleEvent(eventName, parameters, attempt + 1));
    }, 150);
  });
}

export function trackGoogleInquiryEvent(
  eventName,
  { formLocation = "unknown", preferredBranch = "" } = {}
) {
  const parameters = {
    form_location: cleanLabel(formLocation),
    preferred_branch: cleanLabel(preferredBranch),
  };

  void trackPaidAdAction(eventName, {
    formLocation: parameters.form_location,
    preferredBranch: parameters.preferred_branch,
  });

  return sendGoogleEvent(
    eventName,
    parameters
  );
}

export function trackGoogleLead(options = {}) {
  return trackGoogleInquiryEvent("generate_lead", options);
}

function hasPhoneListOpenInSession() {
  if (phoneListOpenSentInMemory) {
    return true;
  }

  try {
    return window.sessionStorage.getItem(PHONE_LIST_OPEN_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function markPhoneListOpenInSession() {
  phoneListOpenSentInMemory = true;

  try {
    window.sessionStorage.setItem(PHONE_LIST_OPEN_SESSION_KEY, "1");
  } catch {
    // 저장소를 사용할 수 없어도 분석 이벤트 전송은 계속합니다.
  }
}

function classifyContactClick(element) {
  if (!element || typeof window === "undefined") {
    return null;
  }

  if (element.closest("[data-assistant-discovery]")) return null;
  // Topic selection and the local question form are not phone/paid leads.
  // Explicit tel/contact links inside the guide still use the ordinary flow.
  if (element.closest("[data-assistant-interaction]") && !element.closest("a[href]")) return null;

  const dataElement = element.closest("[data-ga-contact]");
  const dataType = dataElement?.getAttribute("data-ga-contact");

  if (dataType === "phone_list_open") {
    return {
      eventName: "phone_list_open",
      contactType: "phone_list",
      linkUrl: "",
    };
  }

  if (dataType === "phone") {
    return {
      eventName: "phone_click",
      contactType: "phone",
      linkUrl: "",
    };
  }

  if (dataType === "naver_talk") {
    return {
      eventName: "naver_talk_click",
      contactType: "naver_talk",
      linkUrl: "",
    };
  }

  if (dataType === "kakao_talk") {
    return {
      eventName: "kakao_talk_click",
      contactType: "kakao_talk",
      linkUrl: "",
    };
  }

  if (dataType === "online_inquiry") {
    return {
      eventName: "online_inquiry_click",
      contactType: "online_inquiry",
      linkUrl: "",
    };
  }

  const anchor = element.closest("a[href]");
  const rawHref = anchor?.getAttribute("href") || "";
  const absoluteHref = anchor?.href || rawHref;

  const linkText = cleanLabel(element.textContent);
  const normalizedText = linkText
    .replace(/\s+/g, "")
    .toLowerCase();

  if (rawHref.toLowerCase().startsWith("tel:")) {
    return {
      eventName: "phone_click",
      contactType: "phone",
      linkUrl: absoluteHref,
    };
  }

  if (rawHref) {
    try {
      const url = new URL(rawHref, window.location.origin);
      const normalizedPath =
        url.pathname.replace(/\/+$/, "") || "/";

      if (
        url.hostname === "talk.naver.com" ||
        url.hostname.endsWith(".talk.naver.com")
      ) {
        return {
          eventName: "naver_talk_click",
          contactType: "naver_talk",
          linkUrl: url.href,
        };
      }

      if (
        url.hostname === "pf.kakao.com" ||
        url.hostname.endsWith(".pf.kakao.com")
      ) {
        return {
          eventName: "kakao_talk_click",
          contactType: "kakao_talk",
          linkUrl: url.href,
        };
      }

      if (
        url.origin === window.location.origin &&
        normalizedPath === "/contact"
      ) {
        return {
          eventName: "online_inquiry_click",
          contactType: "online_inquiry",
          linkUrl: url.href,
        };
      }
    } catch {
      // 잘못된 주소는 텍스트 기준으로 한 번 더 확인
    }
  }

  // 링크가 아닌 버튼으로 구현된 경우를 위한 보조 판별
  if (
    normalizedText.includes("네이버톡톡") ||
    normalizedText === "톡톡"
  ) {
    return {
      eventName: "naver_talk_click",
      contactType: "naver_talk",
      linkUrl: absoluteHref,
    };
  }

  if (
    normalizedText.includes("카카오톡") ||
    normalizedText === "카카오"
  ) {
    return {
      eventName: "kakao_talk_click",
      contactType: "kakao_talk",
      linkUrl: absoluteHref,
    };
  }

  if (normalizedText.includes("전화")) {
    return {
      eventName: "phone_click",
      contactType: "phone",
      linkUrl: absoluteHref,
    };
  }

  if (
    normalizedText.includes("온라인") &&
    normalizedText.includes("문의")
  ) {
    return {
      eventName: "online_inquiry_click",
      contactType: "online_inquiry",
      linkUrl: absoluteHref,
    };
  }

  return null;
}

export default function GoogleAnalyticsTracker() {
  const pathname = usePathname();
  const [isReady, setIsReady] = useState(false);

  const excluded = isExcludedPath(pathname);

  // 페이지 방문 기록
  useEffect(() => {
    if (
      !isReady ||
      excluded ||
      typeof window === "undefined" ||
      typeof window.gtag !== "function"
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      window.gtag("event", "page_view", {
        page_title: document.title,
        ...currentPageParameters(),
        send_to: GA_MEASUREMENT_ID,
      });
    }, 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [pathname, excluded, isReady]);

  // 전화·톡톡·온라인 문의 클릭 기록
  useEffect(() => {
    if (
      excluded ||
      typeof window === "undefined"
    ) {
      return;
    }

    const handleContactClick =
      createAdContactClickHandler({
        classifyContactClick,
        trackPaidAction: trackPaidAdAction,
        cleanLabel,
        hasPhoneListOpenInSession,
        markPhoneListOpenInSession,
        trackAnalytics(contactEvent, clickedElement) {
          if (typeof window.gtag !== "function") {
            return;
          }

          window.gtag(
            "event",
            contactEvent.eventName,
            {
              contact_type: contactEvent.contactType,
              link_text: cleanLabel(
                clickedElement.textContent
              ),
              link_url: contactEvent.linkUrl,
              page_title: document.title,
              ...currentPageParameters(),
              send_to: GA_MEASUREMENT_ID,
            }
          );
        },
      });

    return registerAdContactClickTracking(
      document,
      handleContactClick
    );
  }, [pathname, excluded]);
  
if (excluded) {
    return null;
  }

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="afterInteractive"
      />

      <Script
        id="google-analytics-init"
        strategy="afterInteractive"
        onReady={() => setIsReady(true)}
      >
        {`
          window.dataLayer = window.dataLayer || [];

          window.gtag = function () {
            window.dataLayer.push(arguments);
          };

          window.gtag("js", new Date());

          window.gtag("config", "${GA_MEASUREMENT_ID}", {
            send_page_view: false,
            ...(window.location.pathname === "/assistant" ? {
              page_location: window.location.origin + "/assistant",
              page_referrer: ""
            } : {}),
            allow_google_signals: false,
            allow_ad_personalization_signals: false
          });
        `}
      </Script>
    </>
  );
}
