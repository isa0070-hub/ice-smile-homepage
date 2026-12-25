import { createHash } from "node:crypto";
import { parseRepairCaseContentSections } from "./repairCaseAuthoring.js";

// Reviewed against each published article and its public source fields. A
// change to any editorial field (including a cleared fact) retires the copy.
// No customer or database row identifiers are included in these snapshots.
const REVIEWED_AT = "2026-12-25T05:05:00Z";
const SEOLLEUNG_REVIEWED_AT = "2026-12-25T13:47:00Z";

function fingerprint(item) {
  const fields = [
    item.branch, item.device, item.model, item.title,
    item.symptom, item.seo_keyword, item.repair_content,
    parseRepairCaseContentSections(item.content_sections).map(
      ({ title, content, fact_summary }) => [title, content, fact_summary],
    ),
  ];
  return createHash("sha256").update(JSON.stringify(fields)).digest("hex");
}

const cases = Object.freeze({
  "iphone-11-pro-battery": {
    digest: "553288f5bd2be62b3d99a9e7f5ad0e3c71027e91e993c24056040c13cd259886",
    model: "아이폰 11 프로",
    symptom: "유리 파손과 터치 불량, 배터리 성능 저하",
    repairAction: "액정과 배터리 교체",
    verification: "터치 반응과 배터리 인식 상태를 확인했습니다.",
    description: "자양동에서 맡겨 주신 아이폰 11 프로는 화면 오른쪽 아래가 깨지고 터치가 되지 않았습니다. 강변점에서 액정과 성능 최대치가 68%였던 배터리를 함께 교체했습니다.",
  },
  "iphone-12-mini-battery-replacement": {
    digest: "eeaf5c800a9aecc1d10d0bf42ffcb1a1f107d2b67e0d94a142f27378d6e4a532",
    reviewedAtIso: SEOLLEUNG_REVIEWED_AT,
    model: "아이폰 12 미니",
    symptom: "배터리 잔량이 남아 있는데도 전원이 꺼지고 작동이 느려짐",
    repairAction: "배터리 교체와 내부 세척",
    verification: "충전 상태와 화면 터치, 카메라, Face ID 작동을 점검했습니다.",
    description: "배터리 잔량이 40%일 때 전원이 꺼진 아이폰 12 미니를 선릉점에서 점검했습니다. 배터리를 교체하고 내부를 세척한 뒤 충전과 터치 반응을 확인했습니다.",
  },
  "iphone-12-pro-max-battery": {
    digest: "cb3e8a50c1572ddffcaec6f304733bac4d24c4ea1c042f4186931a23506b7004",
    model: "아이폰 12 프로 맥스",
    symptom: "사용 시간 감소와 배터리 서비스 표시",
    repairAction: "배터리 교체",
    verification: "교체 후 충전과 터치, 카메라 작동을 확인했습니다.",
    description: "충전 후에도 사용 시간이 짧았던 아이폰 12 프로 맥스를 강변점에서 점검했습니다. 성능 최대치가 64%로 표시된 배터리를 교체한 뒤 충전 상태를 확인했습니다.",
  },
  "iphone-13-battery-damage-touch-issue-replacement": {
    digest: "38c13842645175beff2cb34d643af2e5db3cc36483ab6c6a97238faddae9ef76",
    model: "아이폰 13",
    symptom: "화면과 후면 파손, 터치와 무음 스위치 불량",
    repairAction: "하우징·액정·배터리 교체",
    verification: "하우징 교체 후 벨소리·무음 스위치가 정상적으로 반응했습니다.",
    description: "강변점에 접수된 아이폰 13은 화면이 깨지고 무음 스위치가 작동하지 않았습니다. 하우징을 교체한 뒤 스위치 반응을 확인하고 액정과 배터리도 교체했습니다.",
  },
  "iphone-13-battery-replacement-2": {
    digest: "f7035d9b54f875565373cd7d708f9ffaa2b1537b661227ee12b94a82bdb1cfc2",
    model: "아이폰 13",
    symptom: "산행 중 배터리 사용 시간 감소",
    repairAction: "배터리 교체와 내부 청소",
    verification: "새 배터리를 장착하고 내부 이물질을 정리했습니다.",
    description: "산행 중 사용 시간이 짧아진 아이폰 13의 배터리 성능 최대치는 67%였습니다. 강변점에서 기존 배터리를 분리하고 부착면을 청소한 뒤 새 배터리를 장착했습니다.",
    completionOnly: true,
  },
  "iphone-13-battery-swelling-boot-issue-repair": {
    digest: "1e8642564abb2256be28d9f36fbe360e809940a137e13e01d356e29d163b4ae5",
    model: "아이폰 13",
    symptom: "배터리 팽창과 부팅 중 전원 꺼짐",
    repairAction: "팽창한 배터리 교체",
    verification: "가조립 상태에서 정상 부팅을 확인하고 기능을 점검했습니다.",
    description: "강변점에 맡겨 주신 아이폰 13은 애플 로고가 나타난 뒤 전원이 꺼졌습니다. 내부에서 팽창한 배터리를 발견해 교체하고 조립 전 정상 부팅을 확인했습니다.",
  },
  "iphone-13-mini-battery-replacement": {
    digest: "9cce7fbf9e4d19bc34134baa94bbfc88c4023e99e28375fb6b1f2fb5e1c8814d",
    model: "아이폰 13 미니",
    symptom: "전원 꺼짐과 충전 불편",
    repairAction: "배터리 교체",
    verification: "교체 후 충전 전류와 기본 기능을 점검했습니다.",
    description: "아이폰 13 미니가 갑자기 꺼지고 한참 충전해야 켜지는 증상으로 강변점을 방문하셨습니다. 성능 최대치가 63%인 배터리를 교체하고 충전 상태를 확인했습니다.",
  },
  "iphone-13-mini-battery-replacement-3": {
    digest: "cc6cfe1f130fb414efe9901e8f51d69e9f2d12cf6a68a6f2194331495dce6344",
    model: "아이폰 13 미니",
    symptom: "배터리 성능 최대치 73%",
    repairAction: "배터리 교체",
    verification: "전원이 켜지고 충전 표시가 나타나는 것을 확인했습니다.",
    description: "잠실에서 강변점으로 맡겨 주신 아이폰 13 미니의 배터리를 교체했습니다. 가조립 상태에서 작동을 점검한 후 조립을 마치고 전원과 충전 표시를 확인했습니다.",
  },
  "iphone-13-pro-battery": {
    digest: "f39d5cdcb128ab01c9f771e750f45b775c471d47a3bfd26c6bf7d7d1437cc2e2",
    model: "아이폰 13 프로",
    symptom: "배터리 소모가 빠르고 충전에 오래 걸림",
    repairAction: "배터리 교체",
    verification: "전원과 충전, 터치 반응 및 배터리 인식 상태를 확인했습니다.",
    description: "광진구 강변점에서 배터리 성능이 69%로 떨어진 아이폰 13 프로를 점검했습니다. 배터리를 교체하고 조립을 마친 뒤 전원과 충전, 터치 반응을 확인했습니다.",
  },
  "iphone-13-pro-battery-damage-replacement": {
    digest: "d07f1e39a61438a0804f67f3690f741e5b94503d9f4935cac411f9b33d065186",
    model: "아이폰 13 프로",
    symptom: "전면 유리 균열과 배터리 성능 저하",
    repairAction: "액정과 배터리 교체",
    verification: "상단 센서 부품을 새 패널에 옮기고 조립을 마쳤습니다.",
    description: "포천에서 강변점까지 방문하신 고객님의 아이폰 13 프로는 전면 유리에 여러 갈래의 금이 가 있었습니다. 액정과 성능 최대치가 73%로 떨어진 배터리를 함께 교체했습니다.",
    completionOnly: true,
  },
  "iphone-13-pro-camera-lens": {
    digest: "84cbf805820e26d16d0a5738cbd6244f49a4adbf49f50c7da6cc65eb97e457cc",
    reviewedAtIso: SEOLLEUNG_REVIEWED_AT,
    model: "아이폰 13 프로",
    symptom: "낙하 충격으로 후면 카메라의 위쪽 렌즈 유리 파손",
    repairAction: "유리 파편 제거와 카메라 렌즈 유리 교체",
    verification: "초점과 광학 줌, 인물 사진 모드, 접사 모드, 플래시 작동을 확인했습니다.",
    description: "아이폰 13 프로의 후면 카메라 유리가 깨져 선릉점에서 센서 상태를 점검했습니다. 유리 파편을 제거하고 위쪽 렌즈 유리를 교체한 뒤 초점과 광학 줌을 확인했습니다.",
  },
  "iphone-13-pro-camera-lens-damage-replacement": {
    digest: "3b667bd2c7811de9e4c7bb4a305748616a6736d7e1c7193fcf04438edda23242",
    model: "아이폰 13 프로",
    symptom: "렌즈 보호유리 파손, 촬영 화면의 흑점과 배터리 변형",
    repairAction: "렌즈 보호유리·후면 카메라·배터리 교체",
    verification: "촬영 화면의 흑점과 카메라 작동 상태를 다시 점검했습니다.",
    description: "강변점에서 아이폰 13 프로의 렌즈 보호유리 파손과 촬영 화면의 흑점을 점검하다 배터리 변형도 발견했습니다. 보호유리와 후면 카메라, 배터리를 교체한 뒤 촬영 상태를 확인했습니다.",
  },
  "iphone-13-pro-max-battery-damage-replacement": {
    digest: "615080cd83e67e7df9737c20bcb0b6b52cf96ff745b9c1a9f394bf260eebf1af",
    model: "아이폰 13 프로 맥스",
    symptom: "배터리 성능 저하와 액정 가장자리의 미세한 파손",
    repairAction: "배터리 교체",
    verification: "가조립 상태에서 기기 기능과 교체한 배터리 상태를 점검했습니다.",
    description: "구의동에서 맡겨 주신 아이폰 13 프로 맥스는 액정 가장자리 여러 곳에 작은 균열이 있었습니다. 강변점에서 기존 액정을 유지하며 성능 최대치가 78%였던 배터리를 교체했습니다.",
  },
  "iphone-13-pro-screen-repair": {
    digest: "fbcdfbc122ddc967df3585b7018eb9572d86a59f56cd93e9e73f7f6b2e242fcd",
    model: "아이폰 13 프로",
    symptom: "아침에 화면 전체가 하얗게 변함",
    repairAction: "디스플레이 패널 교체",
    verification: "화면 출력과 터치 반응, 카메라 및 충전 기능을 확인했습니다.",
    description: "아침에 화면이 하얗게 변한 아이폰 13 프로를 선릉점에서 점검했습니다. 액정 연결 케이블과 커넥터를 확인하고 불량 패널을 교체한 뒤 화면과 터치 상태를 점검했습니다.",
  },
  "iphone-14-battery-replacement": {
    digest: "f0cf5a39e3fd4e70170bb833641837e4aa5e31988e304fbb03a552c51d9c4df1",
    model: "아이폰 14",
    symptom: "배터리 성능 최대치 67%",
    repairAction: "배터리 교체",
    verification: "부팅과 충전 상태를 점검하고 성능 최대치가 100%로 표시된 것을 확인했습니다.",
    description: "강변점에서 아이폰 14의 후면 유리를 분리해 배터리를 교체했습니다. 최종 조립 전에 부팅과 충전 상태를 점검하고 배터리 성능 최대치 표시를 확인했습니다.",
  },
  "iphone-14-battery-replacement-2": {
    digest: "5686981870aecd30427ef1fc4ebb137a424909399dbc67881f438bbc9cae7291",
    model: "아이폰 14",
    symptom: "기온이 떨어질 때 배터리 잔량이 빠르게 줄어듦",
    repairAction: "배터리 교체와 내부 접착면 정리",
    verification: "충전·방전과 화면, 터치, 카메라, 스피커 작동을 확인했습니다.",
    description: "추운 날 배터리 잔량이 빠르게 줄어드는 아이폰 14를 선릉점에서 점검했습니다. 배터리를 교체한 뒤 충전과 방전, 화면 및 카메라 작동을 확인했습니다.",
    replaceIntro: true,
  },
  "iphone-14-pro-battery-replacement": {
    digest: "cccaf97e001423a449b5ed35c744f238e25035c4b5533de741d67442e8e2cb28",
    model: "아이폰 14 프로",
    symptom: "배터리 성능 최대치 73%",
    repairAction: "배터리 교체",
    verification: "기존 접착 테이프를 정리하고 새 배터리를 장착해 전면 패널을 다시 조립했습니다.",
    description: "건대에서 강변점을 찾아주신 고객님의 아이폰 14 프로 배터리 교체 과정입니다. 전면 패널을 분리하고 기존 접착 테이프를 정리한 뒤 새 배터리를 장착했습니다.",
    completionOnly: true,
  },
  "iphone-14-pro-max-back-glass-damage-replacement": {
    digest: "2f79980f6dc1b2ae7e15de1a4fcfe84e77a7cb41fcee5e51fee4f67bdab5351c",
    model: "아이폰 14 프로 맥스",
    symptom: "후면 유리 파손과 배터리 성능 저하",
    repairAction: "후면 유리와 배터리 교체",
    verification: "후면 유리와 손상된 배터리를 함께 교체해 작업을 마쳤습니다.",
    description: "강변점에 맡겨 주신 아이폰 14 프로 맥스는 후면 유리가 깨지고 배터리 성능 최대치가 68%로 낮아져 있었습니다. 두 부품을 한 번에 교체했습니다.",
    completionOnly: true,
  },
  "iphone-15-pro-back-glass-damage-replacement": {
    digest: "f8c6b2814e70df6d69dc3cb552b5b5782d89c0c1a4844a4a3dd480aa49257373",
    model: "아이폰 15 프로",
    symptom: "모서리 충격으로 후면 유리에 균열이 생김",
    repairAction: "후면 유리 교체",
    verification: "카메라와 무선 충전, 버튼 작동 및 후면 유리의 단차를 확인했습니다.",
    description: "모서리 충격으로 아이폰 15 프로의 뒷면 유리가 깨졌습니다. 강변점에서 내부 기능을 확인한 뒤 후면 유리만 교체하고 카메라와 무선 충전을 점검했습니다.",
  },
  "iphone-15-pro-back-glass-damage-replacement-2": {
    digest: "64fee0471bc5337c737b0b44019ef463a25f456bb4d817ddac53e2ba59507c7a",
    reviewedAtIso: SEOLLEUNG_REVIEWED_AT,
    model: "아이폰 15 프로",
    symptom: "떨어뜨린 뒤 후면 유리가 깨지고 유리 조각이 떨어짐",
    repairAction: "후면 유리 교체",
    verification: "무선 충전 인식과 카메라 주변 테이프 마감, 버튼 반응을 확인했습니다.",
    description: "강남역 근처에서 떨어뜨린 아이폰 15 프로의 뒷유리가 깨져 선릉점에 접수됐습니다. 후면 유리를 교체한 뒤 무선 충전 인식과 버튼 반응을 확인했습니다.",
  },
  "iphone-15-pro-battery-damage-replacement-2": {
    digest: "35d86afb70a0f9fcf7d68c739e2d1f364de17be9785917e863a7d1e77edbc104",
    model: "아이폰 15 프로",
    symptom: "배터리 성능 저하와 액정 가장자리 미세 파손",
    repairAction: "배터리 교체",
    verification: "가조립 상태에서 작동을 테스트하고 설정의 배터리 정보도 확인했습니다.",
    description: "강변점에서 액정 가장자리에 미세한 파손이 있던 아이폰 15 프로의 배터리를 교체했습니다. 가조립 상태에서 작동을 점검한 뒤 배터리 상태와 설정 화면의 안내를 확인했습니다.",
  },
  "iphone-15-pro-battery-swelling-no-display-replacement": {
    digest: "b7f5ecdd1fabd6ebb070009931bba1251b7f8d1f199e3bc66229110db24b6347",
    model: "아이폰 15 프로",
    symptom: "화면이 나오지 않고 배터리가 부풀어 오름",
    repairAction: "액정과 배터리 교체",
    verification: "부팅 후 화면이 표시되고 기기를 조작할 수 있는 것을 확인했습니다.",
    description: "화면이 나오지 않던 아이폰 15 프로를 강변점에서 점검해 배터리 팽창도 확인했습니다. 액정과 배터리를 교체한 뒤 화면이 켜져 기기를 조작할 수 있었습니다.",
  },
  "iphone-15-pro-screen-damage-replacement-2": {
    digest: "46765d831cd24ad088d52a728b8ad590daa3cbda8339bc8cce56dcc0fd979edf",
    model: "아이폰 15 프로",
    symptom: "유리가 깨진 상태로 사용하다 화면이 꺼짐",
    repairAction: "액정 교체",
    verification: "화면 밝기와 터치 반응, 카메라 초점 및 충전 상태를 확인했습니다.",
    description: "전면 유리가 깨진 상태로 몇 달간 사용하던 아이폰 15 프로의 화면이 갑자기 꺼져 선릉점을 방문하셨습니다. 액정을 교체하고 화면 밝기와 터치 반응을 확인했습니다.",
  },
  "iphone-15-pro-screen-replacement": {
    digest: "fa7357eb7b912fcb0f25f51748eecad79f121629e8f1fe69950ecb80954daacb",
    model: "아이폰 15 프로",
    symptom: "화면이 나오지 않고 디스플레이 하단에 파손 흔적이 있음",
    repairAction: "액정 교체",
    verification: "잠금 화면이 정상적으로 표시돼 수리 전 확인하지 못한 기능을 점검했습니다.",
    description: "화면이 나오지 않는 아이폰 15 프로를 강변점에서 살펴보니 화면 하단에 파손 흔적이 있었습니다. 액정 교체 후 잠금 화면이 표시돼 기기 기능을 점검했습니다.",
    replaceIntro: true,
  },
  "iphone-15-pro-screen-touch-issue-replacement": {
    digest: "acb40051e89a98a82961b386571b3b89293c2970412690cf33e1b761d86239a3",
    model: "아이폰 15 프로",
    symptom: "낙하 후 화면 아래쪽이 떨리고 터치가 되지 않음",
    repairAction: "액정 교체",
    verification: "교체 후 화면 떨림이 사라진 것을 확인했습니다.",
    description: "아이폰 15 프로를 떨어뜨린 뒤 화면 아래쪽이 떨리고 터치가 되지 않아 선릉점에서 점검했습니다. 액정을 교체한 뒤 화면 떨림이 사라진 것을 확인했습니다.",
    replaceIntro: true,
  },
  "iphone-16-pro-back-glass-damage-replacement": {
    digest: "975cbabfd0224c769095782997185616ac8b17889f5de443a5725b5d70a4204f",
    model: "아이폰 16 프로",
    symptom: "여러 차례 충격으로 후면 유리 파손",
    repairAction: "후면 유리 교체와 무선 충전 부품 이식",
    verification: "기본 기능과 새 하판의 조립 상태를 점검했습니다.",
    description: "아이폰 16 프로 후면 유리가 여러 차례 충격으로 깨져 강변점에 접수됐습니다. 기존 무선 충전 부품을 새 하판으로 옮기고 조립 상태와 기본 기능을 확인했습니다.",
  },
  "iphone-16-pro-back-glass-damage-replacement-2": {
    digest: "ea152d46b369bd5ef8bd1e19c1d2b63dca42bed614f50b3ea6deafc06ff0e97a",
    model: "아이폰 16 프로",
    symptom: "충격으로 후면 유리만 파손됨",
    repairAction: "후면 유리 교체",
    verification: "교체를 마친 뒤 기기 기능이 정상적으로 작동하는지 확인했습니다.",
    description: "강변점에 접수된 아이폰 16 프로는 충격으로 뒷면 유리가 깨졌지만 기기 기능에는 이상이 없었습니다. 후면 유리를 교체한 뒤 다시 작동 상태를 확인했습니다.",
    replaceIntro: true,
  },
  "iphone-16-pro-screen-replacement": {
    digest: "c97b04af57de4260ddeb0311ad29694f5d12926f4731ff048cfb0ce7167dcd8b",
    model: "아이폰 16 프로",
    symptom: "떨어뜨린 뒤 전면 유리가 깨지고 화면에 줄과 검은 영역이 생김",
    repairAction: "액정 교체",
    verification: "줄과 모서리의 검은 영역이 사라지고 잠금 화면이 정상적으로 표시됐습니다.",
    description: "타일 바닥에 떨어뜨린 아이폰 16 프로는 화면에 줄이 생기고 모서리가 검게 보였습니다. 강변점에서 액정을 교체하고 잠금 화면이 정상적으로 표시되는 것을 확인했습니다.",
    replaceIntro: true,
  },
  "iphone-17-pro-repair": {
    digest: "94f8911bcfcffcb3e77340b1d74b9874b2099b97c0977003cf4f09bcdd33b979",
    model: "아이폰 17 프로",
    symptom: "충격 후 화면에 지지직거리는 무늬만 나타남",
    repairAction: "액정 교체",
    verification: "정상적인 화면 표시를 확인한 뒤 수리 전에 점검하지 못한 기능을 확인했습니다.",
    description: "충격을 받은 아이폰 17 프로는 화면에 지지직거리는 무늬만 나타났습니다. 강변점에서 액정을 교체한 뒤 화면 출력과 수리 전에 확인하기 어려웠던 기능을 점검했습니다.",
    replaceIntro: true,
  },
  "iphone-17-pro-screen-damage-repair": {
    digest: "e5f539061843f2572e079541c891b96f3577e5b5dbbbffc37525e60e3aef6253",
    model: "아이폰 17 프로",
    symptom: "전면 유리와 화면 파손, 카메라 작동 불량",
    repairAction: "액정 교체와 카메라 연결 점검",
    verification: "화면 출력과 터치 반응, 카메라 촬영 및 초점 동작을 확인했습니다.",
    description: "심하게 파손된 아이폰 17 프로의 화면과 카메라가 작동하지 않아 강변점에서 점검했습니다. 액정을 교체하고 카메라 연결을 확인한 뒤 촬영과 초점 작동을 테스트했습니다.",
    replaceIntro: true,
  },
  "iphone-battery-repair-replacement": {
    digest: "df2eea87fd24dd00770c988037c166a708cbf5ce43a6843dd0ae1f99c0754a55",
    model: "아이폰 14 프로",
    symptom: "배터리 성능 저하와 간헐적인 재부팅",
    repairAction: "배터리 교체와 내부 청소",
    verification: "조립 후 화면과 터치, 충전 전압을 확인했습니다.",
    description: "속도가 느려지고 간헐적으로 재부팅되던 아이폰 14 프로를 선릉점에서 점검했습니다. 배터리를 교체하고 내부를 청소한 뒤 화면 표시와 충전 전압을 확인했습니다.",
  },
  "iphone-screen-damage-replacement": {
    digest: "f6a681a476ef53e14a8277535be891fc7374a66be43f1382f9b6ff5118fb9476",
    model: "아이폰 XS",
    symptom: "낙하로 전면 액정 파손",
    repairAction: "액정 교체와 내부 이물질 제거",
    verification: "화면과 터치, 전·후면 카메라 촬영 및 Face ID 작동을 확인했습니다.",
    description: "카메라 용도로 사용하던 아이폰 XS를 삼성동에서 선릉점으로 맡겨 주셨습니다. 파손된 액정을 교체한 뒤 화면과 터치, 전·후면 카메라 촬영 및 Face ID를 확인했습니다.",
    replaceIntro: true,
  },
});

export const REVIEWED_IPHONE_SLUGS = Object.freeze(Object.keys(cases));

export function getReviewedIphoneFacts(item) {
  if (!Object.hasOwn(cases, item?.slug)) return null;
  const { digest, replaceIntro, reviewedAtIso = REVIEWED_AT, ...facts } = cases[item.slug];
  const modified = Date.parse(item.updated_at || item.created_at);
  if (!Number.isFinite(modified) || modified > Date.parse(reviewedAtIso)) return null;
  if (fingerprint(item) !== digest) return null;
  return {
    ...facts,
    source: "reviewed",
    reviewed: true,
    reviewedAt: reviewedAtIso.slice(0, 10),
    reviewedAtIso,
    replaceIntro,
  };
}
