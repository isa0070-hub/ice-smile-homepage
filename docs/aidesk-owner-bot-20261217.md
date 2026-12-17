# 아이스마일어게인 AI Desk 신규 전용 봇: 1단계 연결

기준일 2026-12-17. 새 봇 @ismileagain_aidesk_bot. 기존 텔레그램 접수 알림 봇은 별도 유지한다.

## 범위와 보안
- 독립 Supabase Edge Function: aideSK 고객정보 접근 기능 없는 `aidesk-owner-bot`.
- `GET /functions/v1/aidesk-owner-bot`: 설정 여부만 읽기 전용 확인.
- `POST`: Telegram의 `X-Telegram-Bot-Api-Secret-Token`을 확인하고 1:1 채팅의 `/start`만 처리한다.
- 기본 비활성. 현재 고객 문의 발송이나 사장님 답장 자동 저장 기능을 제공하지 않는다. 기능 준비 전에는 실제 고객 질문·답변을 입력하지 않는다.
- 기존 `TELEGRAM_BOT_TOKEN`/채팅방/webhook/polling/온라인 접수 설정을 변경하지 않는다.

## 운영자 비공개 설정 (Supabase Edge Functions → Secrets)
- `AI_DESK_OWNER_BOT_TOKEN`: 새 BotFather 토큰. 채팅/GitHub/브라우저 URL에는 절대 게시하지 않는다.
- `AI_DESK_OWNER_WEBHOOK_SECRET`: 별도의 32~256자 영숫자/밑줄/하이픈 암호. 예: Mac에서 `openssl rand -hex 24`로 생성.
- `AI_DESK_OWNER_BOT_ENABLED`: `true`.
- `AI_DESK_OWNER_TELEGRAM_USER_ID`: 소유자 개인 Telegram 숫자 ID. 최초에는 생략 가능; 처음 /start의 숫자 ID 회신 후 등록한다.

봇 토큰은 기존 알림 봇 토큰과 절대 섞지 않는다. 위 비밀값을 저장한 후 **신규 봇의 토큰에만** Telegram `setWebhook`을 설정한다:
- url: `https://lrgthpvydwpfjkczxwur.supabase.co/functions/v1/aidesk-owner-bot`
- secret_token: 위 `AI_DESK_OWNER_WEBHOOK_SECRET`과 동일
- allowed_updates: `["message"]`
- drop_pending_updates: 실수로 기존 알림을 삭제할 수 있으므로 **기본값(false)** 유지.

webhook 등록 후 새 봇과 1:1로 /start를 다시 보내면 계정 숫자 ID 또는 승인 문구가 온다. 등록되어 있는 개인 ID만 접근 가능하다.

## 아직 연결하지 않는 것
기존 AI Desk 상담 저장 DB, 온라인 문의, 텔레그램 발송, AI 답변 반환. 향후 새 봇 발송은 상담/접수 동의 검증과 발송 중복방지 DB 기록을 추가한 다음 별도 검증한다. PR #25는 Draft 유지, 운영 홈페이지 배포 금지.
