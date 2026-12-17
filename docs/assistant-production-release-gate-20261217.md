# AI Desk 운영 홈페이지 정식 배포 전 검증 및 전환 기록

기준: 2026-12-17, PR #25 (미리보기 전용 개발 브랜치).
운영 주소: `https://www.ismileagain.co.kr/assistant`.
현재 운영 `main`에는 AI Desk 페이지가 없고, **정식 공개 배포는 아직 되지 않았다**.

## 검증 완료
- 아이맥 AI 상담 워커 → Supabase 비공개 대화 → 고객 AI 답변의 실제 시험.
- 별도 `@ismileagain_aidesk_bot` Telegram 문의·담당자 답장, 안전한 분류 요약 및 내부 메모 저장 실제 시험.
- 고객 동의를 받은 별도 접수·답변 반환 경로의 API/DB 테스트.
- GitHub Preview 빌드, 대상 코드 검사, 기존 온라인 문의/텔레그램 접수/SEO/수리사례 회귀 검사.
- 새 Supabase DB는 기존 자료 변경 없이 추가 스키마로 적용되어 있으며 신규 봇 전용 Edge Function이 별도 운영 중.
- PR #25는 여전히 Draft이며 Production `main`에 미병합. 비교 시 기존 `main`의 선릉 검색 관련 3개 커밋을 반드시 유지해야 함.

## 현재 정식 운영 차단 요인 (미해결)

1. **Production Vercel 환경변수의 실제 설정값을 읽거나 변경할 수 없음.**
   사용자가 앞서 설정한 두 환경변수는 Preview 브랜치에만 지정됨. Secret 값은 UI에서 다시 표시되지 않음.
2. **운영 아이맥 워커가 현재 Preview 주소 `...vercel.app/api/assistant-chat/worker`에 연결됨.** 원래 Preview 워커 토큰을 운영 환경에 그대로 복사한다고 자동으로 운영 URL로 전환되는 것이 아님. 정식 운영용 서버 키와 엔드포인트를 별도로 검증하고 안전하게 전환해야 함.
3. PR #25는 **140개 변경 파일**로 운영 페이지·수리사례·온라인 접수·SEO 코드를 포함함. 최신 `main`의 선릉 검색/지점 개선 사항과 병합 후 회귀 검증이 완료되기 전에는 운영 브랜치 강제 업데이트나 자동 merge를 하지 말 것.
4. 운영 홈페이지의 실제 `/assistant`, `/api/assistant-chat/status`의 요청·응답 및 새 봇 확인 요청 → 고객 상담방 읽음 실전 시험이 아직 확인되지 않음.

## 단계별 정식 공개 전환

1. Vercel 설정에서 `Production`만 대상으로 다음 항목을 검토/준비한다. 값과 토큰은 **이슈·채팅·스크린샷에 절대 게시하지 않는다**.
   - `NEXT_PUBLIC_SUPABASE_URL`: 현재 승인된 Supabase 프로젝트 URL이 맞는지 확인.
   - `SUPABASE_SECRET_KEY`: 서버 전용 키, 외부 공개 금지. 이미 존재하면 변경하지 않는다.
   - `ASSISTANT_CHAT_WORKER_TOKEN`: 운영 워커와 동일하게 검증된 64자리 hex 비공개 키.
   - `ASSISTANT_CHAT_ENABLED=true`.
   - `ASSISTANT_OWNER_REVIEW_ENABLED=true` (고객이 별도 동의한 문의에만 사용).
   - `ASSISTANT_OWNER_BOT_DISPATCH_ENABLED=true`.
   - `ASSISTANT_CHAT_DIGEST_ENABLED=true`.
   - **최종 전환 스위치:** `ASSISTANT_AI_DESK_PRODUCTION_ENABLED=true`.
   위 값은 모두 Production에 필요한 경우만 설정. Preview 값을 바꾸거나 원래 `TELEGRAM_BOT_TOKEN`을 수정하지 않는다.
2. 새 운영 워커 endpoint/token을 기존 아이맥의 Preview 프로필과 별도로 검증한다. Live 서비스는 시작/중지 순서와 중단 시 롤백 수단을 갖추고 전환해야 한다. 임의로 다른 환경의 토큰을 재생성하거나 저장된 OpenClaw 인증/워크스페이스를 덮지 않는다.
3. 최신 `main` 지점·수리사례·sitemap/robots/RSS 변경 사항과 새 AI Desk 간의 충돌을 정리한 뒤 병합 테스트를 성공시킨다. 운영 사이트와 차이를 설명·검토하기 전 전체 PR을 덮어쓰지 않는다.
4. Vercel Production 배포 후 `/assistant` 실제 HTTP 응답을 확인하고 `/api/assistant-chat/status`에서 `available=true`를 확인한다.
5. 매장 자체의 명시적 동의가 있는 테스트 연락처로 예시 문의 1건 생성 → 신규 봇 도착 → 사장님 Reply → **같은 고객 상담방** 답변 조회. 기존 접수 알림, 관리자 접수, 지점 검색/SEO, 모바일 주요 화면 정상 여부를 확인한다.
6. 모든 검증 완료 후 네이버 블로그에 정식 주소 `https://www.ismileagain.co.kr/assistant?branch=gangbyeon` / `?branch=seolleung` 등 게시한다.

## 즉시 차단/롤백
- 운영 환경에서 문제가 확인되면 **`ASSISTANT_AI_DESK_PRODUCTION_ENABLED=false`** 저장 후 Production 재배포하여 고객 신규 채팅 접수를 닫는다. 고객 세션·기존 온라인 접수/텔레그램 설정을 삭제하지 않는다.
- 코드 자체 문제는 검증된 이전 Vercel Production 배포로 롤백하거나 GitHub에서 검토된 단일 변경만 되돌린다.
- Preview와 기존 접수용 텔레그램은 계속 유지하며 새 운영 워커 전환은 별도 검증 후 시행한다.
