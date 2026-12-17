"use strict";

// One-time, local-only setup for the NEW @ismileagain_aidesk_bot.
// No credential is printed, stored, or placed on a shell command line.
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");

const BOT = "ismileagain_aidesk_bot";
const WEBHOOK = "https://lrgthpvydwpfjkczxwur.supabase.co/functions/v1/aidesk-owner-bot";
const TOKEN_PATTERN = /^[0-9]{5,20}:[A-Za-z0-9_-]{20,}$/;
const tty = fs.openSync("/dev/tty", "r+");
const print = (s) => fs.writeSync(tty, String(s));

function enter(message) {
  print("\n" + message + "\nEnter를 누르면 계속해. Ctrl+C는 취소야. ");
  let c = Buffer.alloc(1);
  while (fs.readSync(tty, c, 0, 1, null) === 1) {
    if (c[0] === 3) throw new Error("작업 취소");
    if (c[0] === 13 || c[0] === 10) break;
  }
  print("\n");
}
const clipboard = () => execFileSync("/usr/bin/pbpaste", { encoding: "utf8", timeout: 4000 }).trim();
const copy = (s) => execFileSync("/usr/bin/pbcopy", { input: s, timeout: 4000 });

// Use macOS system curl, not Node fetch. Older shop Macs can have a Node TLS,
// proxy, or DNS mismatch even when Safari and the system certificate store work.
// Credentials stay in curl's stdin configuration, never the process arguments.
function curlJson(url, payload, additionalHeaders = {}, phase = "네트워크") {
  const quoted = (value) => '"' + String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r").replace(/\n/g, "\\n") + '"';
  const config = [
    "url = " + quoted(url),
    'request = "POST"',
    'header = "Content-Type: application/json"',
    ...Object.entries(additionalHeaders).map(([name, value]) => "header = " + quoted(name + ": " + value)),
    "data = " + quoted(JSON.stringify(payload)),
  ].join("\n") + "\n";
  let output;
  try {
    output = execFileSync("/usr/bin/curl", [
      "--silent", "--show-error", "--connect-timeout", "8",
      "--max-time", "15", "--proto", "=https", "--config", "-",
    ], {
      input: config, encoding: "utf8", timeout: 20000, maxBuffer: 65536,
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch {
    throw new Error(phase + " 연결에 실패했어 (DNS/TLS/프록시/방화벽 가능). 웹훅 설정은 진행하지 않았어.");
  }
  try { return JSON.parse(output); }
  catch { throw new Error(phase + " 응답을 JSON으로 확인하지 못했어. 웹훅 설정은 진행하지 않았어."); }
}
async function telegram(token, method, payload) {
  const body = curlJson("https://api.telegram.org/bot" + token + "/" + method, payload || {}, {}, "Telegram " + method);
  if (body?.ok !== true) throw new Error("Telegram " + method + " 요청 실패 (토큰 또는 API 응답 확인 필요)");
  return body.result;
}

async function main() {
  if (process.platform !== "darwin") throw new Error("매장 아이맥 macOS 전용 도우미야.");
  print("아이스마일어게인 AI Desk 새 봇만 연결할게. 기존 텔레그램 봇에는 접근하지 않아.\n");
  enter("BotFather에서 @"+ BOT +"의 새 API 토큰을 [복사]해. 토큰을 채팅에 올리면 안 돼.");
  const token = clipboard();
  if (!TOKEN_PATTERN.test(token)) throw new Error("클립보드에 올바른 봇 토큰이 없어.");
  const me = await telegram(token, "getMe");
  if (me?.username?.toLowerCase() !== BOT.toLowerCase()) throw new Error("새 AI Desk 봇이 아니야. 기존 봇을 건드리지 않았어.");
  print("✅ 새 봇 신원 확인: @" + BOT + "\n");

  const info = await telegram(token, "getWebhookInfo");
  if (info?.url && info.url !== WEBHOOK) throw new Error("이 새 봇에 다른 웹훅이 이미 있어. 보호를 위해 중단했어.");
  const secret = randomBytes(32).toString("hex");
  copy(secret);
  enter("Supabase Edge Function Secrets에서 AI_DESK_OWNER_WEBHOOK_SECRET 값을 방금 클립보드 내용으로 [교체 저장]해. 기존 접수 봇의 비밀값은 절대 수정하지 마.");

  // Verify the server is using THIS secret before telling Telegram to send updates.
  const verified = curlJson(WEBHOOK, { update_id: 0 }, {
    "X-Telegram-Bot-Api-Secret-Token": secret,
  }, "Supabase 신규 봇 웹훅");
  if (verified?.ok !== true) throw new Error("Supabase에 새 보안 암호가 아직 적용되지 않았어. 웹훅 등록은 하지 않았어.");
  print("✅ Supabase 새 봇 보안 암호 일치 확인\n");

  const installed = await telegram(token, "setWebhook", {
    url: WEBHOOK, secret_token: secret, allowed_updates: ["message"],
    drop_pending_updates: false, max_connections: 2,
  });
  if (installed !== true) throw new Error("텔레그램 웹훅 등록 결과를 확인하지 못했어.");
  const after = await telegram(token, "getWebhookInfo");
  if (after?.url !== WEBHOOK) throw new Error("웹훅 등록 주소가 예상과 달라. 확인이 필요해.");
  if (clipboard() === secret) copy("");
  print("\n✅ 새 AI Desk 봇 웹훅 등록 완료. 기존 봇은 변경하지 않았어.\n");
  print("이제 새 봇 1:1 채팅에 /start를 다시 보내서 숫자 사용자 ID를 확인해.\n");
  print("주의: 고객 문의 전달·사장 답변 반환은 아직 활성화되지 않았어.\n");
}

main().catch(error => {
  print("\n⛔ " + error.message + "\n");
  process.exitCode = 1;
}).finally(() => fs.closeSync(tty));
