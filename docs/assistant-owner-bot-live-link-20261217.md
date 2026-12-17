# 2026-12-17 AI Desk 전용 Telegram 사장 답변 연결 (2단계)

현재: 새 봇 `@ismileagain_aidesk_bot` 전용 Supabase Edge Function `aidesk-owner-bot` v10 배포.
기존 홈페이지 및 온라인 접수용 Telegram 봇·업무방은 **수정하지 않음**.
Draft PR #25는 Production main 미병합. 새로운 전용 봇은 사용자 본인의 1:1 Telegram 계정 연결 및 `/test` 실제 왕복이 확인되었다.

## 구현

- 별도 private outbox `private.assistant_owner_bot_outbox`: 접수 검증을 통과한 하나의 owner review에 대해 최대 한 번만 Telegram 발송 예약.
- 서비스 역할만 사용하는 RPC `public.assistant_owner_bot_outbox(text,jsonb)`의 `reserve`/`confirm`/`answer`.
- `reserve`: 사전 저장된 온라인 문의가 별도 Telegram 동의와 사용 가능한 원래 비공개 AI 상담방을 가지는지 확인.
- 알림에는 접수번호, 지점, 기기·모델, 확인할 질문만 포함. 별도의 이름·전화·이메일 필드는 전송하지 않음. 요약에 포함될 수 있는 일반 이메일/전화 패턴은 마스킹.
- Telegram 메시지 ID ↔ review ID를 원자적 별도 테이블에 저장. 소유자의 해당 메시지 `답장(Reply)`만 허용.
- `answer`: 소유자 개인 Telegram ID, 봇 발신 ID, 답장한 원본 메시지 ID, 사용 가능한 원래 상담방, 저장된 동의를 모두 다시 검사. 중복 재전송은 무해하며 이미 승인된 답변을 덮어쓰지 않음.
- 고객은 원래 비공개 AI 채팅방에서 `담당자 확인 답변`을 확인할 수 있다. 이메일 자동 발송/읽음 증명/예약 확인은 없음.
- 별도의 웹 접수 동의 없이 AI 일반 상담만 계속할 수 있다.
- 동의가 거절되면 새 상담 접수/Telegram 알림 없음. 고객 AI 비서에게 고객 본인 또는 적법한 대리인에게 명확한 동의를 요청하도록 안내하고, 거절 시 약 24시간 후 또는 다음 영업시간 재문의 권유. 전화나 이메일이 없으면 자동 알림 불가능. 브라우저 탭이 사라지면 기존 상담 키도 사라질 수 있으며 서버 세션 접근은 7일로 제한.

## DB / 검증 기록

Remote migration: `20261217054330 assistant_owner_bot_outbox_guarded`.
저장소 파일: `supabase/migrations/20261217054330_assistant_owner_bot_outbox_guarded.sql`.
추가 테이블은 RLS ON, anon/authenticated 접근 및 함수 실행 거부, service_role만 접근.
SQL DDL 롤백 시험과 실제 서비스 역할 트랜잭션 롤백 시험에서 `reserve → duplicate reserve → confirm → wrong-owner reject → answer → original room read → duplicate idempotence → changed-answer conflict` 완료.
롤백 후 실제 linked review/outbox/임시 고객 레코드 모두 0.
Supabase 보안/성능 advisor는 warning 이상 항목 없고 정보성 기존 항목만 보인다.

GitHub Action `AI Desk draft build check`에서 Telegram 계약 테스트, 온라인 접수 UI, owner link, ESLint, Next build 확인한다. CI에 쓰는 Supabase 키는 실제 키가 아닌 fixture만.

## 안전 기능 플래그 (Vercel PREVIEW의 지정 브랜치에서만)

- `ASSISTANT_CHAT_ENABLED=true`
- `ASSISTANT_OWNER_REVIEW_ENABLED=true`
- `ASSISTANT_OWNER_BOT_DISPATCH_ENABLED=true`
- 기존 서버 전용 `SUPABASE_SECRET_KEY`, `NEXT_PUBLIC_SUPABASE_URL`이 현재 Supabase 프로젝트를 가리켜야 한다.

Production에는 설정하거나 PR을 병합하지 않는다. 고객 확인이 필요한 테스트는 고객 본인이 제어하는 테스트 연락처로만 하며, 명시적 동의 없이 남의 고객 데이터를 사용하지 않는다.

상태 조회: `/admin/assistant-chat/owner-reviews`의 `새 AI Desk 전용 봇 상태 확인`. 이 화면은 구 봇과 전용 봇의 상태를 구분한다.

## Preview 수동 검증

1. Preview `/assistant`에서 테스트 상담 시작: 모델/증상 문의 후 AI 답변 확인.
2. `Prepare staff inquiry`에서 고객 본인 또는 권한 있는 테스트 계정의 실사용 가능한 이메일·전화·이름과 지점, 연락처·Telegram 처리 동의. 테스트임을 문의에 표시.
3. 발행된 문의가 정확한 원래 AI 상담방과 연결되는지 확인. 구 접수 알림은 예전과 동일하게 도착하고, 새 전용 봇으로 별도 확인 요청이 도착해야 한다.
4. 새 전용 봇이 발송한 확인 요청을 선택해 `답장(Reply)`으로 확인된 테스트 문구 입력. 다른 메시지에 보낸 답장 또는 미승인 사용자는 무시되어야 한다.
5. 30초 이내 또는 `담당자 답변 확인`을 눌러 원래 고객 상담방에서 답변 확인. 별도 상담방에는 표시되어서는 안 된다.
6. 재발송/중복 수신/오프라인/만료/거절 사례도 점검한다. 테스트 데이터는 관리자의 정상 삭제 절차로 정리한다.

## 장애 시

- Telegram 발송은 'at most once' 정책: 먼저 outbox에 예약한 뒤 발송한다. 네트워크 결과가 불확실하면 자동으로 재전송하지 않아 중복을 방지한다. 이 경우 기존 관리자 `/admin/assistant-chat/owner-reviews`에서 직접 확인한 답변을 저장할 수 있다.
- 전용 봇이 정상 동작하지 않으면 Preview의 `ASSISTANT_OWNER_BOT_DISPATCH_ENABLED`을 `false`로 바꾸고 재배포하면 자동 알림이 중지된다. 기존 온라인 접수 텔레그램은 계속 유지된다.
- 기존 정상 운영 중인 원 사이트 SEO, sitemap, RSS 및 실제 접수 알림을 수정하지 않는다.
