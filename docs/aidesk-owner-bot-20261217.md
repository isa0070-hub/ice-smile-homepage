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

## 2026-12-17 owner /start 확인 및 반환 준비

운영자가 새 봇의 1:1 대화에서 `/start`에 대해 '✅ 전용 봇 연결 확인'을 실제로 수신했다고 공유했다.
이는 등록된 Telegram 숫자 소유자 ID와 새 봇 비밀 웹훅이 맞다는 뜻이다. 소유자 숫자 ID는 이 문서에 기록하지 않는다.

다음 단계의 안전한 답장 파서 `parseOwnerReply`는 신규 AI Desk 봇 자신이 보낸
전용 '담당자 확인 요청' 메시지에 **허용된 소유자가 답장**한 경우만 후보로 식별한다.
현재는 파서를 고객 DB 저장·발신에 연결하지 않았다. DB의 메시지 ID 매핑,
중복 방지, 사전 동의, 고객 상담방 반환 및 자동 발송 검증 전까지 고객 메시지는 처리하지 않는다.

## 별도 전용 봇의 실제 메시지 왕복 시험 (2026-12-17)

기존 접수 알림이나 Production 홈페이지를 건드리지 않고 전용 봇만 대상으로 검증한다.
사장님이 **자신의 1:1 전용 봇**에 `/test`를 보내면 봇이
`🧪 [AI Desk 왕복 테스트]`라고 표시된 테스트 전용 메시지를 답장으로 전송한다.
그 메시지를 선택해 Telegram의 **답장(Reply)**으로 `테스트 답변 확인`을 보내면
새 웹훅이 소유자 개인 사용자 ID, 새 봇 자신의 발신 ID, 원래 메시지 ID,
정확한 테스트 문구를 검사한 뒤 `✅ [AI Desk 왕복 테스트 성공]` 메시지를 보낸다.

이 경로는 승인된 개인 계정 외 차단되며, **고객 문의나 상담 DB를 읽거나 쓰지 않는다.**
시험 성공은 새로운 Telegram 봇의 실제 양방향 네트워크 수신이 가능함만 입증한다.
고객별 접수 및 텔레그램 답장 → 원래 고객 AI 상담방 반영은 별도 게이트를 통과해야 한다.
