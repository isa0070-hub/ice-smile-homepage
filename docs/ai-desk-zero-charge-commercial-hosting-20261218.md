# AI Desk: 상업용 사이트 추가 요금 없는 정식 배포 검증 (2026-12-18)

## 사실관계
- 현재 Vercel 팀 `hwany-s-projects`의 **Hobby Active**, 결제수단 미등록 상태가 사장님의 스크린샷에서 확인됨. Hobby는 상업적 이용 불허. Pro 업그레이드 및 결제 동의 없음.
- 기존 사이트는 `www.ismileagain.co.kr`, Next.js **16.3.3**, SSR, App Router, 서버 API, admin proxy, RLS 기반 Supabase, 전용 Telegram 봇, SEO/robots/sitemap/RSS 등 복합 기능을 사용함.
- **대안 후보: Netlify Free**. Netlify 공식 문서에 상업적 사용 가능 명시. 무료 계정은 **월 300 크레딧, 상한 강제 적용, 자동 추가 결제 없음**. 크레딧 소진 시 **사이트 전체가 일시 정지**되므로 정식 홈페이지에 바로 DNS 전환하면 안 됨.
- Netlify는 Next.js 13.5+를 zero-config OpenNext 어댑터로 지원하며, App Router, SSR, ISR, Route Handler, middleware, 이미지 최적화 기능을 설명함. 하지만 호환성을 우리 실사이트에서 **검증하지 않은 상태**.
- Cloudflare Workers Free도 추가 요금 없는 후보지만 무료 CPU 10ms/요청 제한이 있어 인증/동적 SSR이 많은 현재 앱에서는 먼저 실측이 필요함.

## 개발 접근 (원래 사이트 절대 보호)
- 격리 브랜치: `codex/ai-desk-free-commercial-host-eval-20261218`은 AI Desk Preview 코드로만 시작했으며 `main`에 아무 영향 없음.
- `netlify.toml`에 **빌드 명령어만** 선언. `next.config.mjs`의 기존 SEO·redirects·headers, 도메인 설정, Supabase, Telegram, DNS를 건드리지 않음.
- `NETLIFY=true` 변수는 빌드 단계에서만 자동 제공됨. Netlify Functions는 `URL`, `SITE_ID`, `SITE_NAME`을 런타임에 제공함. AI 모델 과금 차단과 신규봇 준비 판단, 관리자 동일출처 검사를 런타임 값으로도 검사하도록 **격리 브랜치만** 개선.
- 별도 테스트 `tests/assistantFreeCommercialHostingSafety.test.mjs`로 매장주 유료모델 승인 없는 Netlify Free(빌드, Functions)에서 Chat 모델 차단, Vercel Preview 기능 불변, Netlify Netlify.app 관리자 same-origin 체크, 봇 기능을 점검.
- CI는 실제 Netlify 도메인/서비스를 만들지 않고 Node/Next 빌드를 시험할 뿐. **실제 Netlify에서 Netlify OpenNext 어댑터를 통한 SSR/route 테스트는 계정 생성 후 수행**.

## Netlify 무료 크레딧 비용/중단 위험
- Free 300 크레딧/월, 사용량 초과 자동 결제 불가.
- 프로덕션 배포 1회 약 15 크레딧, 전송 1GB당 약 20 크레딧, 요청 1만 건당 약 2 크레딧, 함수 실행 약 10 크레딧/GB-hour. 실제 크레딧 사용량은 빌드/동적 API/이미지 및 트래픽에 따라 달라짐.
- 예: **월 3번 정식 배포(45 크레딧) + 5GB 웹 대역폭(100) + 20만 HTTP 요청(40) = 185 크레딧**, 함수 CPU/실행 GB-hour 별도. 예시는 예측치가 아님.
- 잔여 크레딧 부족 시 새로운 배포나 사이트 제공이 중단될 수 있으므로, **운영 전 실측 트래픽과 이미지 전송량 필요**. Netlify UI의 Credit Usage를 확인한 뒤 적정성 판단.
- 일부 사용자가 광고/SEO 유입으로 급격히 증가하면 무료 서비스 전체 일시정지 위험이 있다. 하드 한도는 요금 초과 방지장치지 안정성 보장은 아님.

## 관리자만 수행할 외부 연결 단계
1. Netlify 공식 `https://app.netlify.com/`에서 **Free ($0)** 팀을 만들고, 새 임시 프로젝트를 GitHub `isa0070-hub/ice-smile-homepage`의 격리 브랜치로 연결한다. 기존 Vercel 팀/프로덕션 도메인 삭제, DNS 변경, Vercel 업그레이드 금지.
2. Free 플랜, 월 300 credit / hard cap, auto-recharge 없음 확인. 결제수단 추가 금지.
3. Netlify 환경변수 UI(사이트의 Builds + Functions)에서 **서버 전용 비밀키를 새 배포 환경에만** 설정하되 값을 채팅/PR/로그에 표시하지 않는다. 필요한 키는 `NEXT_PUBLIC_SUPABASE_URL`(공개 가능), `NEXT_PUBLIC_SUPABASE_ANON_KEY`(공개 가능), `SUPABASE_SECRET_KEY`, `ADMIN_SESSION_SECRET`, `ADMIN_PASSWORD` 또는 기존 인증 설정 명세 등. 사용자에게 반드시 기존 값을 공개해서는 안 됨. 모든 유료 모델 관련 스위치 false/미설정.
4. 새 `*.netlify.app`에서 기존 페이지, 동의 있는 가짜 접수, Telegram 새 봇 전달, 비공개 7일 답변 재조회, 관리자 로그인/CSRF, 모바일, 메타데이터 및 구조화 데이터, RSS/sitemap/robots 등 **실제 HTTP/브라우저 왕복** 검사.
5. 성능 LCP/CLS 및 이미지 변환 크레딧/함수 사용량 실측. **기존 `www.ismileagain.co.kr` 트래픽과 비교**, 무료 크레딧으로 안정적 가능할 때만 최종 도메인 이전 검토.
6. 기존 운영 DNS, SSL, sitemap, Search Console 소유권과 검색 기록이 모두 보호되는 단계적 cutover/즉시 롤백 계획 필요. 기존 Vercel은 롤백 준비 완료까지 유지하고 Production URL을 먼저 변경하지 않는다.

## 배포 차단 조건
- Netlify 계정 미연결, 최종 앱 실동작 미검증, 비밀 환경값 미검증, 월 예상 크레딧/성능 미확인인 상태에서는 **정식 도메인 배포 금지**.
- 원래 Vercel Hobby는 사업용 상업적 사용 금지. 이번 Netlify 평가는 현재 Vercel 약관 이슈를 해결하려는 새 경로이지 Hobby 사업용 사용을 정당화하지 않음.
- AI 모델 API 요금은 별도로 사용하지 않는다. 폼/DB/Telegram/빌드/호스팅 등에는 무료 한도와 서비스 약관이 각각 존재한다.

## 공식 참고
- Netlify: https://www.netlify.com/platform/ ; https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/credit-based-pricing-plans/
- Netlify: https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/ ; https://docs.netlify.com/build/functions/environment-variables/
- Vercel: https://vercel.com/legal/terms
