// Zero-model-cost product + symptom triage for the PUBLIC AI Desk guide.
// Uses approved business coverage only. This is not a diagnostic engine,
// inventory lookup, price list, booking system, or AI-generated answer.
// Never copy user text, credentials or personal data into advice or links.

import { readModel } from "./assistantModels.js";

const PRODUCTS = [
  {id:"ipad", regex:/아이패드|ipad/iu, service:"ipad", name:"아이패드",
    model:"아이패드의 에어·프로·미니·일반형과 세대, 가능한 경우 설정 > 일반 > 정보 또는 뒷면의 A 모델번호를 확인해 주세요. 기기가 켜지지 않으면 확인 가능한 표기만 알려주세요."},
  {id:"iphone", regex:/아이폰|iphone/iu, service:"iphone", name:"아이폰",
    model:"아이폰의 정확한 기종과 프로·미니·플러스·프로맥스 구분을 확인해 주세요. 설정을 열 수 있다면 일반 > 정보에서 모델명을 볼 수 있으며, IMEI나 일련번호는 필요하지 않습니다."},
  {id:"macbook", regex:/맥북|macbook/iu, service:"macbook", name:"맥북",
    model:"맥북 에어·프로 구분과 화면 크기·칩·연식 또는 확인 가능한 하판 A 모델번호를 알려주세요. 침수나 전원불량이라면 모델을 확인하려고 무리하게 켜지 마세요."},
  {id:"imac", regex:/아이맥|imac/iu, service:"apple", name:"아이맥",
    model:"아이맥의 화면 크기·연식·칩 및 이미 확인 가능한 모델 정보를 알려주세요. 확인을 위해 고장 난 기기를 반복해서 켜거나 분해할 필요는 없습니다."},
  {id:"watch", regex:/애플\s*워치|apple\s*watch/iu, service:"apple", name:"애플워치",
    model:"애플워치 SE·시리즈·울트라 구분과 세대를 확인해 주세요. 연결된 아이폰의 Watch 앱 또는 기기에 표시된 모델 정보를 이용할 수 있습니다."},
  {id:"surface", regex:/서피스|surface/iu, service:"surface", name:"서피스",
    model:"서피스 프로·고·랩탑·북 등 제품군과 세대를 확인해 주세요. 이미 접근 가능하면 Surface 앱의 기기 정보나 시스템 정보의 모델명을 확인할 수 있습니다."},
  {id:"lenovo", regex:/레노버|lenovo|y700|tb-?\d{3,5}[a-z]{1,3}|요가탭|샤오신패드|thinkpad|ideapad|[씽싱]크패드|x1\s*(?:카본|carbon)|아이디어패드|리전\s*\d|legion|요가\s*\d|yoga\s*\d/iu, service:"lenovo", name:"레노버",
    model:"레노버 노트북은 전체 모델명과 가능하면 하판에 표시된 모델번호·MTM을 확인해 주세요. 레노버 태블릿에는 노트북용 MTM 형식을 요구하지 않습니다."},
  {id:"lg", regex:/(?:lg|엘지)\s*(?:그램|gram|1[3-7][uz]|노트북|laptop|울트라)|(?:^|\s)그램\s*(?:노트북|1[3-7])/iu, service:"notebook-tablet", name:"LG 노트북",
    model:"LG 그램·울트라PC·15U/15UD 계열은 하판이나 이미 표시되는 시스템 정보에서 하이픈 뒤 접미부까지 포함한 전체 모델 코드를 확인해 주세요."},
  {id:"asus", regex:/asus|에이수스|아수스|젠북|zenbook|비보북|vivobook|\brog\b|\btuf\b/iu, service:"notebook-tablet", name:"ASUS 노트북",
    model:"ASUS 제품은 젠북·비보북·ROG 등 제품군뿐 아니라 하판의 전체 모델 코드(가능한 경우 접미부 포함)를 확인해 주세요."},
  {id:"hp", regex:/\bhp\b|휴렛팩커드|엘리트북|elitebook|probook|파빌리온|엔비\s*노트북|프로북|오멘/iu, service:"notebook-tablet", name:"HP 노트북",
    model:"HP 노트북의 제품군과 하판 또는 시스템 정보에서 확인 가능한 전체 모델명·제품번호를 알려주세요. 일련번호는 필요하지 않습니다."},
  {id:"dell", regex:/\bdell\b|델\s*노트북|xps\s*\d|인스피론|inspiron|래티튜드|latitude/iu, service:"notebook-tablet", name:"Dell 노트북",
    model:"Dell 제품은 XPS·Inspiron 등 제품군과 전체 모델명을 확인해 주세요. 고객의 서비스 태그나 일련번호를 공개 질문에 요구하지 않습니다."},
  {id:"samsungGeneric", regex:/삼성\s*(?:일반\s*)?(?:노트북|태블릿)/iu, service:"notebook-tablet", name:"삼성 일반 노트북·태블릿",
    model:"삼성의 일반 노트북·태블릿 여부와 하판 또는 설정에서 확인 가능한 전체 모델 코드를 알려주세요. 갤럭시 시리즈는 현재 수리 접수 대상에서 제외됩니다."},
  {id:"genericLaptop", regex:/노트북|laptop/iu, service:"notebook-tablet", name:"노트북",
    model:"하판이나 이미 접근 가능한 시스템 정보에서 제조사와 전체 모델 코드를 확인해 주세요. 확인이 불가능하면 미확인으로 남겨도 됩니다."},
  {id:"genericTablet", regex:/태블릿|tablet/iu, service:"notebook-tablet", name:"태블릿",
    model:"제조사·제품군과 설정 또는 제품 외부에서 확인 가능한 정확한 모델명을 알려주세요. 모델번호를 모르면 미확인으로 남겨도 됩니다."},
];
// The owner explicitly excludes every Galaxy-branded device, including
// Galaxy Book, Tab, phone, Fold, Flip and Buds. The check runs before generic
// laptop/tablet matching so a Galaxy Book never inherits notebook coverage.
const EXCLUDED_GALAXY = /갤럭시|galaxy|(?:삼성|samsung)\s*(?:휴대폰|핸드폰|스마트폰|smartphone|phone|[sazfm]\s*\d{1,2}|note\s*\d{1,2}|(?:z\s*)?(?:폴드|플립|fold|flip))|sm-[stfgamn]\d{2,}/iu;
export function isExcludedGalaxyProduct(value) {
  return typeof value === "string" && EXCLUDED_GALAXY.test(value.normalize("NFKC"));
}
const UNSUPPORTED = /닌텐도|nintendo|스위치\s*조이콘|joy-?con|플레이스테이션|playstation|ps5|엑스박스|xbox/iu;

const screenMention = /액정|화면|유리|디스플레이|패널|모니터|터치(?!\s*패드)|세로줄|가로줄|검은\s*얼룩|screen|display/iu;
const impactMention = /떨어|떨궈|낙하|충격|부딪|부딫|찍혔|깨트|침수|물에|액체|drop(?:ped)?|impact/iu;
const tabletMention = /태블릿|tablet|y700|tb-?\d{3}|요가탭|샤오신패드/iu;
function isComputerDisplay(text, productId) {
  return ["macbook","imac","genericLaptop","lg","asus","hp","dell","lenovo","samsungGeneric"].includes(productId)
    && !tabletMention.test(text);
}

// An absent touch digitizer and a digitizer that no longer responds are
// different facts. Only reuse the customer's own description of the panel.
function touchInfo(text) {
  const matches = text.matchAll(/(?:비|논|미지원)\s*터치|터치(?:스크린)?\s*(?:기능|모델|지원|패널|방식|반응|여부)?\s*(?:은|는|이|가|도|만|을|를)?\s*(?:전혀\s*)?(?:없|미지원|아니|아닌|안|불|정상|되|돼|작동|있|모르|몰라|미확인|지원|가능|불가능)|터치(?:식|형|용)|non[- ]?touch|touchscreen/giu);
  const latest = [...matches].at(-1)?.[0] || "";
  if (!latest) return "";
  // "터치 반응이 없다" may be a fault, not a non-touch specification.
  return /^(?:비|논|미지원|non)|미지원|기능.*없|지원.*(?:안|없)|모델.*(?:아니|아닌)/iu.test(latest) ? "non-touch" : "described";
}

function problemGuidance(text, productId) {
  const hot=/연기|타는\s*냄새|과열|너무\s*뜨겁|본체가\s*뜨겁|발화|열이\s*심/iu.test(text);
  const swelling=/부풀|팽창|스웰링|배터리.{0,12}들뜨|액정.{0,12}들뜨/iu.test(text);
  const liquid=/침수|커피|물\s*유입|물에\s*빠|음료|쏟|액체\s*유입|liquid\s*damage/iu.test(text);
  if(hot || swelling) {
    return "안전 우선: 배터리 팽창 또는 비정상적인 발열 가능성이 있으므로 사용과 충전을 중단하고, 기기를 압박하거나 직접 분해하지 마세요. 연기·타는 냄새 등 급박한 위험이 있으면 안전거리를 확보하고 적절한 긴급 도움을 받으세요. 택배 발송은 위험물 운송 기준을 먼저 확인해야 합니다.";
  }
  if(liquid){
    return "안전·데이터 우선: 액체 유입이 있었다면 가능한 범위에서 전원을 끄고 충전기·전원을 분리해 주세요. 작동 여부를 보려고 반복 부팅하거나 충전하지 말고, 드라이기 등으로 가열하지 마세요. 데이터가 중요하다면 보존 희망을 함께 전달해 주세요. 데이터 보존은 보장할 수 없습니다.";
  }
  if(/힌지|경첩|프레임.{0,8}벌어|상판.{0,8}벌어/iu.test(text)){
    return "파손 확대 방지: 힌지나 프레임이 벌어졌다면 화면을 반복해서 여닫지 마세요. 액정·케이블·하우징 손상 여부는 점검 전 확정할 수 없습니다.";
  }
  if(/후면\s*유리|뒷판|후면유리/iu.test(text) && /카메라|흔들|떨림/iu.test(text)) {
    return "복합 파손 확인: 후면 유리와 카메라 흔들림은 서로 다른 부품 또는 원인일 수 있습니다. 렌즈 유리·카메라 모듈·후면 파손 범위를 각각 점검해야 하며, 한 가지 부품만 바꾸면 모두 해결된다고 단정할 수 없습니다.";
  }
  if(productId === "imac" && /팬\s*소음|팬\s*소리|발열|온도|전원이\s*꺼|과열/iu.test(text)) {
    return "아이맥 발열·전원 확인: 팬 소음, 냉각·통풍 상태 및 전원 계통을 구분해 점검해야 합니다. 과열로 전원이 꺼진다면 반복적으로 켜지 말고 안전하게 전원을 분리해 담당자 확인을 받아 주세요.";
  }
  if (isComputerDisplay(text, productId) && screenMention.test(text) &&
      !/후면\s*유리|충전만|부팅\s*불량/iu.test(text)) {
    const marks = /세로\s*줄|가로\s*줄|줄이\s*생|검은\s*(?:얼룩|반점)|멍이/iu.test(text);
    const description = marks
      ? "줄이나 검은 얼룩이 보이면 패널 손상 여부와 화면 연결부를 함께 점검해야 합니다."
      : "액정 교체가 필요한지는 패널과 화면 연결부를 점검한 뒤 안내합니다.";
    const panel = touchInfo(text) === "non-touch" ? "말씀하신 비터치 사양을 기준으로" : "모델별로";
    return description + " " + panel + " 화면 크기와 해상도, 호환 패널을 확인합니다. 파손된 화면을 누르지 마세요. 가능하면 개인정보가 보이지 않는 화면 사진을 준비해 주세요.";
  }
  if(/(?:액정|화면|유리|디스플레이|터치|패널|모니터).{0,28}(?:깨|금|검정|검은|까맣|줄|선이\s*생|터치|안\s*나|나오지|파손|얼룩)|검은\s*화면|화면.{0,15}안\s*켜|화면.{0,15}보이지/iu.test(text)){
    return "화면 상태 확인: 외관 유리 파손과 실제 화면 표시·터치 불량을 구분해야 합니다. 소리만 나고 화면이 검은 경우도 액정만의 문제라고 단정할 수 없고, 전면 유리만 단독 교체할 수 있는지는 모델·접착 구조 확인이 필요합니다.";
  }
  if(/충전|전원|부팅|켜지지|접촉\s*불량/iu.test(text)){
    return "전원·충전 상태 확인: 케이블·어댑터·충전단자·배터리·내부 전원 회로 등 여러 원인이 있을 수 있습니다. 과열·침수·변형이 있다면 충전이나 전원 시험을 중단하고 점검을 먼저 받아 주세요.";
  }
  if(/카메라|초점|흔들림|떨림/iu.test(text)){
    return "카메라 상태 확인: 렌즈 유리 손상과 카메라 모듈·초점·흔들림 문제는 구분해서 점검해야 합니다. 외관 사진만으로 교체할 부품을 확정할 수 없습니다.";
  }
  if(/키보드|키\s*고장|트랙패드|터치\s*패드/iu.test(text)){
    return "입력 장치 확인: 특정 키·키보드·트랙패드 불량은 내부 케이블, 액체 유입, 개별 부품 상태에 따라 수리 범위가 다릅니다. 개별 키 교체 가능 여부는 모델과 실제 상태 확인 전 확정하지 않습니다.";
  }
  if(/배터리|사용\s*시간|잔량|소모/iu.test(text)){
    return "배터리 사용 시간이 짧아졌다면 배터리 상태와 충전 기능을 함께 점검해 교체가 필요한지 확인합니다.";
  }
  return "증상 확인: 언제부터 발생했는지, 파손·침수 이력이 있는지, 화면·전원·충전 반응이 어떤지 알려주시면 담당자에게 확인할 내용을 정리할 수 있습니다.";
}

// Ask at most two genuinely relevant, not-already-answered questions.
// Never ask a customer to power on a swollen, hot or wet device.
function focusedMissingQuestions(text, productId) {
  const questions=[];
  const unsafe=/부풀|팽창|스웰링|들뜨|연기|과열|뜨겁|타는\s*냄새|침수|커피|쏟|물\s*유입|음료|액체\s*유입|liquid\s*damage/iu.test(text);
  if(unsafe) {
    if(/침수|커피|쏟|물\s*유입|음료/iu.test(text) &&
        !/어제|오늘|방금|아까|직후|\d+\s*(?:분|시간|일)\s*전/iu.test(text)) {
      questions.push("언제 액체가 들어갔는지, 알고 있는 시점만 알려주시겠어요? 다시 켜거나 충전해 확인하지 마세요.");
    }
    return questions.slice(0,2);
  }
  if(screenMention.test(text) && !/힌지|경첩|후면\s*유리|뒷판/iu.test(text)) {
    if(!touchInfo(text)) {
      if (isComputerDisplay(text, productId)) {
        if (!["macbook", "imac"].includes(productId))
          questions.push("터치 지원 모델인지 아시나요? 모르시면 따로 시험할 필요는 없습니다.");
      } else {
        questions.push("이미 확인된 터치 반응은 어땠나요? 무리한 작동 시험은 필요하지 않습니다.");
      }
    }
    if(!impactMention.test(text))
      questions.push("낙하나 충격 뒤 시작된 증상인가요?");
  } else if(/충전|전원|부팅|켜지지/iu.test(text)) {
    if(!/충전\s*(?:표시|불빛|LED|반응)|진동|켜졌다\s*꺼|반응\s*(?:없|있)/iu.test(text))
      questions.push("기존에 확인된 충전 표시나 전원 반응이 있었나요? 과열·침수가 있으면 추가 시험하지 마세요.");
  } else if(/키보드|트랙패드|터치\s*패드|힌지|경첩/iu.test(text)) {
    if(!/침수|액체|음료|커피|떨어|충격/iu.test(text))
      questions.push("불량이 발생하기 전 액체 유입이나 충격이 있었나요?");
  }
  return questions.slice(0,2);
}

/**
 * Only public, low-risk guidance. Never returns a quote, stock, guaranteed
 * repair acceptance, booking, callback, or an invented device model.
 */
export function getAssistantProductTriage(question, {
  hasModel, modelUnavailable = false, productFamily = "", estimate = false, history = "",
} = {}) {
  if(typeof question!=="string") return null;
  const text=question.normalize("NFKC").toLowerCase();
  if(isExcludedGalaxyProduct(text)) return {
    id:"excluded_galaxy",name:"갤럭시",service:null,supported:false,excluded:true,
    guidance:"갤럭시 스마트폰·태블릿·갤럭시북 등 갤럭시 제품군은 아이스마일어게인에서 수리하지 않습니다. 해당 기기는 제조사 공식 서비스센터 등 취급 가능한 수리처에 문의해 주세요. 저희 매장에서는 수리 접수·견적·부품 재고·예약을 진행하지 않습니다.",
  };
  if(UNSUPPORTED.test(text)) return {
    id:"unsupported", name:"지원 여부 미확인", service:null, supported:false,
    guidance:"문의하신 게임기·콘솔 종류는 현재 공개된 수리 취급 목록에 명확히 포함되어 있지 않습니다. 수리 접수 가능 여부부터 담당자에게 확인해야 하며, 가능하다고 약속하지 않습니다. 제조사와 정확한 기종 및 고장 증상을 알려주세요.",
  };
  // Replacing a full product name with an A-number in the draft may
  // remove the only literal brand. Keep the already selected product then.
  const product=PRODUCTS.find(item=>item.id === productFamily) ||
    PRODUCTS.find(item=>item.regex.test(text) || (item.id === "lg" && readModel(text, "lg")));
  if(!product) return null;
  const advice = problemGuidance(text, product.id);
  // Don't repeat identical advice when the customer asks for a quote after
  // describing the fault. Safety directions remain visible on every turn.
  const followup = estimate && hasModel && history &&
    !/과열|부풀|들뜨|팽창|뜨겁|연기|타는\s*냄새|발화|액체|침수|물|커피|음료|쏟|힌지|경첩|스웰링|liquid/iu.test(text) &&
    advice === problemGuidance(history.toLowerCase(), product.id);
  const questions = followup ? [] : focusedMissingQuestions(text, product.id);
  const code = readModel(text, product.id);
  let modelPrompt = product.model;
  if (modelUnavailable) {
    modelPrompt = "모델은 미확인으로 남겨도 됩니다. 확인할 수 있는 정보로 담당자에게 문의해 주세요.";
  } else if (hasModel ?? Boolean(code)) {
    modelPrompt = "";
    if (product.id === "lg" && !code.includes("-")) {
      modelPrompt = "하판에 하이픈 뒤 코드가 보이면 그 부분도 알려주세요. 확인하기 어려우면 지금 정보로 문의할 수 있습니다.";
    } else if (product.id === "lenovo" && !tabletMention.test(text) && !/mtm|제품번호|모델번호/iu.test(text)) {
      modelPrompt = "노트북은 하판에 표시된 MTM이 있으면 부품 확인에 도움이 됩니다.";
    }
  }
  return {id:product.id,service:product.service,name:product.name,supported:true,questions,
    guidance:["문의 제품군: " + product.name,
      ...(followup ? [] : [advice]),
      ...(modelPrompt ? [modelPrompt] : []),
      ...(questions.length ? ["고객에게 추가 확인할 사항 (최대 두 가지): "+questions.map((q,i)=>(i+1)+". "+q).join(" ")] : []),
      ...(estimate ? [] : ["수리 가능 여부와 일정은 담당자가 기기 상태와 필요한 부품을 확인한 뒤 안내합니다."]),
    ].join("\n\n"),
  };
}
