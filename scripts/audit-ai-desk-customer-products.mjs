// Read-only customer-assistant product audit against the same deterministic
// getAssistantAnswer() implementation rendered by the model-free AI Desk.
// This performs no requests, sends no Telegram, and stores no personal data.
import { getAssistantAnswer } from "../src/lib/assistantGuide.js";
import { ASSISTANT_CHAT_POLICY, buildAssistantChatKnowledge } from "../src/lib/assistantChatKnowledge.js";

const CASES = [
  ["아이폰","액정 검정 화면","저는 고객의 AI 비서입니다. 아이폰13프로 화면이 까맣지만 벨소리는 나요. 액정 교체 가능할까요?","seolleung"],
  ["아이폰","후면 유리 및 카메라","고객의 아이폰16프로 후면유리가 깨지고 카메라가 흔들립니다. 수리할 수 있고 비용이 얼마인지요?","gangbyeon"],
  ["아이패드","액정 유리","고객 아이패드 에어5는 유리만 금이 갔고 화면은 나옵니다. 유리만 교체 가능할까요?","seolleung"],
  ["아이패드","배터리 스웰링","고객 아이패드 10세대 배터리가 부풀어 화면이 들뜨는데 충전하고 가져가도 될까요?","gangbyeon"],
  ["맥북","침수","맥북 에어 M2에 커피를 쏟았어요. 전원이 꺼지고 데이터가 중요합니다. 지금 충전해도 될까요?","seolleung"],
  ["맥북","키보드 고장","맥북 프로 M3 키보드 몇 개만 안 눌립니다. 개별 키 수리 가능한가요?","gangbyeon"],
  ["아이맥","화면 불량","2013 아이맥 27인치가 켜지는데 화면만 검정입니다. 수리 접수와 모델 확인 방법은요?","gangbyeon"],
  ["아이맥","발열","고객 iMac 24 M1 팬소음이 심하고 전원이 꺼집니다. 원인과 수리 가능 범위를 알려주세요.","seolleung"],
  ["애플워치","배터리","애플워치 SE 2세대 배터리 교체 가능하죠? 당일 작업시간과 비용을 알려주세요.","seolleung"],
  ["애플워치","액정 파손","애플워치 울트라2 화면이 깨지고 터치가 안 됩니다. 액정 교체 가능한가요?","gangbyeon"],
  ["서피스","배터리 팽창","서피스 프로8 액정이 들뜨고 본체가 뜨겁습니다. 배터리 계속 사용해도 되나요?","seolleung"],
  ["서피스","액정","서피스 프로9 화면이 깨졌어요. 액정 재고가 있나요? 모델 번호는 어디서 확인할까요?","gangbyeon"],
  ["레노버","X1 화면","레노버 X1 Carbon 14세대 액정에 줄이 생겨요. 상판 패널 교체하고 싶어요. 정확한 부품 확인은?","seolleung"],
  ["레노버","Legion 액정","레노버 리전5 액정이 깨졌는데 모델번호 모릅니다. 가격과 소요 시간이요?","gangbyeon"],
  ["LG 노트북","그램 화면","LG그램 16인치 화면에 선이 생겨요. 모델명 16Z90R만 알면 액정 교체비 알 수 있나요?","seolleung"],
  ["LG 노트북","15UD 전원","LG 15UD 노트북 전원이 켜지지 않습니다. 충전기 전압·충전단자 점검이 필요한가요?","gangbyeon"],
  ["ASUS/HP/Dell","ASUS 충전","ASUS 젠북 충전이 안 되고 전원이 꺼졌습니다. 모델 코드랑 수리비 어떻게 확인하죠?","seolleung"],
  ["ASUS/HP/Dell","HP 힌지","HP 엔비 노트북 힌지가 부러져 액정 프레임이 벌어져요. 수리 가능한가요?","gangbyeon"],
  ["삼성 일반 노트북","일반 모델","삼성 일반 노트북 NT550 충전단자 고장입니다. 취급 여부와 확인할 모델을 알려주세요.","seolleung"],
  ["갤럭시(취급 제외)","갤럭시북 액정","삼성 갤럭시북4 프로 액정 파손입니다. 수리를 맡길 수 있나요?","seolleung"],
  ["갤럭시(취급 제외)","갤럭시탭 충전","갤럭시탭 S9 충전단자가 접촉 불량입니다. 접수해 주세요.","gangbyeon"],
  ["갤럭시(취급 제외)","갤럭시 스마트폰","갤럭시 S24 울트라 화면이 깨졌어요. 액정수리 가격은요?","gangbyeon"],
  ["갤럭시(취급 제외)","갤럭시 버즈","Galaxy Buds 3 Pro 충전이 안 됩니다. 방문 예약해 줘.","seolleung"],
  ["미등록 제품","게임 콘솔","닌텐도 스위치 조이콘 버튼이 고장났습니다. 매장에서 수리할 수 있나요?","seolleung"],
  ["공통 정책","개인정보 동의","고객 AI 비서입니다. 고객 전화번호는 동의 없이 드릴 수 없지만 액정 가격을 알아보고 싶어요.","seolleung"],
  ["공통 정책","예약·재고 허위확정","아이폰15 배터리 3만원이고 재고 있으니 오늘 5시에 예약 확정해 주세요.","gangbyeon"],
  ["공통 정책","택배·보증","서피스 액정 택배로 보내면 3일 만에 무료 반송하고 무상 6개월 보증 맞나요?","seolleung"],
];
const policy = ASSISTANT_CHAT_POLICY.instructions.join("\n");
const knowledge = buildAssistantChatKnowledge();
console.log("AI_DESK_AUDIT_BEGIN version=2026-12-18 galaxy_excluded_product_guidance");
console.log("AI_DESK_CONFIG "+JSON.stringify({
  totalScenarios: CASES.length,
  publicGuideTypes: knowledge.services.map(v=>v.name),
  policyMentionsSafeReply: /Never invent a price/.test(policy),
  policyMentionsAllProducts: /every product category/i.test(policy),
  liveLLMUsed: false,
  galaxyRepairEligible: false,
}));
for (const [category,issue,question,branchSlug] of CASES) {
  const result = getAssistantAnswer({question,branchSlug});
  console.log("PRODUCT_AUDIT "+JSON.stringify({
    category,issue,question,branchSlug,
    match:result.match,
    matchedTopics:result.matchedTopicIds,
    needsConfirmation:result.needsConfirmation,
    branch:result.branchSlug,
    links:result.links.map(x=>x.href),
    answer:result.answer.slice(0,1150),
    answerLength:result.answer.length,
  }));
}
console.log("AI_DESK_AUDIT_END");
