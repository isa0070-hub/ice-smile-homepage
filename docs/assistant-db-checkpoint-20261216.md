# AI Desk 데이터베이스 적용 기록

기준일: 2026-12-16, Asia/Seoul. 이 기록은 실제 연결된 Supabase 도구의 결과를
기준으로 한다. 고객용 채팅 운영 개시나 실제 웹사이트 AI 답변의 증거는 아니다.

## 적용 전 확인

- 프로젝트: `ice-smile-homepage`, `lrgthpvydwpfjkczxwur`, 서울 리전.
- 프로젝트 상태: `ACTIVE_HEALTHY`. 보안·성능·상태 검사 모두 완료됐으며
  warning/critical 결과는 없었다. 12월 15일 화면의 Unhealthy 표시는 현재
  상태로 재사용하지 않는다.
- 실행 역할은 postgres, 읽기 복제본이 아닌 기본 DB였다. 필요한 생성 권한과
  UUID 함수가 있었으며 service_role은 BYPASSRLS 권한을 보유했다.
- 기존 `assistant_chat_*` 객체와 해당 마이그레이션 이력이 없음을 확인했다.
- `private` 스키마는 이미 존재했고 service_role의 USAGE도 이미 부여돼 있었다.
- 기존 홈페이지 객체의 권한·RLS 설정은 메타데이터 지문으로 보관했다.
  고객 문의 본문이나 비밀 키를 읽을 필요가 없었다.

## 실제 적용

| 내용 | 저장소 파일 | 원격 이력 버전 |
| --- | --- | --- |
| 상담 저장·작업 대기열 | `20261215120000_assistant_chat.sql` | `20261216012718` |
| 관리자 조회·날짜별 건수 집계 | `20261215160000_assistant_chat_admin.sql` | `20261216014211` |

Supabase의 공식 `apply_migration` 경로를 사용했다. 원격 이력은 도구가 생성한
버전이며 저장소 파일명 날짜와 다르다. 파일명만 보고 다시 적용하거나 원격
이력에 임의 수정을 하지 않는다. 이후 CLI 작업은 이 이력과 실제 정의를
먼저 대조해야 한다.

기본 파일 SHA-256:
`80e4af48f409eb2bd1f9b516907c4a4ee2338ef21c59737ee8ddee6c73f3bd32`

관리자 파일의 첫 적용 요청은 도구 확인 만료로 실행되지 않았다. 집계 테이블,
트리거, 이력이 모두 없음을 다시 확인한 뒤, 새 설치에 불필요한
`DROP TRIGGER IF EXISTS`를 제거했다. 같은 이름의 트리거가 예기치 않게
있으면 CREATE TRIGGER가 트랜잭션을 실패시켜 기존 것을 보존한다. 삭제나
덮어쓰기 방식으로 처리하지 않는다.

실제 적용한 관리자 파일 SHA-256:
`ad12abe4dfc42b1fd91e709bfdfddd1be9663bfaebd06692ee81f58d0a0c201c`

두 파일의 준비 당시 머리말은 과거 상태다. 현재 적용 여부는 이 기록과
원격 마이그레이션 이력, 실제 객체 정의로 판단한다. 성공한 관리자
마이그레이션의 무조건 재실행은 지원하지 않는다.

## 실제 적용 후 확인

- 상담 테이블 7개 모두 RLS 활성화. anon/authenticated는 테이블과 identity
  sequence에 접근할 수 없고 service_role의 필요한 CRUD·sequence 권한은 있다.
- 함수 10개 모두 SECURITY INVOKER, 빈 search_path, 검토한 본문 지문과 일치.
  anon/authenticated의 실행 권한은 없고 service_role은 실행할 수 있다.
- 집계 트리거 1개가 활성화돼 정확한 집계 함수에 연결돼 있다.
- 집계 시작 기록은 1개. 시작 시각은 한국 시간 2026-12-16 10:42:11이다.
- 기존 홈페이지의 비상담 객체 73개에 대한 권한·RLS 지문은 적용 전후 동일:
  `63649f0033e03db58c2e7927bb3b4bfc`. private 스키마 ACL도 동일하다.
- 관리자 조회가 성공했고 한국 시간 기준 오늘·이번 달·누적 상담/질문/답변은
  모두 0건, 보관된 상담방은 0개였다.
- 읽기 전용 상태 조회는 `ok: true`, `available: false`,
  `reason: worker_offline`을 반환했다. 이는 아이맥 워커가 아직 연결되지 않은
  상태이며 DB 실패를 의미하지 않는다.
- 보안·성능·상태 검사 재실행도 완료됐고 warning/critical 결과는 없었다.
  service_role 전용 테이블의 RLS 무정책과 새 인덱스 미사용은 info 항목이다.

성능 참고 항목 하나는 작업 테이블의 `(session_id, response_message_id)`
외래 키에 완전히 대응하는 인덱스가 없다는 내용이다. 현재
`(session_id, message_id)` 고유 인덱스의 첫 열로 같은 상담방의 작업을 찾을
수 있고 앱은 방당 20회로 제한한다. 현재 설치/조회 실패는 아니며, 별도
인덱스 보완은 다음 스키마 검토 항목으로 남긴다. 이를 이유로 기존 인덱스를
삭제하거나 고객 데이터에 부하 검사를 하지 않았다.

참고:
[RLS 무정책 점검](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy),
[외래 키 인덱스 점검](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys).

## 로컬 검증과 한계

공통 응대 기준 관련 집중 검사 30개와 소스 lint/Next 빌드는 통과했다.
선택적 설치 SDK 검사 1개는 fixture 부재로 건너뛰었다. 모델 입력 조립 검사는
통과했지만 실제 모델의 전 제품 상담 품질을 검증한 것은 아니다.

관리자 SQL 검사는 기존 트리거 충돌 및 재실행을 거절하고 롤백한 뒤 원본을
보존하는 조건으로 보강했다. 복원된 실행 환경에 PGlite가 없어 해당 로컬
SQL suite는 1개 skip이었다. 실행되지 않은 충돌 시험을 통과로 기록하지
않는다. 실제 Supabase의 신규 설치와 권한·함수·집계 조회는 위와 같이 별도로
확인했다.

실제 고객 메시지, AI 모델 요청, 이메일, Telegram 알림을 이 DB 작업에서
보내지 않았다. 가짜 heartbeat를 넣어 워커가 연결된 것처럼 표시하지 않았다.

## 이어서 할 순서

1. 공통 응대 기준은 기존 Preview 브랜치의 `36f920a11ece`에 게시됐으며
   해당 커밋의 Vercel 배포 완료를 확인했다. Production 병합은 하지 않았다.
2. Vercel Preview에 서버 전용 워커 토큰과 환경 설정을 준비한다. 실제 환경
   값과 보호된 Preview 자동화 접근 설정은 아직 직접 확인하지 못했다.
3. 매장 아이맥의 검토된 0.1.2 업그레이드는 2026-12-16 사용자가 제공한
   `AI_DESK_UPGRADED` 영수증으로 완료를 확인했다. 계정·agent 설정·작업 폴더는
   보존됐으며 플러그인·채널은 꺼져 있고 모델 호출·Gateway 시작은 없었다.
   공통 교육은 웹사이트 작업에 포함되므로 이번 교육 수정 자체로 Mac 패키지를
   바꾸지는 않는다.
4. 필요한 비공개 설정과 named-profile Gateway를 연결해 합성 상담 2개 방으로
   답변 왕복, 대화 분리, 관리자 건수를 확인한다.
5. 기존 Telegram 접수 방의 실제 수신을 확인한다. 사장 답글을 승인된 답변으로
   저장하고 고객 채팅/이메일로 되돌리는 연결은 아직 구현되지 않았다.
6. Production 반영 전 기존 SEO와 모바일 표시·성능 검증을 마친다.
