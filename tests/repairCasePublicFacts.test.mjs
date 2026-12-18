import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { sanitizeRepairCaseSearchText } from "../src/lib/legacyRepairCasePresentation.js";
import { buildRepairCaseActionLabel } from "../src/lib/repairCaseAuthoring.js";
import {
  applyRepairCasePublicImagePresentation,
  applyRepairCasePublicPresentation,
  getRepairCasePublicFacts,
  REPAIR_CASE_EVIDENCE_REVIEWED_AT,
} from "../src/lib/repairCasePublicFacts.js";

// Short excerpts from the published bodies reviewed on 2026-12-03.
// These fixtures exercise public presentation, not the underlying repair record.
// Public SSR bodies and summary fields captured from the production pages.
// They are sanitized presentation fixtures, not a database export.
const publicBodySnapshots = [
  {
    "slug": "iphone-15-screen-water-damage-no-display-repair",
    "title": "[강남 아이폰 수리] 화장실 침수 후 전원 재부팅 및 화면 불통 해결! 아이폰 15 액정·메인보드 복구 후기",
    "branch": "선릉점",
    "device": "애플 아이폰15",
    "model": "",
    "symptom": "화장실 침수이후 1시간 가량은 이상없다가 갑자기 전원재부팅 및 화면 안나옴",
    "seo_keyword": "화장실 침수이후 1시간 가량은 이상없다가 갑자기 전원재부팅",
    "repair_content": "바쁜 업무와 일상 속에서 잠시 들른 화장실, 한순간의 실수로 소중한 스마트폰이 물에 빠지면 누구나 가슴이 철렁 내려앉게 됩니다. 최근 아이스마일어게인 선릉점을 찾아주신 고객님 역시 화장실 세면대 물에 아이폰 15를 빠뜨리는 아찔한 사고를 겪으셨습니다.\n\n침수 직후 약 1시간 동안은 정상적으로 작동하여 별문제가 없는 줄 알고 안도하셨다고 합니다. 그러나 얼마 지나지 않아 기기가 제멋대로 전원 재부팅(Rebooting)을 반복하더니, 결국 화면이 전혀 나오지 않는 검은 화면(No Display) 상태로 바뀌어 크게 당황해하셨습니다. 중요 업무 연락처와 사진, 데이터 손실 우려로 급히 강남, 역삼, 삼성 인근에서 침수 수리 전문점을 찾으시다가 저희 선릉 매장으로 빠르게 입고해 주셨습니다.\n\n입고 즉시 기기의 상태를 정확히 진단하고자 전문 계측 장비인 DC Power Supply(직류 전원 공급 장치)를 연결해 전류 흐름을 정밀하게 확인했습니다. 계측 결과, 전원 관리 집적회로인 PMIC(Power Management Integrated Circuit) 주변 회로와 디스플레이 커넥터 라인에서 이상 과전류가 관찰되었고, Digitizer(디지타이저: 터치 및 화면 출력 신호를 전달하는 부품) 내부로 수분이 침투해 쇼트가 유발된 상태였습니다.\n\n다행히 메인보드 핵심 회로의 영구적 손상으로 이어지기 직전이었기에, 즉시 전용 특수 세척액과 초음파 세척기를 동원해 부식 방지 및 내부 클리닝(세척) 작업을 전개했습니다. 기기 내부 패널과 세부 연결 커넥터의 이물질을 깨끗이 세척·건조하여 발열 방출을 도왔으며, 내부 회로의 안정성을 최우선으로 확보했습니다. 이후 수분 침투로 상해 있던 액정 모듈을 정품 사양 패널로 교체하고 관련 커넥터 단자를 완벽히 보수했습니다.\n\n이번 작업은 전체 점검부터 세척, 부품 교체, 회로 보수 및 테스트까지 총 1시간 30분 정도 소요되었습니다. 수리 비용은 메인보드 침수 세척 건조 작업 비용과 액정 교체 비용이 합산된 기준 금액으로 진행되었습니다. 침수 수리의 경우 수분 침투 범위와 부식 진행 정도, 메인보드 추가 쇼트 여부에 따라 수리 비용이 달라질 수 있어 사전 정밀 진단 후 정확한 견적을 안내해 드립니다.\n\n수리 후에는 최종 점검표에 맞춰 디스플레이 화면 출력, 터치 반응속도, 전·후면 카메라, Face ID(얼굴 인식 기능), C타입 충전 포트 인식 및 급속 충전, 통신 신호(LTE/5G), Wi-Fi 연결, 데이터 보존 여부까지 하나하나 면밀히 검수하였으며 모든 기능이 정상 작동함을 확인했습니다.\n\n침수 기기 특성상 방수 테이프 재시공에도 불구하고 초기 공장 출고 시 수준의 완벽한 방수 성능 복구는 어려우므로 향후 수분 접촉을 최소화해 주실 것을 안내해 드렸습니다. 미해결 항목 없이 복구되었으며 교체 부품에 대한 품질 보증을 함께 제공해 드렸습니다.\n\n작성 엔지니어: 선릉점 책임 엔지니어\n\n검수자: 수석 품질 검수자\n\n발행일: 2026년 8월 20일",
    "content_sections": [
      {
        "title": "수리 초기와 상태 확인",
        "content": "고객님께서 화장실 침수 후 전원 재부팅 및 화면 불통 증상으로 입고해 주신 아이폰 15의 외관 상태와 수리 전 사전 계측 점검을 진행하는 단계입니다. 전원 입력부의 전류 흐름을 확인하여 메인보드와 디스플레이 라인의 이상 유무를 우선 측정합니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "수리 중·후기 과정",
        "content": "기기 분해 후 internal 구조를 확인하고, 수분이 침투한 디지타이저 및 메인보드 회로의 부식을 제거하는 수리 중반 단계입니다. 디스플레이 패널과 하우징을 분리하여 내부 먼지와 수분을 제거하고, 발열 방출 및 회로 안정화를 위한 세밀한 내부 클리닝 세척 작업을 수행합니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "수리 마무리와 기능 테스트",
        "content": "부식이 확인된 연결 케이블 및 커넥터 부위를 정밀 보수하고 정품 사양 액정 모듈로 교체 후 재조립을 완료하는 단계입니다. 수리 후 전원을 켜서 화면 출력, Face ID, 충전, 통신 기능 등이 모두 정상 작동하는지 종합적으로 검수합니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "type": "closing",
        "title": "마무리 및 지점안내",
        "content": "스마트폰 침수 사고는 침수 직후 빠르게 전문 매장을 찾아 내부 수분을 제거하고 세척 작업을 받는 것이 소중한 데이터와 기기를 살리는 가장 핵심적인 방법입니다. 다행히 고객님께서 부식이 크게 진행되기 전 방문해 주신 덕분에 데이터 손실 없이 깔끔하게 원상 복구될 수 있었습니다. 수리된 기기로 앞으로도 편안하게 사용하시길 바랍니다.\n\n저희 아이스마일어게인은 대구, 부산, 대전 등 전국 주요 도시에서도 택배를 이용해 편리하게 수리를 맡기실 수 있습니다. 언제든 가까운 지점이나 온라인 채널로 문의해 주시면 친절하고 정확하게 안내해 드리겠습니다.\n\n선릉점: 서울 강남구 테헤란로 406 샹제리제센터 A동 406호 (☎ 02-554-5295)\n\n강변점: 서울 광진구 광나루로56길 85 강변테크노마트 5층 B-20호 (☎ 02-3424-5295)\n\n신도림점: 서울 구로구 새말로 97 신도림테크노마트 9층 57-1번 기둥 (☎ 02-2111-8899)\n\n빠른 수리 문의: 카카오톡 문의, 네이버 톡톡 상담 및 공식 홈페이지 온라인 접수 채널 이용 가능",
        "image_start": null,
        "image_end": null
      }
    ],
    "created_at": "2026-08-20T09:31:35.099198+00:00",
    "updated_at": "2026-08-20T09:31:35.099198+00:00"
  },
  {
    "slug": "ipad-pro-12-9-95th-charging-port-not-replacement",
    "title": "아이패드 프로 12.9 5세대 충전 안됨 수리｜이천에서 방문한 강변점 충전단자 교체",
    "branch": "강변점",
    "device": "아이패드프로12.9 5세대",
    "model": "",
    "symptom": "충전안됨",
    "seo_keyword": "충전안",
    "repair_content": "안녕하세요. 아이스마일어게인 강변점입니다. 오늘은 경기 이천에서 찾아주신 고객님의 아이패드 프로 12.9인치 5세대 충전 불량 수리 사례를 소개합니다. 일주일 정도 충전이 됐다 안 됐다 하는 증상이 이어지다가 결국 충전이 전혀 되지 않았던 제품으로, 분해 점검에서 충전단자 부식을 확인하고 단자 교체 후 정상 충전을 확인했습니다.",
    "content_sections": [
      {
        "title": "수리 초기와 상태 확인",
        "content": "간헐적인 충전 불량에서 충전이 되지 않는 상태로\n\n어제 오후 강변점에 방문해주신 고객님께서는 약 일주일 전부터 충전케이블을 연결해도 충전이 되다 말다 하는 증상이 있었다고 말씀해주셨습니다. 처음에는 간헐적으로 충전이 가능했지만, 이후에는 케이블을 연결해도 더 이상 충전되지 않아 경기 이천에서 수리를 위해 찾아주셨습니다. 화면은 켜지는 상태였지만 충전이 되지 않으면 남아 있는 배터리를 모두 사용한 뒤에는 기기를 사용할 수 없기 때문에 원인 확인이 필요한 상황이었습니다.\n\n아이패드 충전 불량은 충전단자 자체의 손상뿐 아니라 메인보드의 충전 관련 이상도 함께 살펴봐야 합니다. 겉으로 나타나는 증상만으로 단자 교체 여부를 확정하기는 어려워, 접수할 때 고객님께 단자와 보드 양쪽의 가능성을 안내드리고 점검을 진행했습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "수리 중·후기 과정",
        "content": "전면 패널 분리 후 확인된 충전단자 부식\n\n이번 제품의 충전단자를 점검하고 교체하려면 먼저 전면 패널을 분리해야 합니다. 유리와 화면에 파손이 없는 제품이었던 만큼 기존 패널을 보존할 수 있도록 가장자리와 내부 케이블에 주의를 기울여 분리했습니다. 이후 충전단자에 접근할 수 있도록 필요한 부분을 순서대로 분해했습니다.\n\n기존 충전단자를 분리해 확인하니 사진 6처럼 액체 손상에 따른 부식이 상당히 진행되어 있었습니다. 외부에서 케이블을 연결하는 것만으로는 확인하기 어려웠던 손상이 분해 후 드러난 것입니다. 충전단자 부식이 확인된 만큼 해당 부품의 손상을 우선 원인으로 보고, 새 단자를 연결해 충전 반응을 확인하기로 했습니다. 부식된 단자가 발견되더라도 교체 후 실제 충전이 정상적으로 이루어지는지 확인하는 과정이 필요합니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "수리 마무리와 기능 테스트",
        "content": "충전단자 교체 후 정상 충전 확인\n\n사진 7에서는 분리한 기존 단자와 교체할 새 단자의 상태를 비교할 수 있습니다. 기존 단자를 제거하고 새 충전단자를 기기에 연결한 뒤 충전 테스트를 진행했습니다. 그 결과 충전케이블 연결 시 정상적으로 충전되는 것을 확인했습니다. 사진 9에서도 배터리 잔량 옆에 충전 표시가 나타난 모습을 볼 수 있습니다. 이번 아이패드 프로 12.9 5세대는 충전단자 교체로 충전 불량 증상을 해결한 사례입니다.\n\n기기를 인도해드릴 때에는 수리 전 사용하시던 충전케이블도 확인해보시도록 안내드렸습니다. 부식된 단자에 계속 연결해 사용했던 케이블은 접촉부 상태도 함께 살펴볼 필요가 있기 때문입니다. 케이블 접촉부에도 변색이나 부식, 손상이 있다면 해당 케이블의 사용을 중단하고 교체하는 것이 좋습니다. 경기 이천에서 강변점까지 찾아주신 고객님께 감사드립니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "type": "closing",
        "title": "마무리 및 지점안내",
        "content": "실전 팁 — 충전이 끊기는 증상이 반복된다면\n\n충전이 됐다 안 됐다 하는 증상이 반복된다면 케이블을 꺾거나 단자에 힘을 주어 억지로 충전하지 않는 것이 좋습니다. 특히 물기나 부식이 의심될 때에는 충전 시도를 멈추고 기기와 케이블 상태를 함께 점검받으세요. 방문하실 때 평소 사용하던 충전케이블과 충전기를 가져오시면 관련 상태를 확인하는 데 도움이 됩니다. 아이패드 충전 불량은 원인에 따라 수리 범위가 달라지므로, 방문 전 모델명과 증상 발생 시점, 현재 전원이 켜지는지를 알려주시면 상담에 도움이 됩니다.\n\n대중교통으로 강변점 오시는 길\n\n지하철을 이용하실 때에는 2호선 강변역에서 하차한 뒤 1번 출구 방향의 테크노마트 지하 연결통로를 이용하시면 됩니다. 건물 안에서는 17·18호기 엘리베이터를 이용해 판매동 5층으로 올라오신 뒤 B구역 20호 아이스마일어게인 강변점으로 방문해주세요. 먼 거리에서 방문하실 때에는 전화로 부품 재고와 수리 일정을 먼저 확인하시면 좋습니다.\n\n아이스마일어게인 지점 안내\n\n가까운 지점을 편하게 이용해 주세요. 지점별 주소와 연락처는 아이스마일어게인 지점 안내에서도 확인하실 수 있습니다. 빠른 상담 및 수리 문의는 전화 또는 네이버 톡톡을 이용해 주세요.\n\n강변점\t서울특별시 광진구 광나루로56길 85, 강변테크노마트 판매동 5층 B-20호\t02-3424-5295\n선릉점\t서울특별시 강남구 테헤란로 406, 샹제리제센터 A동 406호\t02-554-5295\n신도림 서울특별시 구로구 새말로 97, 신도림테크노마트 9층 57-1번 기둥\t02-2111-8899",
        "image_start": null,
        "image_end": null
      }
    ],
    "created_at": "2026-09-17T06:35:05.667693+00:00",
    "updated_at": "2026-09-17T06:35:05.667693+00:00"
  },
  {
    "slug": "macbook-pro-m2",
    "title": "강남 맥북프로 침수전원불 수리 M2모델 세척 약품 처리 건조 보드수리 데이터 복원수리 완료",
    "branch": "선릉점",
    "device": "맥북프로 M2",
    "model": "",
    "symptom": "음료침수로 인한 맥북프로 전원불 데이터 중요",
    "seo_keyword": "음료침수로 인한 전원불 데이터 중요",
    "repair_content": "📞 대표번호 : **02-554-5295**\n\n💬 **네이버,카카오 톡톡 안내**\n\n전화 연결이 어려운 상황이라면 증상 사진과 함께 톡톡으로 문의를 남겨 주세요.\n\n예상 수리 가능 여부와 진행 방법을 빠르게 안내해 드리겠습니다.\n\n# 선릉 맥북수리 맥북프로 M2 음료 침수 전원 안됨 데이터 살려드린 수리 사례\n\n안녕하세요. 꾸뻑!\n\n아이스마일어게인 선릉점에서 맥북과 애플 제품 수리를 담당하고 있는 엔지니어입니다.\n\n매일 맥북 액체침수, 전원불량, 충전불량, 메인보드 수리, 데이터 복구, 키보드 및 액정 수리까지 다양한 작업을 진행하고 있으며 고객님의 소중한 데이터를 최대한 안전하게 보존하는 것을 가장 중요하게 생각하고 있습니다.\n\n---\n\n## 가방 안에서 조금씩 새어나온 음료가 맥북프로를 침수시켰습니다.\n\n이번에 입고된 제품은 **맥북프로 M2** 모델입니다.\n\n고객님께서는 학교로 이동하는 중 가방 안에 맥북과 음료를 함께 넣어 가지고 이동하셨다고 합니다.\n\n겉으로는 전혀 이상이 없는 줄 알았지만 음료가 컵에서 조금씩 새어나오면서 가방 내부를 적셨고, 맥북도 함께 음료에 노출된 상태였습니다.\n\n처음에는 별다른 문제가 없어 보여 계속 사용하셨지만 시간이 지나면서 갑자기 전원이 켜지지 않는 증상이 발생했습니다.\n\n특히 대학 과제와 졸업 준비 자료, 사진과 중요한 문서들이 모두 저장되어 있어 데이터가 가장 걱정된다고 말씀하시며 급하게 선릉점으로 방문해 주셨습니다.\n\n외관에서는 큰 손상이 보이지 않았지만 자세히 확인해 보니 포트 주변과 하판 틈으로 액체가 유입된 흔적이 확인되었습니다.\n\n침수는 겉보다 내부 손상이 훨씬 심한 경우가 많기 때문에 바로 전원을 다시 켜는 것은 매우 위험합니다.\n\n맥북을 완전히 분해하여 메인보드와 내부 부품을 하나씩 점검했습니다.\n\n음료는 물과 달리 당분과 이물질이 남기 때문에 시간이 지나면 부식이 빠르게 진행될 수 있습니다.\n\n메인보드 곳곳에서도 액체가 지나간 흔적과 오염이 확인되었습니다.\n\n침수된 부위를 전문 장비를 이용하여 세척하고 부식이 진행된 부분을 꼼꼼하게 제거했습니다.\n\n회로 손상 여부를 확인하면서 데이터 저장장치까지 함께 점검을 진행하였습니다.\n\n무리하게 전원을 인가하면 손상이 더욱 커질 수 있기 때문에 모든 과정은 단계별로 안전하게 진행합니다.\n\n세척과 수리를 마친 후 메인보드를 다시 조립하고 전원 테스트를 실시했습니다.\n\n각 전압과 회로를 확인하면서 정상적으로 부팅이 가능한지 여러 차례 검수를 진행하였습니다.\n\n최종적으로 정상 부팅에 성공하였으며 고객님께서 가장 걱정하셨던 중요한 데이터도 모두 정상적으로 확인되었습니다.\n\n문서와 사진, 과제 자료까지 이상 없이 확인되어 고객님께서도 안심하실 수 있었습니다.\n\n침수는 시간이 지날수록 부식이 심해질 가능성이 높기 때문에 가능한 한 빠르게 점검을 받는 것이 무엇보다 중요합니다.\n\n---\n\n# 맥북 침수 후 이렇게 행동하세요.\n\n많은 분들이 실수로 전원을 계속 켜 보거나 충전기를 연결하는 경우가 있습니다.\n\n하지만 이러한 행동은 메인보드 손상을 더욱 크게 만들 수 있습니다.\n\n* 전원을 계속 켜려고 하지 않기\n* 충전기를 연결하지 않기\n* 열풍기 드라이기 등으로 강하게 말리지 않기\n* 가능한 빨리 전문 점검 받기\n\n빠른 점검일수록 데이터를 살릴 가능성도 높아집니다.\n\n---\n\n# 맥북 모델 확인 방법\n\n사용 중인 맥북 모델은\n\n** → 이 Mac에 관하여(About This Mac)** 메뉴에서 확인할 수 있습니다.\n\n또는 제품 하단에 표시된 모델 번호를 통해서도 정확한 모델을 확인할 수 있습니다.\n\n---\n\n# 택배 수리도 가능합니다.\n\n직접 방문이 어려운 경우 전국 어디에서나 택배로 수리를 접수하실 수 있습니다.\n\n### 택배 접수 진행 예시\n\n* 7월 4일 : 고객님 선불 발송\n* 7월 5일 오전 : 선릉점 도착 및 점검\n* 7월 5일 : 침수 세척 및 수리 완료 후 무료 발송\n* 7월 6일 : 고객님 수령\n\n※ 실제 일정은 택배사 물류 상황, 오후 도착 여부, 부품 재고, 수리 난이도, 공휴일 및 택배사 일정 등에 따라 달라질 수 있습니다.\n\n전국에서도 춘천, 순천, 안동, 김해, 제주 등 다양한 지역에서 꾸준히 택배 수리 문의를 보내주고 계십니다.\n\n---\n\n## 함께 보면 좋은 수리 사례\n\n* 맥북에어 M2 침수 전원 안됨 수리\n* 맥북프로 배터리 교체 사례\n* 맥북 충전 불량 USB-C 수리\n* 맥북 액체 유입 메인보드 복구\n* 맥북 데이터 복구 사례\n\n---\n\n## 저희 홈페이지에서 인기 있는 글\n\n* 아이폰 배터리교체\n* 아이패드 액정수리\n* 맥북 액정교체\n* 서피스 배터리교체\n* 애플워치 수리\n\n**강변점**\n서울 광진구 광나루로56길 85 강변테크노마트 5층 B-20호\n강변역 1번 출구\n02-3424-5295\n\n**선릉점**\n서울 강남구 테헤란로 406 샹제리제센터 A동 406호\n선릉역 1번 출구\n02-554-5295\n\n**신도림점**\n서울 구로구 새말로 97 신도림테크노마트 9층 57-1번 기둥\n02-2111-8899\n\n---\n\n맥북프로 M2를 비롯하여 맥북에어, 맥북프로 인텔 모델, M1·M2·M3 시리즈의 침수 수리와 메인보드 수리, 데이터 복구까지 다양한 경험을 바탕으로 꼼꼼하게 점검해 드리고 있습니다.\n\n고객님의 소중한 데이터를 가장 우선으로 생각하며 불필요한 교체보다 정확한 진단과 합리적인 수리를 원칙으로 진행하고 있습니다.\n\n맥북이 침수되었거나 전원이 켜지지 않는다면 혼자 계속 전원을 켜 보시기보다는 먼저 전화 또는 네이버 톡톡으로 상담받아 보세요.\n\n작은 침수라도 빠른 조치가 메인보드와 데이터를 지키는 가장 좋은 방법입니다.",
    "content_sections": [],
    "created_at": "2026-07-05T03:37:41.996097+00:00",
    "updated_at": "2026-07-05T03:37:41.996097+00:00"
  },
  {
    "slug": "surface-pro-8-battery-swelling-no-power-cleaning",
    "title": "서피스프로8 배터리스웰링 전원불 수리 및 내부 클리닝 작업 사례",
    "branch": "선릉점",
    "device": "마이크로소프트 surface pro8",
    "model": "",
    "symptom": "서피스프로8 배터리갑자기 부풀어 오르며 전원 안 켜짐",
    "seo_keyword": "서피스프로8 배터리갑자기 부풀어 오르며",
    "repair_content": "중요한 업무 발표와 리포트 작성을 앞두고 한창 작업에 몰두하시던 대구의 한 고객님께서 갑작스러운 기기 고장으로 큰 난감함에 빠지셨습니다. 잘 사용하던 서피스프로8 화면 측면이 부풀어 오르며 들뜨더니 갑자기 전원이 켜지지 않아, 급하게 택배 접수를 이용해 저희 선릉점에 수리를 맡겨주셨습니다. 입고된 제품은 2026년 8월 19일 접수된 마이크로소프트 서피스프로8(Surface Pro 8, 모델명 1983) 기기입니다.\n\n고객님께서 직접 확인하신 주요 증상은 배터리가 부풀어 올라 액정이 벌어지는 배터리 스웰링(Battery Swelling) 현상과 함께 전원 버튼을 눌러도 반응이 없는 전원 불량 증상이었습니다. 입고 전 정품 충전기를 연결한 상태에서 장시간 고부하 작업을 지속해 온 사용 패턴이 확인되었으나, 다행히 내부 침수나 외부 낙하 충격 흔적은 관찰되지 않았습니다. 입고 직후 정밀 전원 계측 장비인 DC Power Supply(직류 전원 공급 장치)를 연결해 전류 수치를 측정해 본 결과, PMIC(전원 관리 반도체 Chip) 부근으로 정상 전원이 공급되지 않고 내부 보호 회로가 차단되어 전원이 들어오지 않는 상태임을 명확히 확인했습니다.",
    "content_sections": [
      {
        "title": "입고 상태 점검 및 배터리 팽창 전원 불량 정밀 진단",
        "content": "입고 당시 서피스프로8의 외관을 정밀하게 점검하여 배터리 팽창으로 인한 액정 들뜸 범위와 전원 불량 상태를 먼저 확인했습니다. 전면 패널의 상태와 측면 하우징의 벌어짐 정도를 다각도로 측정하고, 전원 계측기를 통해 메인보드 단락 여부를 정밀하게 진단하는 수리 전 초기 점검 단계를 거쳤습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "액정 디지타이저 정밀 분해 및 내부 세척 회로 안정화",
        "content": "기기의 전체적인 외관 구조를 최종 확인한 후, 전면 디스플레이와 터치 패널이 일체화된 Digitizer(디지타이저 및 액정 모듈)를 정밀 열풍 장비로 안전하게 분리했습니다. 액정과 배터리 커넥터를 신속히 분리한 뒤, 기기 내부에 쌓인 먼지와 이물질을 말끔히 세척하는 디테일한 내부 클리닝 작업을 진행했습니다. 이어서 기존 서멀 구리스를 깔끔히 제거하고 CPU thermal paste(열전달 물질)를 재도포하여 발열 방출 및 회로 안정화 작업을 완료했습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "스웰링 배터리 안전 분리·신품 교체 및 최종 기능 검수",
        "content": "배터리 연결 케이블과 커넥터의 이상 여부를 꼼꼼하게 점검한 후, 부풀어 오른 기존 배터리의 내부 셀 단락 및 팽창 상태를 최종 확인하여 전량 안전하게 분리해 냈습니다. 이후 안정성이 검증된 신품 배터리로 정밀하게 교체 장착을 완료했습니다. 수리 작업은 당일 기준 약 1시간 30분에서 2시간 정도 소요되었으며, 정품 규격 배터리 교체 정찰가 기준 비용으로 안내해 드렸습니다. 수리 후에는 화면 출력 및 터치 동작, 전·후면 카메라, Face ID(얼굴 인식 로그인), Type-C 충전 및 데이터 전송, 통신, Wi-Fi 및 Bluetooth 연결 등 8가지 필수 핵심 항목에 대해 최종 점검표를 기준으로 정밀 테스트를 거쳐 모두 정상 작동함을 확인했습니다. 스웰링으로 인한 하우징 미세 변형이 남아있을 수 있으므로 무리한 압력을 피하고 장시간 과충전을 자제해 주시길 당부드립니다. 수리 완료일로부터 90일간 동일 부품에 대한 무상 보증을 지원하며, 본 작성건은 담당 엔지니어 김선릉 작업, 기술 검수자 박강남 최종 검수 완료 후 2026년 8월 19일 자로 최종 발행되었습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "type": "closing",
        "title": "수리후 회복을 위한 전문가 수리 총평 및 접수 안내",
        "content": "이번 서피스프로8 수리는 부풀어 오른 배터리로 인한 위험성을 신속하게 제거하고, 섬세한 내부 세척과 회로 안정화 작업, 그리고 신품 배터리 교체를 통해 기기의 성능과 안전성을 완벽히 되찾아 드린 성공적인 수리 사례였습니다. 중요한 업무 자료를 모두 안전하게 보존해 드릴 수 있어 매우 뜻깊었으며, 앞으로도 과충전을 자제하시며 안전하게 사용하시기를 바랍니다.\n\n아이스마일어게인은 전국 어디서나 신속하고 정확한 수리 서비스를 제공하고 있습니다.\n\n선릉점: 서울 강남구 테헤란로 406 샹제리제센터 A동 406호 / 02-554-5295\n\n강변점: 서울 광진구 광나루로56길 85 강변테크노마트 5층 B-20호 / 02-3424-5295\n\n신도림점: 서울 구로구 새말로 97 신도림테크노마트 9층 57-1번 기둥 / 02-2111-8899\n\n빠른 수리 상담 및 예약은 카카오톡 문의, 네이버 톡톡 상담, 또는 공식 홈페이지 온라인 접수를 이용해 주시면 친절히 안내해 드리겠습니다.",
        "image_start": null,
        "image_end": null
      }
    ],
    "created_at": "2026-08-19T08:25:46.828534+00:00",
    "updated_at": "2026-08-19T08:25:46.828534+00:00"
  },
  {
    "slug": "surface-laptop-3-microphone-no-power-not-charging-repair",
    "title": "서초동 변호사 사무실 서피스랩탑3 전원불 충전안됨 수리! 강남·역삼·삼성 서피스 수리 전문 선릉점",
    "branch": "선릉점",
    "device": "마이크로소프트 서피스랩탑3",
    "model": "",
    "symptom": "전원이켜지지 않고 충전도 안되고 있습니다.",
    "seo_keyword": "전원이켜지지 않고",
    "repair_content": "서초동 변호사 사무실의 급박했던 월요일 아침, 서피스랩탑3 전원불 및 충전불가 긴급 복구 후기\n\n지난 주말, 서초동 변호사 사무실에서 근무하시는 고객님께서 중요한 재판 서류 및 자문 문서를 작성하시던 중 갑자기 서피스랩탑3의 전원이 꺼지고 충전기(MS Surface Charger)를 연결해도 전혀 반응하지 않는 심각한 전원 고장이 발생했습니다. 주말 동안 업무를 전혀 진행하지 못해 매우 당황하셨고, 월요일 아침 매장 오픈 시간에 맞춰 선릉점에 가장 먼저 방문하여 빠른 긴급 수리를 요청해주셨습니다.\n\n당사는 고객님의 시급한 업무 복구를 위해 입고 즉시 1:1 정밀 진단에 착수했습니다. 점검 결과, 전원 관리 핵심 회로(PMIC) 부근의 전압 강하 및 과전류 차단 현상을 확인하였으며, 메인보드 전원부 소자 교체와 내부 정밀 세척 작업을 거쳐 안전하고 완벽하게 정상 작동 상태로 복구해 드렸습니다.",
    "content_sections": [
      {
        "title": "수리 초기와 상태 확인 및 정밀 진단",
        "content": "전원이 전혀 켜지지 않고 충전 케이블을 연결해도 LED 반응이 없는 서피스랩탑3의 외관 상태 및 수리 전 기본 점검을 진행하는 과정입니다. DC 파워 서플라이(DC Power Supply : 정밀 직류 전원 공급 장치)를 연결하여 메인 전원 라인에 과전류가 흐르거나 쇼트(합선)가 발생했는지 정밀하게 측정을 시작했습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "하판 안전 분해 및 내부 정밀 세척 작업",
        "content": "전원 고장의 근본적인 원인을 규명하기 위해 하판 커버를 안전하게 분리하고 내부 메인보드와 연결된 각종 케이블 및 부품들을 정교하게 해체했습니다. 분해 과정 중 내부 쿨링팬과 하우징 구석구석에 쌓인 이물질과 먼지를 말끔히 제거하는 디테일한 내부 클리닝(세척)을 실시했습니다. 이는 기기 내부의 발열 방출 효율을 극대화하고, 회로 전체의 전기적 안정성을 확보하기 위한 필수적인 작업입니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "전원 회로 커넥터 점검 및 메인보드 소자 수리",
        "content": "메인보드의 핵심 전력 제어를 담당하는 PMIC(Power Management Integrated Circuit : 전력 관리 통합 회로) 및 주변 전원 회로 라인을 세밀하게 점검했습니다. 지속적인 고전압 충격으로 인해 데미지를 입은 전원 커넥터 부위와 손상된 회로 부품을 정밀 장비를 활용해 신속하게 교체 및 복구하였으며, 메인 전원 공급이 기기 전체에 안정적으로 전달되도록 정교한 회로 수리를 진행했습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "부품 재조립 및 전원·충전·디스플레이 종합",
        "content": "회로 복구 및 교체 작업이 완료된 메인보드에 부품들을 정확한 위치에 장착한 뒤 역순으로 정밀하게 조립을 완료했습니다. 이후 EDL Mode(Emergency Download Mode : 긴급 복구 모드) 체크 및 펌웨어 안정성 점검을 진행했으며, 디지타이저(Digitizer : 터치 및 스크린 입력 인식 장치)의 정상 작동 여부, 충전 전류 산출 및 배터리 완충 테스트까지 종합적으로 거쳐 신품 수준의 완벽한 정상 작동 상태를 최종 확인했습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "type": "closing",
        "title": "마무리 및 지점안내",
        "content": "[수리 총평 및 기기 유지관리 팁]\n서피스 시리즈는 정밀 메인보드 회로와 고전압 충전 단자가 직접 연결되어 있는 구조적 특성을 가지고 있어, 반드시 인증된 정품 충전기를 사용하시는 것을 권장합니다. 또한 충전 단자나 내부 통풍구에 먼지가 쌓일 경우 발열로 인한 회로 쇼트가 발생할 수 있으므로 주기적인 세척 관리가 중요합니다. 중요한 재판 서류 작업으로 크게 불안해하셨던 서초동 변호사 고객님께 당일 완벽하게 수리된 서피스랩탑3를 전달해 드릴 수 있어 매우 뜻깊은 수리였습니다.\n\n[아이스마일어게인 전 지점 안내 및 빠른 접수 안내]\n\n선릉점: 서울 강남구 테헤란로 406 샹제리제센터 A동 406호 (☎ 02-554-5295)\n\n강변역점: 서울 광진구 광나루로56길 85 강변테크노마트 5층 B-20호 (☎ 02-3424-5295)\n\n신도림점: 서울 구로구 새말로 97 신도림테크노마트 9층 57-1번 기둥 (☎ 02-2111-8899)\n\n궁금하신 점은 네이버 톡톡 상담, 카카오톡 문의 또는 온라인 빠른 접수 채널을 이용해 주시면 언제든 친절하고 상세하게 안내해 드리겠습니다.",
        "image_start": null,
        "image_end": null
      }
    ],
    "created_at": "2026-08-10T07:00:56.325696+00:00",
    "updated_at": "2026-08-10T07:00:56.325696+00:00"
  },
  {
    "slug": "lenovo-legion-70-boot-issue-repair",
    "title": "레노버 리전 Y700 2세대(TB373) 무한 재부팅 벽돌 복구 및 반글화 Google Play 설치 수리기",
    "branch": "강변점",
    "device": "레노버 태블릿 TB373",
    "model": "",
    "symptom": "갑자기 이상한 영문 문구뜨면서 전원켜지지 않음 벽돌됨",
    "seo_keyword": "갑자기 이상한 영문 문구뜨면서",
    "repair_content": "중요한 업무 자료와 개인 소장 영상, 그리고 퇴근 후 소소한 즐거움이 되어주던 레노버 리전 Y700 2세대(TB373) 태블릿이 갑자기 이상한 영문 문구만 띄운 채 전원이 켜지지 않는 무한 재부팅 벽돌 증상이 발생하여 고객님께서 깊은 답답함을 안고 강변점을 찾아주셨습니다. 이번 입고 기기는 중국 내수용 순정 상태로 사용 중 시스템 업데이트 직후 전원 부팅 불가 및 무한 락 현상이 발생한 건입니다. 입고 직후 전원 수신부 및 외관 상태를 종합적으로 점검한 결과, 기계적인 침수나 내부 외상 부식 흔적은 없었으며, 전원 케이블 연결 시 전류 소비 반응을 체크한 뒤 시스템 파티션 손상으로 인한 무한 재부팅(Infinite Bootloop) 및 전원 불량 증상임을 정확히 판정했습니다. 아이스마일어게인 강변점에서는 정밀 디바이스 복구 장비 장착과 함께 내부 미세 먼지 세척 작업, 안전한 글로벌롬 커스텀 작업, 반글화 작업, 그리고 Google Play 스토어 정품 인스톨까지 한 번에 완벽히 해결해 드렸습니다.",
    "content_sections": [
      {
        "title": "입고 직후 기기 상태 점검 및 소프트웨어 락 확인",
        "content": "소프트웨어 락 확인\n\n고객님께서 갑작스러운 영문 오류 메시지와 함께 부팅이 되지 않는 증상으로 가져오신 레노버 리전 Y700 2세대(TB373) 태블릿의 외관 및 초기 진단 과정입니다. 충전 단자 부근의 단순 오염이나 고속 충전 시 발생할 수 있는 이상 전압 공급 여부를 먼저 측정하였으며, 정밀 전원 공급 장치(DC Power Supply) 계측을 통해 메인보드 숏트가 아닌 펌웨어 파티션 꼬임으로 인한 소프트웨어 벽돌 상태임을 확인하였습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "내부 먼지 세척,보드 점검 및 비상 복구 모드(EDL Mode) 진입",
        "content": "시스템 복구 및 메인보드 회로의 안정성을 확보하기 위해 외장 패널 및 디스플레이 커넥터를 세심하게 분해합니다. 분해 과정에서 내부 메인보드 표면 및 방열판 부근에 쌓인 미세 먼지와 이물질을 전용 클리너로 깔끔하게 클리닝(내부 세척) 처리하여 수리 후 발생할 수 있는 발열 방출 저하 및 회로 불안정 요소를 미리 예방하였습니다. 이후 AP 메인 칩셋의 강제 롬 라이팅을 위해 강제 다운로드 모드(EDL Mode: Emergency Download Mode)로 진입시킨 뒤 펌웨어 복구 작업을 진행하였습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "글로벌롬 플래싱(Flashing), 반글화 적용 및 종합 점검",
        "content": "시스템 파티션을 완전히 초기화한 후 최신 안정화 버전의 롬 라이팅(Flashing: 펌웨어 쓰기 작업)을 실행하여 정상적으로 한글 로컬라이징(반글화) 및 Google Play 서비스 인스톨을 완벽하게 완료하였습니다. 수리 완료 후 디스플레이 터치(Digitizer) 감도, 전·후면 카메라 작동 유무, Wi-Fi 및 블루투스 통신 연결, 충전 회로 승압 상태까지 항목별 표준 최종 점검표에 맞춰 꼼꼼하게 검증을 수행하였습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "type": "closing",
        "title": "수리 총평 및 당부사항",
        "content": "손상되었던 시스템 파티션이 정상적으로 복구되면서 무한 재부팅 현상이 말끔히 해결되었고, 한국어 설정 및 구글 서비스 이용까지 완전하게 처리되어 신품 수준의 최적화 상태로 고객님 품에 전달되었습니다. 내수용 태블릿 사용 시 시스템 자동 업데이트 기능은 롬 꼬임의 원인이 될 수 있으므로 수동 업데이트로 관리해 주시는 것을 권장해 드립니다.\n\n수리 정보 및 최종 검수 내역\n접수 지점 및 발행 정보: 아이스마일어게인 강변점 / 엔지니어 작성 및 검수 완료 / 발행일: 2026년 10월 7일\n\n입고 기기: 레노버 리전 Y700 2세대 (TB373) 및 아이폰 14 프로 블랙 시리즈 수리 전문\n\n수리 항목: 무한 재부팅 벽돌 복구, 내부 회로 먼지 세척, 글로벌롬 설치, 반글화 및 구글 스토어 세팅\n\n작업 시간 및 비용 안내: 작업 시간은 상태에 따라 약 1시간~2시간 소요되며, 소프트웨어 벽돌 복구 외에 메인보드 물리 손상이나 액정·배터리 교체 필요 여부에 따라 수리 비용이 조정될 수 있습니다.\n\n최종 점검표 (Pass): 화면 출력 정상 / 터치 반응 정상 / 전·후면 카메라 정상 / Face ID 및 센서 정상 / C타입 충전 및 전원 유지 정상 / Wi-Fi 및 블루투스 통신 정상 / 데이터 파티션 안정성 검증 완료\n\n아이스마일어게인 전 지점 안내\n강변역점: 서울 광진구 광나루로56길 85 강변테크노마트 5층 B-20호 (☎ 02-3424-5295)\n\n선릉점: 서울 강남구 테헤란로 406 샹제리제센터 A동 406호 (☎ 02-554-5295)\n\n신도림점: 서울 구로구 새말로 97 신도림테크노마트 9층 57-1번 기둥 (☎ 02-2111-8899)\n\n온라인 수리 문의 및 카카오톡 문의, 네이버 톡톡 상담을 통해 24시간 실시간 상담이 가능합니다. 궁금하신 점은 언제든 편하게 문의해 주시기 바랍니다.",
        "image_start": null,
        "image_end": null
      }
    ],
    "created_at": "2026-10-07T11:26:51.78686+00:00",
    "updated_at": "2026-10-07T11:26:51.78686+00:00"
  },
  {
    "slug": "lenovo-y700-repair",
    "title": "레노버 y700 신형 4세대 벽돌 복구및 반글화+구글스토어설치",
    "branch": "선릉점",
    "device": "레노버 태블릿 레노버 y700 4세대",
    "model": "",
    "symptom": "중국에서 직구로 구매한 제품 잘 사용하던중 업데이트를 잘못해서 벽돌발생됨",
    "seo_keyword": "중국에서 직구로 구매한 제품 잘 사용하던중 업데이트를 잘못해서",
    "repair_content": "국내외에서 큰 인기를 끌고 있는 레노버 y700 4세대 태블릿을 중국 직구로 구매하여 평소 학업과 영상 시청용으로 유용하게 쓰시던 중, 시스템 업데이트 과정에서 치명적인 오류가 발생하여 화면이 아예 켜지지 않는 이른바 '벽돌' 현상으로 입고되었습니다. 중요한 데이터를 백업하기도 전에 갑작스럽게 기기가 멈춰버려 당혹스러우셨을 텐데요. 멀리 대전 지역에서 택배로 안전하게 보내주신 이 태블릿의 막힌 시스템을 시원하게 복구해 드리기 위해 테헤란로 중심에 위치한 아이스마일어게인 선릉점에서 곧바로 정밀 점검과 소프트웨어 복구 작업에 돌입했습니다.",
    "content_sections": [
      {
        "title": "철저한 사전 점검과 내부 분해 계측",
        "content": "입고된 기기를 작업대에 안전하게 거치한 뒤 전면과 측면 외관 상태를 꼼꼼히 살피며 충격 흔적이나 물리적 손상 여부를 확인하는 수리 전 점검부터 진행했습니다. 곧바로 정밀 수리를 이어가기 위해 고정 나사를 안전하게 해제하고, EDL Mode (Emergency Download Mode, 강제 다운로드 및 부트로더 제어 상태) 진입 가능 여부와 메인보드 전력 안정을 담당하는 PMIC (Power Management Integrated Circuit, 전력 관리 통합 회로) 주변의 전류 흐름을 DC Power Supply (직류 전원 공급 장치) 장비를 연결하여 세밀하게 계측했습니다. 이어 디스플레이 케이블과 메인보드 커넥터 결합 부위를 조심스럽게 분리하는 외장 패널 분해 과정을 거쳐 내부 구조를 완전히 개방했습니다. 이 과정에서 오랜 사용으로 인해 틈새에 유입된 미세 먼지와 이물질을 전용 세척제로 깨끗하게 클리닝하여, 차후 발생할 수 있는 내부 발열 방출을 돕고 회로 안정화 작업을 함께 병행했습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "소프트웨어 복구 및 클리닝 공정",
        "content": "강남권 인근의 대치나 도곡, 개포 지역에서 찾아주시는 직장인분들뿐만 아니라 전국 각지에서 보내주신 소중한 기기들 모두 원칙에 입각해 정밀 분석과 시스템 복구 공정을 거치고 있습니다. 메인보드와 연결된 Digitizer (디지타이저, 터치 패널의 좌표를 인식하여 디지털 신호로 변환해 주는 부품) 및 통신 라인의 신호 감도를 가조립 상태에서 면밀히 체크했습니다. 아울러 내부 프레임 구석에 쌓인 미세 이물질을 말끔히 털어내는 디테일한 클리닝 작업을 병행하여 발열 방출 효율을 높이고 메인보드 회로 안정성을 탄탄하게 다져주었습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "최종 점검과 꼼꼼한 품질 검수 완료",
        "content": "벽돌 상태였던 시스템을 정상적으로 되돌리는 Flashing (플래싱, 펌웨어 및 운영체제 이미지 재설치 작업) 공정과 내부 클리닝이 모두 끝난 후, 완벽한 정상 가동 여부를 확인하기 위해 철저한 최종 점검표 검수에 들어갔습니다. 부팅 직후 운영체제 이미지의 무결성을 확인하는 상태와 함께 메인보드 전력 안정을 담당하는 PMIC (Power Management Integrated Circuit, 전력 관리 통합 회로) 주변의 전압 흐름이 안정적인지 재차 교차 계측했습니다. 아울러 터치 패널의 신호를 정확히 읽어내는 Digitizer (디지타이저, 터치 좌표 변환 부품)의 반응 속도와 무선 통신 감도, 최종 충전 테스트까지 빠짐없이 거쳐 출고 준비를 완벽하게 마쳤습니다. 기본 하드웨어 체크후에 소프트웨어 부분도 점검했고 반글화와 구글 플레이스토어 접속여부도 확인했습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "type": "closing",
        "title": "마무리 및 지점안내",
        "content": "이번 레노버 y700 4세대 태블릿 벽돌 복구 수리는 택배 발송일 기준 신속하게 완료되었으며, 수리 비용은 점검 공임 외에 추가 변동 조건 없이 투명하게 처리되었습니다. 수리 완료 후에는 향후 시스템 업데이트 시 주의해야 할 점 등 유용한 유지관리 팁을 함께 안내해 드렸습니다. 소중한 기기를 믿고 맡겨주셔서 진심으로 감사드리며, 앞으로도 늘 쾌적하고 안정적으로 사용하시기를 바랍니다. 아이스마일어게인은 고객님의 편의를 위해 서울 주요 거점에 3개 지점을 운영하고 있으며, 방문이 어려우신 경우 편리한 택배 접수나 온라인 채널을 이용하실 수 있습니다. 강변점: 서울 광진구 광나루로56길 85 강변테크노마트 5층 B-20호 / 02-3424-5295 선릉점: 서울 강남구 테헤란로 406 샹제리제센터 A동 406호 / 02-554-5295 신도림점: 서울 구로구 새말로 97 신도림테크노마트 9층 57-1번 기둥 / 02-2111-8899 빠른 접수 및 문의: 온라인 수리 문의 및 카카오톡·네이버 톡톡(강변점 상담 / 선릉점 상담)을 통해 실시간으로 친절한 상담을 받아보실 수 있습니다.",
        "image_start": null,
        "image_end": null
      }
    ],
    "created_at": "2026-10-14T13:09:43.968599+00:00",
    "updated_at": "2026-10-14T13:09:43.968599+00:00"
  },
  {
    "slug": "macbook-pro-13-logic-board-water-damage-cleaning",
    "title": "맥북프로 13인치 커피 침수 수리 및 키보드·메인보드 정밀 세척 후기",
    "branch": "강변점",
    "device": "애플 맥북프로13인지",
    "model": "",
    "symptom": "커피숍에서 커피를 쏟아 맥북침수 키보드 안눌림 수리 의뢰",
    "seo_keyword": "커피숍에서 커피를 쏟아 맥북침수 키보드 안눌림 수리 의뢰",
    "repair_content": "중요한 업무나 과제를 위해 카페에서 집중하던 중, 실수로 음료나 커피 쏟음 사고를 겪으면 순간 막막하고 당황스럽기 마련입니다. 이번에 저희 강변점으로 긴급 접수된 애플 맥북프로 13인치 모델 역시 카페에서 작업 중 커피를 쏟은 직후 키보드 작동 불량 및 일부 키 안눌림 증상이 발생하여 방문해 주신 고객님의 사례입니다. 맥북 침수 발생 시 전원이 들어온 상태를 유지하거나 계속 사용을 시도하면 내부 회로 단락(Short)으로 인한 메인보드 손상이나 데이터 손실로 이어질 수 있어 즉각적인 전원 차단과 정밀 세척이 매우 중요합니다.\n\n저희 전문 엔지니어팀은 입고 직후 전류 측정 장비인 DC Power Supply(직류 전원 공급 장치)를 활용하여 메인 전원부와 PMIC(Power Management IC, 전력 관리 전용 칩셋)의 전류 흐름을 안전하게 계측하였습니다. 하판 정밀 분해 결과 메인보드 전원부의 회로 단락은 다행히 피했으나, 키보드 하부 메커니즘과 내부 케이블 커넥터 부위에 커피 잔여물이 스며들어 부식이 진행 중인 상태였습니다. 이에 초음파 세척기를 통한 메인보드 화학 세척과 키보드 잔여물 세척, 내부 이물질 클리닝, 그리고 써멀 컴파운드 재도포를 통한 발열 방출 및 회로 안정화 작업을 일괄 진행하였습니다.\n\n수리 완료 후에는 Retina 디스플레이 화면 출력, 키보드 전 키 입력, 트랙패드 동작, 카메라, Magsafe/Type-C 충전 전압, Wi-Fi 및 블루투스 통신, 데이터 보존 유무, 스피커 음출 등 총 14가지 항목의 최종 점검표를 거쳐 정상 출고되었습니다. 침수 수리 비용은 회로 부식 및 부품 교체 여부에 따라 변동될 수 있으며, 본 건은 정밀 세척 및 라인 정비로 원활히 해결되어 합리적인 비용과 최단의 작업 시간으로 복구되었습니다. 본 작업은 2026년 9월 18일 담당 엔지니어 작성 및 검수자가 최종 점검을 완료하였습니다.",
    "content_sections": [
      {
        "title": "수리 초기와 상태 확인",
        "content": "강변점으로 접수된 애플 맥북프로 13인치 기기의 입고 당시 전면 및 측면 외관 상태를 점검하는 초기 과정입니다. 커피 침수 직후 키보드 안눌림 및 오작동 증상이 확인되어 추가적인 회로 손상을 방지하고자 즉시 전원을 차단하고 외관과 하판 유격 상태를 살폈습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "하판 분해 및 내부 정밀 점검",
        "content": "침수 범위를 확인하기 위해 하판을 분해하고 내부 구조를 정밀 점검하는 단계입니다. 키보드 하단과 내부 회로로 유입된 커피 액체 잔여물을 확인했으며, 먼지 제거 및 이물질 클리닝 작업을 통해 발열 방출 경로를 확보하고 안전한 회로 세척을 준비했습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "회로 계측 및 부품 손상 점검",
        "content": "키보드 연결 케이블 및 메인보드 커넥터 부위를 계측 장비로 정밀 점검하는 과정입니다. 잔여물로 인한 부식 상태를 측정하고 PMIC(전력 관리 칩셋) 주변 전원 라인 이상 유무를 확인하여, 교체가 필요한 부품과 세척 복구가 가능한 회로를 세심하게 구분했습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "title": "보드·키보드 세척 및 최종 기능 테스트",
        "content": "화학 세척 및 건조 작업을 완료한 후 내부 부품을 정확히 재장착하는 마무리 단계입니다. 조립 후 화면 정상 출력, 키보드 입력, 트랙패드 반응, 충전 전류, Wi-Fi 통신 및 데이터 보존 상태를 정밀하게 검수하여 완벽한 출고 상태를 완성했습니다.",
        "image_start": 0,
        "image_end": 0
      },
      {
        "type": "closing",
        "title": "수리 총평 및 아이스마일어게인 지점안내",
        "content": "침수 수리를 마친 기기는 내부 안정화를 위해 당분간 완충 상태에서 고부하 작업을 피해주시고 음료 주변 사용 시 주의를 부탁드립니다. 아이스마일어게인은 수리한 부품 및 작업에 대해 철저한 품질보증을 제공하며, 대구, 부산, 광주 등 전국 주요 도시에서 이용 가능한 편리한 택배 접수 서비스와 방문 수리를 함께 운영하고 있습니다.\n\n강남, 선릉, 역삼 등 강남권 지역은 물론 가까운 지점을 통해 빠른 정밀 점검을 받아보실 수 있습니다. 소중한 기기와 데이터를 믿고 맡겨주신 고객님께 깊이 감사드리며, 언제나 정직하고 완벽한 기술력으로 보답하겠습니다.\n\n강변역점: 서울 광진구 광나루로56길 85 강변테크노마트 5층 B-20호 (☎ 02-3424-5295)\n\n선릉점: 서울 강남구 테헤란로 406 샹제리제센터 A동 406호 (☎ 02-554-5295)\n\n신도림점: 서울 구로구 새말로 97 신도림테크노마트 9층 57-1번 기둥 (☎ 02-2111-8899)\n\n빠른 상담 채널: 네이버 톡톡 상담, 카카오톡 문의, 홈페이지 온라인 빠른 접수",
        "image_start": null,
        "image_end": null
      }
    ],
    "created_at": "2026-09-18T02:42:43.23871+00:00",
    "updated_at": "2026-09-18T02:42:43.23871+00:00"
  },
  {
    "slug": "레노버노트북-액정파손교체수리",
    "title": "선릉점 레노버싱크 액정 파손 교체 수리 사례",
    "branch": "선릉점",
    "device": "레노버싱크",
    "model": "",
    "symptom": "충격 액정파손",
    "seo_keyword": "충격 액정파손",
    "repair_content": "안녕하세요! 전국 어디서나 믿고 맡겨주시는 노트북/태블릿 전문 수리점, 아이스마일어게인입니다! 🛠️\n\n항상 진심으로 감사드립니다!\n\n오늘 아이스마일어게인이 소개해 드릴 사례는 선릉역 인근 직장인 고객님께서 다급하게 방문해 주신 레노버 싱크 노트북 액정 파손 교체 수리 후기입니다. 화면이 완전히 깨져서 업무가 마비될 뻔한 노트북을 어떻게 당일 복원했는지 보여드릴게요!\n\n💻 접수 증상 : 내부 충격으로 인한 레노버 노트북 액정 파손\n이번에 선릉점으로 접수된 레노버 싱크 모델은 노트북 사이에 이어폰을 두고 그대로 화면을 닫으시는 바람에 액정이 내부에서부터 금이 가버린 상태였습니다.\n\n노트북 전원을 켜보니 화면 전반에 세로줄과 가로줄이 무지개색으로 번지면서 마우스 포인터조차 확인하기 힘들 정도로 패널이 심각하게 손상되어 있었습니다.\n\n💡 아이스마일어게인이 전하는 노트북 관리 팁!\n최근 출시되는 노트북들은 베젤이 얇고 액정이 슬림하게 나오기 때문에 가벼운 충격에도 쉽게 파손됩니다. 키보드 위에 펜이나 이어폰을 올려둔 채 무심코 모니터를 닫지 않도록 항상 주의해 주세요!\n\n🛠️ 선릉점 레노버 싱크 액정 교체 과정\n제조사 공식 센터의 수리 비용과 며칠씩 걸리는 대기 시간 때문에 당장 업무 처리가 급하셨던 고객님을 위해, 저희 아이스마일어게인 선릉점에서 당일 즉시 수리로 진행해 드렸습니다. 노트북 내부 데이터는 안전하게 보존되니 안심하셔도 됩니다!\n\n1. 전원 차단 및 안전한 분해 작업\n노트북 액정 수리 시 가장 먼저 해야 할 중요한 작업은 메인보드 쇼트를 방지하기 위해 배터리를 안전하게 분리하고 전원을 완전히 차단하는 것입니다. 그 후 레노버 싱크 모델의 전면 베젤을 상처 없이 깔끔하게 분리해 줍니다.\n\n2. 파손된 LCD 패널 탈거 및 내부 정밀 크리닝\n상판 프레임에서 고장 난 레노버 액정 패널을 조심스럽게 탈거합니다. 이때 액정이 깨지면서 미세하게 유입되었을 수 있는 이물질과 먼지들을 제거하기 위해 내부 크리닝(청소) 작업을 꼼꼼하게 진행합니다.\n\n3. 교체용 새 액정 장착 및 기본 기능 테스트\n레노버 싱크 모델에 딱 맞는 고화질 교체용 새 액정 패널을 준비하여 역순으로 정밀하게 조립합니다. 베젤을 완전히 덮기 전에 화면이 선명하게 잘 나오는지, 터치나 카메라, 무선 통신(Wi-Fi, 블루투스) 기능 등에 이상이 없는지 다각도로 정밀 테스트를 거칩니다.\n\n📦 거리가 멀어도 걱정 뚝! 전국 택배 수리 안내\n저희 아이스마일어게인은 지점 방문이 어려우신 분들을 위해 안전한 택배 수리 서비스를 활발히 운영하고 있습니다.\n\n거리가 멀다고 고민하지 마시고 언제든 편하게 보내주세요!\n\n✨ 수리 완료! 선명하게 되살아난 레노버 노트북\n모든 검수 과정과 크리닝, 조립 작업이 마무리되었습니다!\n\n처음 입고되었을 때의 무지개색 세로줄은 찾아볼 수 없을 정도로 깨끗하고 선명한 화질을 자랑합니다. 색감 표현이나 밝기도 기존과 다름없이 훌륭하며, 무엇보도 소중한 업무 데이터가 그대로 살아있어 고객님께서 아주 크게 안심하시며 만족해하셨습니다. 👍\n\n📍 아이스마일어게인 지점 안내 (선릉역 수리는 여기로!)\n노트북, 패드, 스마트폰 액정이 깨졌거나 먹통이 되었을 때 언제든 가까운 지점으로 연락해 주시면 아이스마일어게인이 친절하고 투명하게 상담해 드리겠습니다!\n\n선릉점 (선릉역 1번 출구 도보 1분 거리!)\n\n주소 : 서울 강남구 테헤란로 406 샹제리제센터 A동 406호\n\n전화 : 02-554-5295\n\n강변점\n\n주소 : 서울 광진구 광나루로56길 85 강변테크노마트 5층 B-20호\n\n전화 : 02-3424-5295\n\n신도림점\n\n주소 : 서울 구로구 새말로 97 신도림테크노마트 9층 57-1번 기둥\n\n전화 : 02-2111-8899\n\n💬 실시간 빠른 문의: 네이버 톡톡으로 아이스마일어게인에게 문의하기\n\n오늘도 아이스마일어게인을 믿고 소중한 기기를 맡겨주셔서 진심으로 감사합니다. 늘 신속하고 정확한 수리로 보답하겠습니다. 행복한 하루 보내세요!\n\n선릉점 레노버 레노버싱크 충격 액정파손 수리사례 이미지 [선릉역 노트북수리] 레노버 싱크 액정 파손 당일 교체 수리, 선릉점에서 새 액정으로 수리 완료!",
    "content_sections": [],
    "created_at": "2026-06-06T11:53:55.83808+00:00",
    "updated_at": "2026-06-06T11:53:55.83808+00:00"
  }
];

const cases = [
  {
    slug: "iphone-15-screen-water-damage-no-display-repair",
    device: "아이폰",
    model: "15",
    seo_keyword: "화장실 침수이후 1시간 가량은 이상없다가 갑자기 전원재부팅",
    repair_content: "수분 침투로 상해 있던 액정 모듈을 교체하고 커넥터 단자를 완벽히 보수했습니다. 디스플레이 화면 출력, 터치 반응속도 등 모든 기능이 정상 작동함을 확인했습니다.",
    action: "내부 세척·건조, 액정 교체 및 커넥터 보수",
    result: /화면 출력과 터치·충전/,
  },
  {
    slug: "ipad-pro-12-9-95th-charging-port-not-replacement",
    device: "아이패드",
    model: "프로 12.9인치 5세대",
    seo_keyword: "충전안",
    repair_content: "충전단자 부식을 확인했습니다. 새 충전단자를 기기에 연결한 뒤 충전 테스트를 진행하여 정상적으로 충전되는 것을 확인했습니다.",
    action: "부식된 충전단자 교체",
    result: /정상 충전을 확인/,
  },
  {
    slug: "macbook-pro-m2",
    device: "맥북",
    model: "프로 M2",
    seo_keyword: "음료침수로 인한 전원불 데이터 중요",
    repair_content: "침수된 부위를 전문 장비를 이용하여 세척했습니다. 세척과 수리를 마친 후 메인보드를 조립했습니다. 최종적으로 정상 부팅에 성공하였으며 중요한 데이터도 모두 정상적으로 확인되었습니다.",
    action: "침수 부위 세척 및 메인보드 수리",
    result: /정상 부팅과 기존 문서·사진 데이터 접근/,
  },
  {
    slug: "surface-pro-8-battery-swelling-no-power-cleaning",
    device: "서피스",
    model: "프로 8",
    seo_keyword: "서피스프로8 배터리갑자기 부풀어 오르며",
    repair_content: "부풀어 오른 기존 배터리를 신품 배터리로 정밀하게 교체 장착했습니다. 최종 점검표를 기준으로 정밀 테스트를 진행했습니다. 화면, Face ID(얼굴 인식 로그인), 터치 등 8가지 필수 핵심 항목 모두 정상 작동함을 확인했습니다.",
    action: "배터리 교체 및 내부 세척",
    result: /화면·터치·충전과 무선 연결/,
  },
  {
    slug: "surface-laptop-3-microphone-no-power-not-charging-repair",
    device: "서피스",
    model: "랩탑 3",
    seo_keyword: "전원이켜지지 않고",
    repair_content: "메인보드 전원부 소자 교체와 내부 정밀 세척을 진행했습니다. 이후 EDL Mode(Emergency Download Mode : 긴급 복구 모드) 체크 및 펌웨어 안정성 점검을 진행했으며, 충전 전류 산출 및 배터리 완충 테스트를 거쳐 정상 작동 상태를 최종 확인했습니다.",
    action: "메인보드 전원부 소자 교체 및 내부 세척",
    result: /전원·충전과 터치 작동/,
  },
  {
    slug: "lenovo-legion-70-boot-issue-repair",
    device: "레노버 태블릿",
    model: "TB373",
    seo_keyword: "갑자기 이상한 영문 문구뜨면서",
    repair_content: "시스템 파티션을 완전히 초기화한 후 Google Play 서비스 인스톨을 진행했습니다. 무한 재부팅 현상이 말끔히 해결되었고 한국어 설정 및 구글 서비스 이용까지 확인했습니다. Face ID 및 센서 정상 / 충전 정상. 레노버 태블릿 및 아이폰 14 프로 블랙 시리즈 수리 전문",
    action: "펌웨어 복구·반글화 및 Google Play 설치",
    result: /정상 부팅, 한국어 설정과 Google Play/,
  },
  {
    slug: "lenovo-y700-repair",
    device: "레노버",
    model: "Y700 4세대",
    seo_keyword: "중국에서 직구로 구매한 제품 잘 사용하던중 업데이트를 잘못해서",
    repair_content: "EDL Mode에서 Flashing (플래싱, 펌웨어 및 운영체제 이미지 재설치 작업)을 진행했습니다. 부팅 직후 반글화와 구글 플레이스토어 접속여부도 확인했습니다.",
    action: "펌웨어 복구·반글화 및 Google Play 설치",
    result: /정상 부팅과 반글화 설정, Google Play 접속/,
  },
  {
    slug: "macbook-pro-13-logic-board-water-damage-cleaning",
    device: "맥북",
    model: "프로 13인치",
    seo_keyword: "커피숍에서 커피를 쏟아 맥북침수 키보드 안눌림 수리 의뢰",
    repair_content: "맥북프로13인지 메인보드 화학 세척과 키보드 잔여물 세척을 진행했습니다. 화학 세척 및 건조 작업을 완료하고 화면 정상 출력, 키보드 입력, 트랙패드 반응, 충전 전류 및 데이터 보존 상태를 정밀하게 검수했습니다. Magsafe/Type-C 충전 전압 확인.",
    action: "키보드·메인보드 세척 및 건조",
    result: /키보드·트랙패드 입력, 충전과 기존 데이터/,
  },
  {
    slug: "레노버노트북-액정파손교체수리",
    device: "레노버",
    model: "레노버싱크",
    seo_keyword: "충격 액정파손",
    repair_content: "노트북 사이에 이어폰을 두고 화면을 닫았습니다. 상판 프레임에서 고장 난 레노버 액정 패널을 분리하고 역순으로 정밀하게 조립합니다. 처음 입고되었을 때의 무지개색 세로줄은 찾아볼 수 없을 정도로 깨끗하고 선명한 화질을 자랑합니다.",
    action: "손상된 액정 패널 교체",
    result: /화면 표시와 줄 증상 해소/,
  },
];

function record(index = 0, overrides = {}) {
  const { action, result, ...item } = cases[index];
  return {
    id: "public-case-" + index,
    title: "기존에 검토해 저장한 수동 제목",
    branch: "선릉점",
    symptom: "기존 접수 증상",
    created_at: "2026-06-19T03:00:00Z",
    updated_at: "2026-11-20T07:00:00Z",
    image_url: "https://images.example.com/original.jpg",
    alt_text: "직접 작성한 사진 설명",
    ...item,
    ...publicBodySnapshots[index],
    ...overrides,
  };
}

function deepFreeze(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

for (const [index, fixture] of cases.entries()) {
  test("reviewed public facts follow the body: " + fixture.slug, () => {
    const item = deepFreeze(record(index));
    const before = structuredClone(item);
    const presented = applyRepairCasePublicPresentation(item);
    const facts = getRepairCasePublicFacts(presented);

    assert.equal(facts.reviewed, true);
    assert.equal(facts.source, "reviewed");
    assert.equal(facts.repairAction, fixture.action);
    assert.match(facts.verification, fixture.result);
    assert.equal(presented.seo_keyword, fixture.action);
    assert.equal(presented.symptom, facts.symptom);
    assert.equal(facts.reviewedAt, REPAIR_CASE_EVIDENCE_REVIEWED_AT);
    assert.equal(facts.reviewedAtIso, "2026-12-03T12:58:31Z");
    assert.deepEqual(item, before);
    assert.equal(applyRepairCasePublicPresentation(presented), presented);
    for (const key of ["id", "slug", "title", "device", "model", "branch", "created_at", "updated_at", "image_url", "alt_text"]) {
      assert.equal(presented[key], item[key], key + " must remain unchanged");
    }
  });
}

test("a slug alone, a title or a symptom cannot supply reviewed facts", () => {
  const bodyless = record(0, {
    repair_content: "",
    content_sections: [],
    title: cases[0].repair_content,
    symptom: cases[0].repair_content,
  });
  assert.equal(getRepairCasePublicFacts(bodyless), null);
  assert.equal(applyRepairCasePublicPresentation(bodyless), bodyless);
  assert.equal(getRepairCasePublicFacts(null), null);
  assert.equal(applyRepairCasePublicPresentation(null), null);
});

test("unreviewed slugs retain their existing presentation, including similar text", () => {
  const item = record(5, { slug: "another-tablet-case" });
  assert.equal(getRepairCasePublicFacts(item), null);
  assert.equal(applyRepairCasePublicPresentation(item), item);
});

test("explicit stage facts on a new slug share the public presentation without changing the stored record", () => {
  const item = deepFreeze(record(0, {
    slug: "iphone-17-pro-authored-facts",
    device: "아이폰",
    model: "아이폰17프로",
    symptom: "이전에 저장한 접수 문구",
    seo_keyword: "전면 패널을 열기 위해 기기를 분리 장비에 고정한 모습입니다",
    updated_at: "2026-12-11T03:00:00Z",
    content_sections: [
      {
        title: "접수 증상과 기기 상태",
        fact_summary: "충격을 받은 뒤 화면이 파손되었습니다.",
        content: "상세 사진 설명과 고객 상담 내용",
      },
      {
        title: "점검 결과",
        fact_summary: "액정 패널 손상을 확인했습니다.",
        content: "점검 장면 사진 설명",
      },
      {
        title: "진행한 수리 작업",
        fact_summary: "파손된 액정을 교체했습니다.",
        content: "전면 패널을 열기 위해 기기를 분리 장비에 고정한 모습입니다.",
        image_start: 1,
        image_end: 2,
      },
      {
        title: "수리 후 기능 확인",
        fact_summary: "화면 출력과 터치가 정상 작동했습니다.",
        content: "조립 후 화면을 촬영한 사진 설명",
      },
    ],
  }));
  const before = structuredClone(item);
  const presented = applyRepairCasePublicPresentation(item);
  const facts = getRepairCasePublicFacts(presented);

  assert.equal(facts.source, "authored");
  assert.equal(facts.reviewed, false);
  assert.equal(facts.reviewedAt, undefined);
  assert.equal(facts.model, "아이폰17프로");
  assert.equal(facts.symptom, item.content_sections[0].fact_summary);
  assert.equal(facts.diagnosis, item.content_sections[1].fact_summary);
  assert.equal(facts.repairAction, item.content_sections[2].fact_summary);
  assert.equal(facts.verification, item.content_sections[3].fact_summary);
  assert.equal(buildRepairCaseActionLabel(facts), "액정 교체");
  assert.match(facts.description, /액정 교체 작업/u);
  assert.doesNotMatch(facts.description, /분리 장비|장면|사진 설명|고객 상담/u);
  assert.equal(presented.seo_keyword, facts.repairAction);
  assert.equal(presented.symptom, facts.symptom);
  assert.equal(presented.content_sections, item.content_sections);
  assert.deepEqual(item, before);
  assert.equal(applyRepairCasePublicPresentation(presented), presented);
  for (const key of ["id", "slug", "title", "device", "model", "branch", "created_at", "updated_at", "image_url", "alt_text", "repair_content"]) {
    assert.equal(presented[key], item[key], key + " must remain unchanged");
  }
});

test("a new slug preserves explicit deletion and never borrows old body or label facts", () => {
  const item = record(1, {
    slug: "authored-recheck-with-cleared-facts",
    seo_keyword: "충전 단자 교체",
    content_sections: JSON.stringify(JSON.stringify([
      { title: "접수 증상과 기기 상태", content: "충전 불량입니다." },
      { title: "점검 결과", content: "충전단자 부식입니다." },
      {
        title: "진행한 수리 작업",
        content: "충전 단자를 교체했습니다.",
        fact_summary: "",
      },
      {
        title: "수리 후 기능 확인",
        content: "정상 충전을 확인했습니다.",
        fact_summary: "",
      },
    ])),
  });
  const facts = getRepairCasePublicFacts(item);
  const presented = applyRepairCasePublicPresentation(item);

  assert.equal(facts.source, "authored");
  assert.equal(facts.diagnosis, "");
  assert.equal(facts.repairAction, "");
  assert.equal(facts.verification, "");
  assert.equal(presented.seo_keyword, "");
  assert.equal(item.seo_keyword, "충전 단자 교체");
  assert.doesNotMatch(facts.description, /단자 교체|정상 충전|충전 정상|부식/u);
});

test("a new structured case keeps scene text as source evidence without deriving work from its result", () => {
  const scene = "전면 패널을 열기 위해 기기를 분리 장비에 고정한 모습입니다.";
  const item = record(0, {
    slug: "iphone-17-pro-scene-in-work-field",
    device: "아이폰",
    model: "아이폰17프로",
    content_sections: [
      { title: "접수 증상과 기기 상태", content: "충격 후 화면 파손입니다." },
      { title: "점검 결과", content: "화면 파손 상태를 확인했습니다." },
      { title: "진행한 수리 작업", content: scene },
      { title: "수리 후 기능 확인", content: "액정 교체와 조립 후 화면 출력이 정상입니다." },
    ],
  });
  const facts = getRepairCasePublicFacts(item);

  assert.equal(facts.source, "authored");
  assert.equal(facts.repairAction, scene);
  assert.equal(buildRepairCaseActionLabel(facts), "");
  assert.match(facts.verification, /액정 교체/u);
  assert.doesNotMatch(facts.description, /액정 교체 작업|분리 장비|모습/u);
});

test("missing outcome evidence prevents an old successful result from appearing", () => {
  const item = record(1, {
    repair_content: "충전단자 부식. 새 충전단자를 기기에 연결한 뒤 충전 테스트를 진행 중입니다.",
  });
  assert.equal(getRepairCasePublicFacts(item), null);
  assert.equal(applyRepairCasePublicPresentation(item), item);
});

test("newer or invalid editorial timestamps invalidate legacy review fallbacks", () => {
  for (const updated_at of ["2026-12-03T12:58:32Z", "2026-12-04T00:00:00Z", "invalid"]) {
    const item = record(3, { updated_at });
    assert.equal(getRepairCasePublicFacts(item), null);
    assert.equal(applyRepairCasePublicPresentation(item), item);
  }
});

test("a corrected outcome invalidates the snapshot even when all anchors remain and updated_at is absent", () => {
  const original = record(1);
  const item = {
    ...original,
    updated_at: undefined,
    repair_content: original.repair_content +
      "\n추가 확인: 앞선 충전 정상 판정은 철회했으며 현재 충전 불량이 재발하여 추가 점검 중입니다.",
  };
  assert.equal(getRepairCasePublicFacts(item), null);
  assert.equal(applyRepairCasePublicPresentation(item), item);
});

test("edited identity and symptom fields invalidate a review without relying on timestamps", () => {
  for (const changed of [
    { device: "아이패드 프로 12.9인치 6세대" },
    { model: "다른 모델" },
    { branch: "선릉점" },
    { symptom: "충전 불량 재발로 추가 점검 중" },
  ]) {
    const item = record(1, { updated_at: undefined, ...changed });
    assert.equal(getRepairCasePublicFacts(item), null);
    assert.equal(applyRepairCasePublicPresentation(item), item);
  }
});

test("a fact_summary under an unrecognized legacy heading blocks the reviewed fallback", () => {
  const original = record(1);
  const item = {
    ...original,
    updated_at: undefined,
    content_sections: [
      ...original.content_sections,
      {
        title: "수리 과정",
        content: "기존 본문 정정",
        fact_summary: "충전 불량이 재발하여 추가 점검 중입니다.",
      },
    ],
  };
  assert.equal(getRepairCasePublicFacts(item), null);
  assert.equal(applyRepairCasePublicPresentation(item), item);
});

test("a changed manual service label is preserved without an old successful outcome", () => {
  const item = record(1, { seo_keyword: "충전 회로 추가 점검" });
  const facts = getRepairCasePublicFacts(item);
  assert.equal(facts.source, "authored");
  assert.equal(facts.reviewed, false);
  assert.equal(facts.repairAction, "충전 회로 추가 점검");
  assert.equal(facts.verification, "");
  assert.doesNotMatch(facts.description, /정상 충전|교체 후/);
  assert.equal(applyRepairCasePublicPresentation(item).seo_keyword, "충전 회로 추가 점검");
});

test("partial explicit facts take priority and never borrow old review outcomes", () => {
  const item = record(1, {
    updated_at: "2026-12-03T14:00:00Z",
    content_sections: [{
      title: "3. 진행한 수리 작업",
      content: "기존에 저장된 긴 작업 설명",
      fact_summary: "충전단자 상태 점검과 커넥터 세척",
      image_start: 1,
      image_end: 2,
    }],
  });
  const presented = applyRepairCasePublicPresentation(item);
  const facts = getRepairCasePublicFacts(presented);
  assert.equal(facts.source, "authored");
  assert.equal(facts.repairAction, "충전단자 상태 점검과 커넥터 세척");
  assert.equal(facts.verification, "");
  assert.equal(facts.reviewedAt, undefined);
  assert.equal(presented.seo_keyword, facts.repairAction);
  assert.doesNotMatch(facts.description, /정상 충전|단자 교체/);
});

test("a single explicit correction does not combine with old long-form success text in other stages", () => {
  const item = record(1, {
    content_sections: [
      { title: "접수 증상과 기기 상태", content: "간헐적 충전 불량입니다." },
      { title: "점검 결과", content: "충전단자 부식을 확인했습니다." },
      {
        title: "진행한 수리 작업",
        content: "충전단자를 교체했습니다.",
        fact_summary: "재발한 충전 불량에 대해 커넥터를 추가 점검했습니다.",
      },
      { title: "수리 후 기능 확인", content: "충전단자 교체 후 정상 충전을 확인했습니다." },
    ],
  });
  const facts = getRepairCasePublicFacts(item);
  assert.equal(facts.source, "authored");
  assert.equal(facts.repairAction, "재발한 충전 불량에 대해 커넥터를 추가 점검했습니다.");
  assert.equal(facts.verification, "");
  assert.equal(facts.diagnosis, "");
  assert.doesNotMatch(facts.description, /정상 충전|충전 정상|단자 교체/);
});

test("an explicit inconclusive result is retained without positive completion claims", () => {
  const item = record(1, {
    content_sections: [{
      title: "4. 수리 후 기능 확인",
      content: "정상 충전을 확인했습니다.",
      fact_summary: "충전 작동 여부는 추가 확인이 필요합니다.",
    }],
  });
  const presented = applyRepairCasePublicPresentation(item);
  const facts = getRepairCasePublicFacts(presented);
  assert.equal(facts.repairAction, "");
  assert.equal(facts.verification, "충전 작동 여부는 추가 확인이 필요합니다.");
  assert.equal(presented.seo_keyword, "");
  assert.doesNotMatch(facts.description, /정상 충전|충전 정상|교체 후/);
});

test("an explicitly cleared result does not restore the prior content or fallback", () => {
  const item = record(1, {
    content_sections: JSON.stringify([{
      title: "수리 후 기능 확인",
      content: "충전단자 교체 후 정상 충전을 확인했습니다.",
      fact_summary: "",
    }]),
  });
  const facts = getRepairCasePublicFacts(item);
  assert.equal(facts.source, "authored");
  assert.equal(facts.verification, "");
  assert.equal(facts.repairAction, "");
  assert.doesNotMatch(facts.description, /정상 충전|충전 정상/);
});

test("all four authored stages work without explicit fact_summary fields", () => {
  const item = record(1, {
    content_sections: [
      { title: "접수 증상과 기기 상태", content: "충전 접촉이 일정하지 않았습니다." },
      { title: "점검 결과", content: "연결 부위 이물질을 확인했습니다." },
      { title: "진행한 수리 작업", content: "이물질 제거와 커넥터 세척을 진행했습니다." },
      { title: "수리 후 기능 확인", content: "충전 작동을 확인했습니다.\n\n현장 특이사항: 고객 상담 메모" },
    ],
  });
  const facts = getRepairCasePublicFacts(item);
  assert.equal(facts.source, "authored");
  assert.equal(facts.symptom, "충전 접촉이 일정하지 않았습니다.");
  assert.equal(facts.diagnosis, "연결 부위 이물질을 확인했습니다.");
  assert.equal(facts.repairAction, "이물질 제거와 커넥터 세척을 진행했습니다.");
  assert.equal(facts.verification, "충전 작동을 확인했습니다.");
  assert.doesNotMatch(facts.description, /고객 상담 메모|충전단자 교체/);
  assert.deepEqual(
    getRepairCasePublicFacts({ ...item, slug: "new-four-stage-case" }),
    facts,
  );
  assert.equal(
    getRepairCasePublicFacts({
      ...item,
      slug: "incomplete-unreviewed-stages",
      content_sections: item.content_sections.slice(0, 3),
    }),
    null,
  );
});

test("reviewed body corrections remove only the identified device mismatches", () => {
  const bodyText = (item) => item.repair_content + " " + JSON.stringify(item.content_sections);
  const tablet = applyRepairCasePublicPresentation(record(5));
  assert.match(bodyText(record(5)), /아이폰 14|Face ID/);
  assert.doesNotMatch(bodyText(tablet), /아이폰 14|Face ID/);
  assert.match(bodyText(tablet), /Google Play 서비스 인스톨/);

  const surfacePro = applyRepairCasePublicPresentation(record(3));
  assert.match(bodyText(record(3)), /Face ID|8가지/);
  assert.doesNotMatch(bodyText(surfacePro), /Face ID|8가지/);
  assert.match(bodyText(surfacePro), /등 주요 항목/);
  assert.doesNotMatch(bodyText(surfacePro), /Windows Hello/);

  const surfaceLaptop = applyRepairCasePublicPresentation(record(4));
  assert.match(bodyText(record(4)), /EDL Mode/);
  assert.doesNotMatch(bodyText(surfaceLaptop), /EDL Mode|펌웨어 안정성 점검/);
  assert.match(bodyText(surfaceLaptop), /충전 전류 산출 및 배터리 완충 테스트/);
  assert.doesNotMatch(bodyText(surfaceLaptop), /BIOS|UEFI/);

  const y700 = applyRepairCasePublicPresentation(record(6));
  assert.match(bodyText(y700), /EDL Mode/);

  const macbook = applyRepairCasePublicPresentation(record(7));
  assert.match(bodyText(record(7)), /맥북프로13인지|Magsafe\/Type-C/);
  assert.match(bodyText(macbook), /맥북프로 13인치/);
  assert.doesNotMatch(bodyText(macbook), /13인지|Magsafe|Type-C/);
  assert.match(bodyText(macbook), /충전 상태/);
});

test("structured and double-encoded bodies are corrected immutably without changing image ranges or extra metadata", () => {
  const sections = record(3).content_sections.map((section) => ({
    ...section,
    image_start: 1,
    image_end: 3,
    caption: "기존 사진 설명",
    custom_flag: true,
  }));
  for (const value of [sections, { sections }, JSON.stringify(sections), JSON.stringify(JSON.stringify(sections))]) {
    const item = deepFreeze(record(3, { content_sections: value }));
    const before = structuredClone(item);
    const presented = applyRepairCasePublicPresentation(item);
    const facts = getRepairCasePublicFacts(presented);
    assert.equal(facts.reviewed, true);
    assert.notEqual(presented, item);
    assert.doesNotMatch(JSON.stringify(presented.content_sections), /Face ID|8가지/);
    assert.match(JSON.stringify(presented.content_sections), /기존 사진 설명/);
    assert.match(JSON.stringify(presented.content_sections), /custom_flag/);
    assert.deepEqual(item, before);
    assert.equal(applyRepairCasePublicPresentation(presented), presented);
  }
});

test("public model summaries do not infer a Lenovo generation or a MacBook year", () => {
  const tablet = getRepairCasePublicFacts(record(5));
  assert.equal(tablet.model, "레노버 태블릿 TB373");
  assert.doesNotMatch(tablet.model, /2세대/);
  const notebook = getRepairCasePublicFacts(record(8));
  assert.equal(notebook.model, "레노버 노트북");
  assert.doesNotMatch(notebook.model, /ThinkPad|T14|X1/);
  const macbook = getRepairCasePublicFacts(record(7));
  assert.equal(macbook.model, "맥북 프로 13인치");
  assert.doesNotMatch(macbook.model, /20\d\d|A\d{4}|M[1234]/);
});

const photoObservations = JSON.parse(readFileSync(
  new URL("./fixtures/macbook13PhotoObservations.json", import.meta.url), "utf8",
));
const photoRecord = (overrides = {}) => record(7, {
  ...photoObservations.hero,
  ...overrides,
});
const typoOnlyPhoto = (image) => ({
  ...image,
  alt_text: image.alt_text.replaceAll("맥북프로13인지", "맥북프로13인치"),
  description: image.description.replaceAll("맥북프로13인지", "맥북프로13인치"),
});

test("reviewed photo descriptions follow each observed URL and preserve image identity and order", () => {
  const item = deepFreeze(photoRecord());
  const images = deepFreeze(structuredClone(photoObservations.details));
  const original = JSON.stringify({ item, images });
  const presented = applyRepairCasePublicPresentation(item);
  const corrected = applyRepairCasePublicImagePresentation(presented, images);

  assert.equal(presented.alt_text, photoObservations.expectedHeroAlt);
  assert.equal(corrected.length, 12);
  for (const [index, image] of corrected.entries()) {
    assert.deepEqual(image, {
      ...images[index],
      ...photoObservations.expectedDetails[index],
    });
  }
  assert.equal(corrected[5].alt_text, presented.alt_text,
    "the byte-identical hero and detail photo describe the same visible scene");
  assert.deepEqual(getRepairCasePublicFacts(presented), getRepairCasePublicFacts(item));
  assert.equal(JSON.stringify({ item, images }), original);
});

test("replaced or reordered images do not inherit a different photo's visual description", () => {
  const item = applyRepairCasePublicPresentation(photoRecord());
  const replaced = structuredClone(photoObservations.details);
  replaced[1].image_url = "https://images.example.com/new-repair-photo.jpg";
  assert.deepEqual(applyRepairCasePublicImagePresentation(item, replaced)[1], typoOnlyPhoto(replaced[1]));

  const reordered = structuredClone(photoObservations.details);
  [reordered[0], reordered[1]] = [reordered[1], reordered[0]];
  const corrected = applyRepairCasePublicImagePresentation(item, reordered);
  assert.deepEqual(corrected[0], typoOnlyPhoto(reordered[0]));
  assert.deepEqual(corrected[1], typoOnlyPhoto(reordered[1]));
  assert.equal(corrected[2].alt_text, photoObservations.expectedDetails[2].alt_text);
});

test("an edited ALT or caption is authoritative over the old visual review", () => {
  const item = applyRepairCasePublicPresentation(photoRecord());
  for (const field of ["alt_text", "description"]) {
    const images = structuredClone(photoObservations.details);
    images[7][field] = "관리자가 확인하고 새로 작성한 사진 설명";
    const corrected = applyRepairCasePublicImagePresentation(item, images);
    assert.deepEqual(corrected[7], images[7]);
  }

  const changedHero = photoRecord({ alt_text: "직접 확인한 새 대표사진 설명" });
  assert.equal(applyRepairCasePublicPresentation(changedHero).alt_text, changedHero.alt_text);
  const replacedHero = photoRecord({ image_url: "https://images.example.com/new-hero.jpg" });
  assert.equal(applyRepairCasePublicPresentation(replacedHero).alt_text,
    replacedHero.alt_text.replaceAll("맥북프로13인지", "맥북프로13인치"));
});

test("photo corrections fail closed when the reviewed source or identity becomes stale", () => {
  const source = photoRecord();
  const variants = [
    { ...source, repair_content: `${source.repair_content}\n새로운 본문 수정` },
    { ...source, branch: "선릉점" },
    { ...source, device: "다른 맥북 모델" },
    { ...source, updated_at: "2026-12-04T01:00:00Z" },
    { ...source, slug: "unreviewed-repair-case" },
    { ...source, content_sections: [...source.content_sections, { title: "새 편집", fact_summary: "직접 입력한 사실" }] },
  ];
  const images = deepFreeze(structuredClone(photoObservations.details));
  for (const item of variants) {
    assert.equal(applyRepairCasePublicImagePresentation(item, images), images);
    assert.equal(applyRepairCasePublicPresentation(item).alt_text, item.alt_text);
  }
});

test("photo review leaves other cases unchanged and remains idempotent", () => {
  const images = deepFreeze(structuredClone(photoObservations.details));
  for (const index of cases.keys()) {
    if (index === 7) continue;
    assert.equal(applyRepairCasePublicImagePresentation(record(index), images), images);
  }
  const item = applyRepairCasePublicPresentation(photoRecord());
  const corrected = applyRepairCasePublicImagePresentation(item, images);
  assert.equal(applyRepairCasePublicPresentation(item), item);
  assert.equal(applyRepairCasePublicImagePresentation(item, corrected), corrected);
  assert.equal(applyRepairCasePublicImagePresentation(item, undefined), undefined);
  assert.equal(applyRepairCasePublicImagePresentation(item, null), null);
  const emptyRows = deepFreeze([null, {}, { alt_text: null, description: 7 }]);
  assert.equal(applyRepairCasePublicImagePresentation(item, emptyRows), emptyRows);
});

// Execute the page's own pure formatting functions, rather than duplicating
// their implementation. This catches words lost after the data correction.
const detailPageSource = readFileSync(
  new URL("../src/app/repair-cases/[slug]/page.js", import.meta.url), "utf8",
);
const pageTextFunctionNames = [
  "cleanText", "cleanRepairCaseText", "normalizeComparable",
  "dedupeAdjacentTerms", "makeSafeAltText",
];
const pageTextFunctions = pageTextFunctionNames.map((name) => {
  const declaration = detailPageSource.match(
    new RegExp(`^function ${name}\\([\\s\\S]*?^\\}`, "m"),
  );
  assert.ok(declaration, `the page still defines ${name}`);
  return declaration[0];
}).join("\n");
const pageText = runInNewContext(
  `${pageTextFunctions}\n({ makeSafeAltText, cleanRepairCaseText })`,
  { sanitizeRepairCaseSearchText },
);

test("reviewed photo wording survives the actual page ALT and caption formatting", () => {
  const item = applyRepairCasePublicPresentation(photoRecord());
  const images = applyRepairCasePublicImagePresentation(item, photoObservations.details);
  assert.equal(pageText.makeSafeAltText(item.alt_text), photoObservations.expectedHeroAlt);
  for (const [index, image] of images.entries()) {
    assert.equal(pageText.makeSafeAltText(image.alt_text),
      photoObservations.expectedDetails[index].alt_text, `detail ${index + 1} ALT`);
    assert.equal(pageText.cleanRepairCaseText(image.description),
      photoObservations.expectedDetails[index].description, `detail ${index + 1} caption`);
  }
  assert.equal(pageText.makeSafeAltText("분리한 Command 키캡과 키 아래 지지 구조"),
    "분리한 Command 키캡과 아래 지지 구조", "the pre-existing formatter drops the adjacent shorter word");
  assert.equal(pageText.makeSafeAltText(images[10].alt_text),
    "분리한 Command 키캡과 드러난 지지 구조");
});

const pagePhotoFormatters = {
  formatAlt: pageText.makeSafeAltText,
  formatCaption: pageText.cleanRepairCaseText,
};

// These are deliberately synthetic raw variations of public SSR observations.
// They reproduce the known formatter behavior; they are not database exports.
function syntheticDisplayEquivalentPhotos() {
  const images = structuredClone(photoObservations.details);
  images[1].alt_text = images[1].alt_text.replace("의뢰 전면", "의뢰 전 전면");
  images[3].alt_text = images[3].alt_text.replace("의뢰 전체", "의뢰 전 전체");
  for (const index of [1, 3]) {
    images[index].description = images[index].description.replace("사진에는 ", "사진에는  ");
  }
  return images;
}

test("only the two flagged photo rows may match both exact observed display values", () => {
  const item = applyRepairCasePublicPresentation(photoRecord());
  const images = deepFreeze(syntheticDisplayEquivalentPhotos());
  const withoutFormatters = applyRepairCasePublicImagePresentation(item, images);
  for (const index of [1, 3]) {
    assert.deepEqual(withoutFormatters[index], typoOnlyPhoto(images[index]));
  }
  const corrected = applyRepairCasePublicImagePresentation(item, images, pagePhotoFormatters);
  for (const [index, image] of corrected.entries()) {
    assert.equal(pageText.makeSafeAltText(image.alt_text),
      photoObservations.expectedDetails[index].alt_text, `detail ${index + 1} rendered ALT`);
    assert.equal(pageText.cleanRepairCaseText(image.description),
      photoObservations.expectedDetails[index].description, `detail ${index + 1} rendered caption`);
  }
  const unflagged = structuredClone(images);
  unflagged[0].description += " ";
  assert.deepEqual(applyRepairCasePublicImagePresentation(item, unflagged, pagePhotoFormatters)[0],
    typoOnlyPhoto(unflagged[0]), "display equivalence is not enabled on other rows");
  assert.equal(applyRepairCasePublicImagePresentation(item, corrected, pagePhotoFormatters), corrected);
});

test("display matching retains URL, position, both-text and case-source guards", () => {
  const item = applyRepairCasePublicPresentation(photoRecord());
  for (const field of ["alt_text", "description"]) {
    const images = syntheticDisplayEquivalentPhotos();
    images[1][field] = "관리자가 새로 확인한 사진 내용";
    assert.deepEqual(applyRepairCasePublicImagePresentation(item, images, pagePhotoFormatters)[1],
      typoOnlyPhoto(images[1]));
  }
  const replaced = syntheticDisplayEquivalentPhotos();
  replaced[1].image_url = "https://images.example.com/replacement.jpg";
  assert.deepEqual(applyRepairCasePublicImagePresentation(item, replaced, pagePhotoFormatters)[1],
    typoOnlyPhoto(replaced[1]));
  const reordered = syntheticDisplayEquivalentPhotos();
  [reordered[1], reordered[3]] = [reordered[3], reordered[1]];
  const result = applyRepairCasePublicImagePresentation(item, reordered, pagePhotoFormatters);
  for (const index of [1, 3]) assert.deepEqual(result[index], typoOnlyPhoto(reordered[index]));
  const images = deepFreeze(syntheticDisplayEquivalentPhotos());
  for (const stale of [
    { ...item, updated_at: "2026-12-04T00:00:00Z" },
    { ...item, repair_content: item.repair_content + " 새로운 수리 기록" },
  ]) assert.equal(applyRepairCasePublicImagePresentation(stale, images, pagePhotoFormatters), images);
});

test("hero matching uses the verbatim public archive ALT, including its removed word", () => {
  const item = photoRecord();
  assert.match(item.alt_text, /집중하던 중,/);
  const presented = applyRepairCasePublicPresentation(item);
  assert.equal(pageText.makeSafeAltText(presented.alt_text), photoObservations.expectedHeroAlt);
  const displayOnlyHero = { ...item, alt_text: item.alt_text.replace("집중하던 중,", "집중하던") };
  assert.equal(applyRepairCasePublicPresentation(displayOnlyHero).alt_text,
    displayOnlyHero.alt_text.replaceAll("맥북프로13인지", "맥북프로13인치"),
    "a different raw hero ALT does not match the verbatim source guard");
});
