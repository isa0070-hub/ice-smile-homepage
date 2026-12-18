# AI Desk: 비용 미확정 상태에서 모델 과금 없는 운영 방식

의사결정 기준: 2026-12-17. 매장 운영자가 **추가 AI API 요금을 발생시키지 말 것**을 요청함. 기존 Preview AI 비서와 운영 홈페이지, 수리 접수, 검색 노출을 유지하면서 모델이 없는 안내판을 먼저 공개할 것.

## 확정된 운영 원칙

- 정식 Production 환경에서는 `ASSISTANT_PAID_MODEL_USAGE_APPROVED=true`가 **명시적으로 등록되기 전까지** 모든 LLM 채팅 API/큐/워커 접수를 거부. 기존 `ASSISTANT_AI_DESK_PRODUCTION_ENABLED`와는 별도로 두 번째 스위치를 요구. **해당 변수는 추가하거나 켜지 말 것.**
- 홈페이지 `/assistant`에서 **기존 `AssistantGuide`의 키워드/주제별 등록된 공개 안내**를 우선 제공. AI 생성 답변이나 실시간 조회라고 광고하지 않으며, 개별 수리비·재고·완료 시간·예약 확정 불가.
- 방문자 또는 고객의 대리 AI 비서는 공개된 `/assistant/guide.json`을 읽을 수 있음. 생성형 채팅이 비활성임을 명시한다. 고객 명의의 예약이나 개인정보 동의는 추정하지 않는다.
- 공개 안내로 해결되지 않는 경우 이미 존재하는 **별도 온라인 문의 폼 또는 이메일**로 안내. 개인정보는 수집 목적과 동의를 확인하며, 추가 전달을 위한 텔레그램 동의도 준수.
- 기존 Preview OpenClaw 프로필, 인증키, AI 채팅, 데이터베이스, 기존 접수봇을 건드리지 않는다. Production 전용 OpenClaw 프로필은 이미 설치/검증했으나 실행·인증 없이 비활성 보존한다.
- 기존 지점별 검색/블로그 링크/수리사례/온라인 접수 시스템 회귀 검증 후 별도 정식 배포. 현재 PR #25는 Draft이며 `main`에 **병합되지 않음**.

## 비용의 의미 (오해 방지)

- **추가 모델/API 토큰 요금 0원:** 모델 API 자체를 호출하지 않을 때에만 해당한다. 규칙형 안내는 외부 LLM 키가 필요 없다.
- 기존 ChatGPT 구독, 도메인, 웹호스팅/Vercel/Supabase, 통신·이메일·텔레그램, 매장 아이맥 전기요금은 다른 비용임. 무조건 총 운영비 0원을 보장하지 않는다.
- 이미 사용 중인 Vercel 요금제를 먼저 확인해야 한다. Vercel 공식 약관상 무료 Hobby는 개인의 비상업적인 용도에 한정되므로 매장 사이트가 Hobby라면 유료 또는 다른 적법한 호스팅 검토가 필요하다.
- 무상 AI 모델 제공업체의 무료 호출 한도는 언제든 변할 수 있으며 사업 데이터, 개인정보, 상업적 사용 조건까지 확인하기 전에는 대체 공급자로 자동 전환하지 않는다.
- 향후 외부 AI 모델을 붙일 때는 **명시적 매장주 승인**, 사용량 제한/중단, 월 예산 상한, 적합한 개인정보 고지/동의, 실비용 표본 측정 및 회귀검증 후 작업한다.

## 최종 출시 인수 점검

1. Production에 `ASSISTANT_PAID_MODEL_USAGE_APPROVED`가 **없거나 false**인지 확인. 기존 `ASSISTANT_AI_DESK_PRODUCTION_ENABLED` 역시 아직 꺼져 있어야 한다.
2. 브라우저 `/assistant`에서 주제 선택, 지점별 안내, 자동 안내의 불확실성 표시가 보이는지 확인. 이용자는 로그인이나 외부 모델 없이 이를 이용할 수 있어야 한다.
3. `/assistant/guide.json`의 `model_free_mode=true`와 `public_guide_requires_external_ai_api=false`, `chat.available=false` 확인.
4. `GET /api/assistant-chat/status`는 `available=false`. 활성화된 Production OpenClaw 워커가 없어야 하며 AI 채팅 생성 POST는 503 응답. 실제 개인정보 없이 테스트.
5. 정상 온라인 문의 접수 및 기존 알림, 모바일 표시, 강변/선릉 검색 페이지와 기존 `main`의 SEO 최신 사항 확인. 수리사례와 sitemap/robots/RSS 회귀 검사.
6. 신규 운영 환경이 상업적으로 사용할 수 있는 적법한 호스팅 요금제인지 검증하고, 원래의 Vercel Production 배포를 임의로 삭제/덮어쓰지 않는다.

## 되돌리기

오류가 나면 기존 검증된 Vercel Production 배포로 롤백하거나 Draft PR 병합을 중지한다. 절대로 Production 유료 모델 승인 플래그를 켜서 '복구'하지 않는다. Preview AI 비서는 기존 설정대로 유지.
