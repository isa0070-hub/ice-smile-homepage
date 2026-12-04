#!/usr/bin/env python3
"""One approved, fixed-target mobile lab comparison. No token/file/HAR logging."""
import argparse
import asyncio
import json
import os
import shutil
import statistics
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from playwright.async_api import async_playwright

PRODUCTION = "https://www.ismileagain.co.kr"
PREVIEW = "https://ice-smile-homepage-2153omc2j-hwany-s-projects.vercel.app"
DEPLOYMENT_ID = "dpl_EP6s1dcWRtFdbxnc8Dt4XEjw8SaH"
TARGET_SHA = "ba1a489f259b0a794bf858361d6160a16138424c"
QA_REF = "refs/heads/codex/ai-repair-mobile-qa-20261203"
REPOSITORY = "isa0070-hub/ice-smile-homepage"
AUTH_HEADER = "x-vercel-trusted-oidc-idp-token"
AUDIENCE = "https://github.com/isa0070-hub"
PATHS = [
    "/repair-cases/macbook-pro-13-logic-board-water-damage-cleaning",
    "/branches/gangbyeon",
]
ROUNDS = 3
EXPECTED_SAMPLES = len(PATHS) * ROUNDS * 2
OBSERVE_MS = 10000
POST_SCROLL_MAX_MS = 45000
POST_SCROLL_MAX_STEPS = 100
POST_SCROLL_STEP_DELAY_MS = 250
POST_SCROLL_IMAGE_WAIT_MS = 12000
OVERFLOW_TOLERANCE_PX = 1

OBSERVER = r"""(() => {
  const out = window.__mobileQA = {lcp: null, cls: 0, session: null,
    shifts: [], errors: [], supported: PerformanceObserver.supportedEntryTypes};
  const observers = [];
  window.__mobileQAStop = () => observers.forEach(observer => observer.disconnect());
  try {
    const observer = new PerformanceObserver(list => {
      for (const e of list.getEntries()) out.lcp = {
        startTime: e.startTime, size: e.size,
        elementTag: e.element?.tagName || null
      };
    });
    observer.observe({type: 'largest-contentful-paint', buffered: true});
    observers.push(observer);
  } catch (e) { out.errors.push('lcp-observer-failed'); }
  try {
    const observer = new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue;
        if (out.session && e.startTime - out.session.last < 1000 &&
            e.startTime - out.session.first < 5000) {
          out.session.value += e.value; out.session.last = e.startTime;
        } else out.session = {value: e.value, first: e.startTime, last: e.startTime};
        out.cls = Math.max(out.cls, out.session.value);
        out.shifts.push({time: e.startTime, value: e.value});
      }
    });
    observer.observe({type: 'layout-shift', buffered: true});
    observers.push(observer);
  } catch (e) { out.errors.push('cls-observer-failed'); }
})();"""

COLLECT = r"""() => ({
  ...window.__mobileQA,
  observedUntil: performance.now(), title: document.title,
  h1: [...document.querySelectorAll('h1')].map(n => n.textContent.trim()),
  canonical: document.querySelector('link[rel="canonical"]')?.href || null,
  readyState: document.readyState,
  images: [...document.images].map(img => {
    const r = img.getBoundingClientRect();
    return {complete: img.complete, naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
      inViewport: r.y < innerHeight && r.y + r.height > 0 &&
        r.x < innerWidth && r.x + r.width > 0};
  })
})"""

PAGE_LAYOUT = r"""tolerance => {
  const root = document.documentElement;
  const body = document.body;
  const viewportWidth = root.clientWidth;
  const rendered = element => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 &&
      style.display !== 'none' && style.visibility !== 'hidden';
  };
  const captions = [...document.querySelectorAll('figcaption')].map((element, index) => {
    const rect = element.getBoundingClientRect();
    const visible = rendered(element);
    return {index, rendered: visible, textLength: element.textContent.trim().length,
      width: rect.width, clientWidth: element.clientWidth, scrollWidth: element.scrollWidth,
      localOverflowPx: visible ? Math.max(0, element.scrollWidth - element.clientWidth) : 0,
      viewportOverflowPx: visible ? Math.max(0, -rect.left, rect.right - viewportWidth) : 0};
  });
  const images = [...document.images].map((img, index) => {
    const rect = img.getBoundingClientRect();
    return {index, rendered: rendered(img), complete: img.complete,
      naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight,
      inViewport: rect.y < innerHeight && rect.bottom > 0 &&
        rect.x < viewportWidth && rect.right > 0};
  });
  const scrollWidth = Math.max(root.scrollWidth, body?.scrollWidth || 0);
  const scrollHeight = Math.max(root.scrollHeight, body?.scrollHeight || 0);
  const overflowElements = scrollWidth > viewportWidth + tolerance
    ? [...document.querySelectorAll('body *')].map((element, index) => {
        const rect = element.getBoundingClientRect();
        return {index, tag: element.tagName, rendered: rendered(element),
          left: rect.left, right: rect.right};
      }).filter(item => item.rendered &&
        (item.left < -tolerance || item.right > viewportWidth + tolerance)).slice(0, 40)
    : [];
  return {observedAt: performance.now(), scrollY, viewportWidth, viewportHeight: innerHeight,
    scrollWidth, scrollHeight, horizontalOverflowPx: Math.max(0, scrollWidth - viewportWidth),
    atBottom: scrollY + innerHeight >= scrollHeight - tolerance,
    captions, images, overflowElements};
}"""


async def audit_full_page(page, target, path):
    """Read-only scroll after initial metrics are frozen; no clicks or navigation."""
    started_at = now()
    deadline = asyncio.get_running_loop().time() + POST_SCROLL_MAX_MS / 1000
    checkpoints = []
    seen_images = set()
    max_page_overflow = 0
    overflow_elements_at_max = []
    caption_overflow_indexes = set()
    bottom_checks = 0

    async def inspect():
        nonlocal max_page_overflow, overflow_elements_at_max
        if page.url != target:
            raise RuntimeError("Target changed during post-scroll audit")
        snapshot = await page.evaluate(PAGE_LAYOUT, OVERFLOW_TOLERANCE_PX)
        seen_images.update(i["index"] for i in snapshot["images"] if i["inViewport"])
        if snapshot["horizontalOverflowPx"] > max_page_overflow:
            max_page_overflow = snapshot["horizontalOverflowPx"]
            overflow_elements_at_max = snapshot["overflowElements"]
        caption_overflow_indexes.update(c["index"] for c in snapshot["captions"]
            if max(c["localOverflowPx"], c["viewportOverflowPx"]) > OVERFLOW_TOLERANCE_PX)
        return snapshot

    for _ in range(POST_SCROLL_MAX_STEPS):
        if asyncio.get_running_loop().time() >= deadline:
            raise RuntimeError("Full-page scroll time bound reached")
        snapshot = await inspect()
        checkpoints.append({key: snapshot[key] for key in
            ("scrollY", "scrollHeight", "scrollWidth", "horizontalOverflowPx", "atBottom")})
        bottom_checks = bottom_checks + 1 if snapshot["atBottom"] else 0
        if bottom_checks >= 2:
            break
        # Overlapping viewports trigger ordinary lazy image loading without clicks.
        await page.evaluate("() => window.scrollTo({left:0, top:Math.min(scrollY + innerHeight * 0.75, document.documentElement.scrollHeight), behavior:'instant'})")
        await page.wait_for_timeout(POST_SCROLL_STEP_DELAY_MS)
    else:
        raise RuntimeError("Full-page scroll step bound reached")

    image_deadline = min(deadline, asyncio.get_running_loop().time() + POST_SCROLL_IMAGE_WAIT_MS / 1000)
    while any(i["rendered"] and not i["complete"] for i in snapshot["images"]):
        if asyncio.get_running_loop().time() >= image_deadline:
            break
        await page.wait_for_timeout(POST_SCROLL_STEP_DELAY_MS)
        snapshot = await inspect()
    final = await inspect()
    canonical = await page.evaluate("() => document.querySelector('link[rel=canonical]')?.href")
    if page.url != target or canonical != PRODUCTION + path or not final["atBottom"]:
        raise RuntimeError("Post-scroll target or full-page coverage changed")
    return {"started_at": started_at, "completed_at": now(), "audit_complete": True,
        "phase": "Read-only full-page scroll after initial LCP/CLS observer shutdown",
        "included_in_initial_lcp_cls": False, "scroll_checkpoints": checkpoints,
        "maximum_horizontal_overflow_px": max_page_overflow,
        "overflow_elements_at_max": overflow_elements_at_max,
        "caption_overflow_indexes": sorted(caption_overflow_indexes),
        "caption_overflow_count": len(caption_overflow_indexes),
        "rendered_caption_count": sum(c["rendered"] for c in final["captions"]),
        "rendered_image_count": sum(i["rendered"] for i in final["images"]),
        "rendered_images_not_seen_in_viewport": [i["index"] for i in final["images"]
            if i["rendered"] and i["index"] not in seen_images],
        "broken_rendered_image_count": sum(i["rendered"] and i["complete"] and
            i["naturalWidth"] == 0 for i in final["images"]),
        "pending_rendered_image_count": sum(i["rendered"] and not i["complete"]
            for i in final["images"]),
        "seen_image_indexes": sorted(seen_images), "final_layout": final}


def now():
    return datetime.now(timezone.utc).isoformat()


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def origin(url):
    try:
        parsed = urlsplit(url)
        if parsed.username or parsed.password:
            return None
        return parsed.scheme, parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80)
    except (TypeError, ValueError):
        return None


def scoped_headers(url, original, token):
    headers = [{"name": k, "value": str(v)} for k, v in original.items()
               if k.lower() != AUTH_HEADER]
    if token and origin(url) == origin(PREVIEW):
        headers.append({"name": AUTH_HEADER, "value": token})
    return headers


def require_workflow_context():
    if any("__SET_VERIFIED_" in value for value in (PREVIEW, DEPLOYMENT_ID, TARGET_SHA)):
        raise RuntimeError("Verified immutable Preview target is not set; no requests made")
    expected = {"GITHUB_ACTIONS": "true", "GITHUB_REPOSITORY": REPOSITORY,
                "GITHUB_REF": QA_REF, "GITHUB_EVENT_NAME": "push"}
    if any(os.environ.get(k) != v for k, v in expected.items()):
        raise RuntimeError("Unexpected workflow context; no requests made")
    event_path = os.environ.get("GITHUB_EVENT_PATH")
    event = json.loads(Path(event_path).read_text()) if event_path else {}
    if event.get("head_commit", {}).get("message") != "Run approved mobile QA":
        raise RuntimeError("Approved run marker missing; no requests made")


def get_github_oidc_token():
    """Mint GitHub's own job identity; do not copy any Vercel/user credential."""
    request_url = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_URL", "")
    request_token = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN", "")
    parts = urlsplit(request_url)
    if (parts.scheme != "https" or not parts.hostname or
        not parts.hostname.endswith(".actions.githubusercontent.com") or
        parts.username or parts.password or not request_token):
        raise RuntimeError("GitHub OIDC environment unavailable")
    query = [(k, v) for k, v in parse_qsl(parts.query) if k != "audience"]
    query.append(("audience", AUDIENCE))
    request_url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), ""))
    req = Request(request_url, headers={"Authorization": "bearer " + request_token})
    class NoRedirect(HTTPRedirectHandler):
        def redirect_request(self, request, fp, code, msg, headers, newurl):
            return None
    try:
        with build_opener(NoRedirect()).open(req, timeout=20) as response:
            result = json.load(response)
        token = result.get("value")
        if not isinstance(token, str) or token.count(".") != 2:
            raise ValueError("Missing token")
        # Never print, save, or place this value in subprocess arguments.
        return token
    except Exception:
        raise RuntimeError("GitHub OIDC acquisition failed") from None


async def sample(pw, chrome, out_dir, mode, path, round_no):
    base = PREVIEW if mode == "preview" else PRODUCTION
    target = base + path
    key = f"{mode}--{path.strip('/').replace('/', '--')}--run-{round_no}"
    result = {"key": key, "mode": mode, "path": path, "run": round_no,
              "started_at": now(), "requested_url": target,
              "page_error_count": 0, "image_error_count": 0,
              "error_count_scope": "Whole sample, including separate post-initial scroll audit",
              "measurement_phase": "initial_load",
              "authentication_header_policy": "Exact immutable Preview origin only"}
    browser = None
    token = None
    interception_errors = []
    try:
        if mode == "preview":
            token = await asyncio.to_thread(get_github_oidc_token)
        browser = await pw.chromium.launch(executable_path=chrome, headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage"])
        result["browser_version"] = browser.version
        ua = ("Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 "
              f"(KHTML, like Gecko) Chrome/{browser.version} Mobile Safari/537.36")
        context = await browser.new_context(viewport={"width": 390, "height": 844},
            device_scale_factor=1, is_mobile=True, has_touch=True, user_agent=ua,
            locale="ko-KR", timezone_id="Asia/Seoul", color_scheme="light",
            service_workers="block")
        await context.add_init_script(script=OBSERVER)
        page = await context.new_page()
        cdp = await context.new_cdp_session(page)

        async def paused(event):
            # CDP Fetch.continueRequest overrides affect this request only.
            # Every redirect is intercepted separately. No context/global header.
            request = event["request"]
            headers = scoped_headers(request["url"], request.get("headers", {}), token)
            try:
                await cdp.send("Fetch.continueRequest", {
                    "requestId": event["requestId"], "headers": headers})
            except Exception:
                interception_errors.append("request-interception-failed")
                try:
                    await cdp.send("Fetch.failRequest", {
                        "requestId": event["requestId"], "errorReason": "Aborted"})
                except Exception:
                    pass

        cdp.on("Fetch.requestPaused", paused)
        # Same interception overhead on production and preview samples.
        await cdp.send("Fetch.enable", {"patterns": [{"urlPattern": "*", "requestStage": "Request"}]})
        await cdp.send("Network.enable")
        await cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})
        await cdp.send("Network.emulateNetworkConditions", {"offline": False,
            "latency": 150, "downloadThroughput": 200000,
            "uploadThroughput": 93750, "connectionType": "cellular4g"})
        await cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})

        def page_error(_error):
            result["page_error_count"] += 1

        def request_failed(req):
            if req.resource_type == "image":
                result["image_error_count"] += 1

        def response_seen(resp):
            if resp.request.resource_type == "image" and resp.status >= 400:
                result["image_error_count"] += 1

        page.on("pageerror", page_error)
        page.on("requestfailed", request_failed)
        page.on("response", response_seen)
        response = await page.goto(target, wait_until="domcontentloaded", timeout=45000)
        result["status"] = response.status if response else None
        # Do not store a redirected login/callback URL or query string.
        if page.url != target or result["status"] != 200:
            raise RuntimeError("Target response or exact URL mismatch")
        initial = await page.evaluate("() => ({title:document.title, h1:document.querySelector('h1')?.textContent?.trim(), canonical:document.querySelector('link[rel=canonical]')?.href})")
        if (not initial.get("h1") or initial.get("canonical") != PRODUCTION + path or
            any(x in initial.get("title", "").lower() for x in ("login", "sign in", "authentication"))):
            raise RuntimeError("Protected login or unexpected page content")
        await page.wait_for_timeout(OBSERVE_MS)
        metrics = await page.evaluate(COLLECT)
        if page.url != target or metrics.get("canonical") != PRODUCTION + path:
            raise RuntimeError("Target changed during observation")
        result["performance"] = metrics
        result["lcp_ms"] = (metrics.get("lcp") or {}).get("startTime")
        result["cls"] = metrics.get("cls")
        result["broken_image_count"] = sum(i["complete"] and i["naturalWidth"] == 0
                                           for i in metrics["images"])
        result["pending_viewport_image_count"] = sum(i["inViewport"] and not i["complete"]
                                                     for i in metrics["images"])
        if result["lcp_ms"] is None or metrics["errors"] or interception_errors:
            raise RuntimeError("Incomplete browser measurement")
        result["initial_image_error_count"] = result["image_error_count"]
        result["initial_page_error_count"] = result["page_error_count"]
        # Freeze the original initial-load metrics before the first scroll.
        await page.evaluate("() => window.__mobileQAStop()")
        result["measurement_phase"] = "post_initial_scroll"
        result["post_scroll"] = await audit_full_page(page, target, path)
        result["post_scroll"]["image_error_count"] = (
            result["image_error_count"] - result["initial_image_error_count"])
        result["post_scroll"]["page_error_count"] = (
            result["page_error_count"] - result["initial_page_error_count"])
        if interception_errors:
            raise RuntimeError("Post-scroll interception incomplete")
        result["measurement_phase"] = "complete"
        result["success"] = True
    except Exception as error:
        result["success"] = False
        # Exception messages/network protocol payloads may include headers.
        # Only a class name is persisted; never serialize exception objects.
        result["error_class"] = type(error).__name__
        result["failure_reason"] = "Sample incomplete; inspect bounded status/content checks, not raw network logs"
    finally:
        token = None
        if browser:
            await browser.close()
    result["completed_at"] = now()
    write_json(out_dir / "runs" / f"{key}.json", result)
    return result


def summarize(results):
    groups = []
    for path in PATHS:
        row = {"path": path}
        for mode in ("production", "preview"):
            samples = [r for r in results if r["path"] == path and r["mode"] == mode and r["success"]]
            lcps = [r["lcp_ms"] for r in samples]
            shifts = [r["cls"] for r in samples]
            audits = [r["post_scroll"] for r in samples]
            row[mode] = {"successful_samples": len(samples), "lcp_ms": lcps, "cls": shifts,
                "lcp_median_ms": statistics.median(lcps) if lcps else None,
                "cls_median": statistics.median(shifts) if shifts else None,
                "cls_max": max(shifts) if shifts else None,
                "image_error_count": sum(r["image_error_count"] for r in samples),
                "broken_image_count": sum(r["broken_image_count"] for r in samples),
                "pending_viewport_image_count": sum(r["pending_viewport_image_count"] for r in samples),
                "page_error_count": sum(r["page_error_count"] for r in samples),
                "initial_image_error_count": sum(r["initial_image_error_count"] for r in samples),
                "initial_page_error_count": sum(r["initial_page_error_count"] for r in samples),
                "post_scroll": {
                    "completed_audits": sum(a["audit_complete"] for a in audits),
                    "maximum_horizontal_overflow_px": max(
                        (a["maximum_horizontal_overflow_px"] for a in audits), default=None),
                    "caption_overflow_count": sum(a["caption_overflow_count"] for a in audits),
                    "rendered_caption_counts": [a["rendered_caption_count"] for a in audits],
                    "rendered_image_counts": [a["rendered_image_count"] for a in audits],
                    "broken_rendered_image_count": sum(a["broken_rendered_image_count"] for a in audits),
                    "pending_rendered_image_count": sum(a["pending_rendered_image_count"] for a in audits),
                    "image_error_count": sum(a["image_error_count"] for a in audits),
                    "page_error_count": sum(a["page_error_count"] for a in audits)}}
        before, after = row["production"], row["preview"]
        if before["lcp_median_ms"] and after["lcp_median_ms"]:
            row["lcp_median_change_ms"] = after["lcp_median_ms"] - before["lcp_median_ms"]
            row["lcp_median_change_percent"] = 100 * row["lcp_median_change_ms"] / before["lcp_median_ms"]
            row["cls_max_change"] = after["cls_max"] - before["cls_max"]
        groups.append(row)
    successful = sum(r["success"] for r in results)
    return {"completed_at": now(), "requested_samples": EXPECTED_SAMPLES, "observed_samples": len(results),
            "successful_samples": successful, "all_samples_complete": successful == EXPECTED_SAMPLES,
            "target_commit": TARGET_SHA, "deployment_id": DEPLOYMENT_ID,
            "production": PRODUCTION, "immutable_preview": PREVIEW,
            "initial_lcp_cls_scope": "10 seconds after DOMContentLoaded, before any scroll",
            "post_scroll_scope": "Separate read-only full-page layout and image audit; excluded from initial LCP/CLS",
            "groups": groups, "release_gate": "Manual review of complete paired results required; execution success is not release approval"}


def report_summary(out_dir, summary):
    write_json(out_dir / "summary.json", summary)
    print("MOBILE_QA_SUMMARY_JSON_BEGIN", flush=True)
    print(json.dumps(summary, ensure_ascii=False), flush=True)
    print("MOBILE_QA_SUMMARY_JSON_END", flush=True)
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        lines = ["## Mobile QA measurements", "",
                 f"Target commit: `{TARGET_SHA}`", "",
                 f"Successful samples: {summary['successful_samples']}/{EXPECTED_SAMPLES}", "",
                 "| Path | Mode | Samples | Initial median LCP (ms) | Initial max CLS | Full-page overflow (px) | Caption overflows | Broken / pending images after scroll |",
                 "|---|---|---:|---:|---:|---:|---:|---:|"]
        for group in summary["groups"]:
            for mode in ("production", "preview"):
                row = group[mode]
                audit = row["post_scroll"]
                lines.append(f"| {group['path']} | {mode} | {row['successful_samples']} | "
                             f"{row['lcp_median_ms']} | {row['cls_max']} | "
                             f"{audit['maximum_horizontal_overflow_px']} | {audit['caption_overflow_count']} | "
                             f"{audit['broken_rendered_image_count']} / {audit['pending_rendered_image_count']} |")
        lines += ["", "Review full paired values and variability before deciding the release gate.",
                  "Initial LCP/CLS observers are stopped before the separate read-only full-page scroll audit.",
                  "Image and JavaScript errors are separated by phase in the summary JSON.",
                  "No artifact/cache upload or paid measurement API was used.", ""]
        with open(summary_path, "a", encoding="utf-8") as file:
            file.write("\n".join(lines))


async def run(args):
    require_workflow_context()
    chrome = shutil.which("google-chrome")
    if not chrome:
        raise RuntimeError("Runner's existing Google Chrome missing; no download attempted")
    args.out_dir.mkdir(parents=True, exist_ok=True)
    write_json(args.out_dir / "config.json", {"started_at": now(),
        "production": PRODUCTION, "immutable_preview": PREVIEW,
        "deployment_id": DEPLOYMENT_ID, "target_commit": TARGET_SHA,
        "qa_commit": os.environ.get("GITHUB_SHA"), "paths": PATHS, "runs_per_target_path": ROUNDS,
        "viewport": {"width": 390, "height": 844}, "dpr": 1, "cpu_slowdown": 4,
        "network": {"latency_ms": 150, "download_bps": 1600000, "upload_bps": 750000},
        "observe_ms_after_domcontentloaded": OBSERVE_MS, "fresh_browser_each_sample": True,
        "post_initial_scroll_audit": {"maximum_ms": POST_SCROLL_MAX_MS,
            "maximum_steps": POST_SCROLL_MAX_STEPS, "step_delay_ms": POST_SCROLL_STEP_DELAY_MS,
            "maximum_image_wait_ms": POST_SCROLL_IMAGE_WAIT_MS,
            "overflow_tolerance_px": OVERFLOW_TOLERANCE_PX,
            "included_in_initial_lcp_cls": False, "clicks_or_extra_navigations": False},
        "cache_disabled": True, "service_workers_blocked": True,
        "order": "Odd rounds production then preview; even rounds preview then production, for each path",
        "limitations": "Lab comparison only; initial 10-second post-DOM LCP/CLS followed by separate read-only scroll checks, not field CWV"})
    results = []
    async with async_playwright() as pw:
        for round_no in range(1, ROUNDS + 1):
            order = ("production", "preview") if round_no % 2 else ("preview", "production")
            for path in PATHS:
                for mode in order:
                    result = await sample(pw, chrome, args.out_dir, mode, path, round_no)
                    results.append(result)
                    write_json(args.out_dir / "results.json", results)
                    sample_log = {k: result.get(k) for k in
                        ("key", "status", "success", "lcp_ms", "cls", "measurement_phase", "error_class")}
                    if result.get("post_scroll"):
                        audit = result["post_scroll"]
                        sample_log["post_scroll"] = {k: audit[k] for k in
                            ("audit_complete", "maximum_horizontal_overflow_px", "caption_overflow_count",
                             "caption_overflow_indexes", "rendered_caption_count", "broken_rendered_image_count",
                             "pending_rendered_image_count", "rendered_image_count",
                             "rendered_images_not_seen_in_viewport", "image_error_count", "page_error_count")}
                        sample_log["post_scroll"]["scroll_checkpoint_count"] = len(audit["scroll_checkpoints"])
                        sample_log["post_scroll"]["seen_image_count"] = len(audit["seen_image_indexes"])
                        sample_log["post_scroll"]["overflow_elements_at_max"] = audit["overflow_elements_at_max"][:8]
                    print(json.dumps(sample_log), flush=True)
                    if not result["success"]:
                        report_summary(args.out_dir, summarize(results))
                        return 1  # Fail closed; no reauthentication loops or alternative routes.
    summary = summarize(results)
    report_summary(args.out_dir, summary)
    return 0 if summary["all_samples_complete"] else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out-dir", type=Path, required=True)
    args = parser.parse_args()
    try:
        sys.exit(asyncio.run(run(args)))
    except Exception as error:
        print(json.dumps({"success": False, "error_class": type(error).__name__,
                          "reason": "Setup or workflow identity validation failed"}), flush=True)
        sys.exit(1)
