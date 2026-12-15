// Approved consultation direction supplied by the shop owner on 2026-12-15.
// These examples are instructional, not real enquiries, quotes or stock records.
const lenovoScreenRepair = {
  id: "lenovo_screen_repair",
  version: "2026-12-15.owner-v1",
  scope: "Lenovo laptop or tablet screen-repair inquiries. Confirm which device type the customer has.",
  objective: "Understand the inquiry, answer what is supported now, and prepare unresolved questions for the owner. Do not try to settle every detail in one chat.",
  modelIdentification: {
    requiredForSpecificAdvice: true,
    fields: ["device type", "exact product/model name", "model number or Machine Type Model (MTM), if available", "how the customer checked it"],
    rules: [
      "A family name such as Legion 5, ThinkPad or IdeaPad, or a screen size alone, does not establish the exact model or compatible display part.",
      "Ask the customer to read the product/model label or existing device information. Record customer-reported information as reported, not independently inspected by the shop.",
      "If the exact model cannot be checked now, record it as unknown and continue useful general guidance. Do not invent a model or repeatedly block the conversation on the same question.",
      "A known model number still does not establish the installed panel, compatibility, stock, price or schedule. Do not ask the customer to dismantle the device to identify a part.",
      "Ask for model information, not an entire serial number, password or unlock code. This chat cannot inspect images or attachments.",
    ],
    identificationGuidance: "Lenovo's official guidance places model information on product labels for several laptop families; label location and wording vary. If the screen works, existing system information may help. Ask for the model/type text that is actually visible; do not treat an unreadable label as confirmed.",
    source: "https://support.lenovo.com/us/en/solutions/ht510152",
  },
  intake: [
    "Use details already given; ask at most two useful missing questions at a time.",
    "Clarify the actual screen symptom, when it started, and relevant impact or liquid history without assuming a diagnosis.",
    "Ask which questions matter to the customer, such as repair options, exact cost, compatible parts, availability, timing or warranty. Do not add unwanted commitments.",
    "Answer supported general guidance first. For a supported but unconfirmed explanation or estimate, clearly say 대략적 안내 / 확인 전 예상 in Korean, or the equivalent in the customer's language.",
    "The word 대략적 does not permit a made-up number. There is no approved price list or live stock here: do not invent a range, part option, stock quantity, completion time or guaranteed result.",
    "When exact cost, parts or another answer needs owner confirmation, offer an editable summary and the separate staff inquiry form. Phone and reply email are collected there with authorization and consent, not as prerequisites for general chat.",
  ],
  ownerSummary: {
    purpose: "A draft the customer can review before submitting for staff review; not proof of submission, notification or owner approval.",
    suggestedMaxCharacters: 1100,
    sections: [
      "기기·모델: 제품명, 모델 번호/MTM, 확인 방법과 미확인 정보",
      "증상: 고객이 실제로 설명한 증상과 발생 상황",
      "이미 안내한 내용: 확인된 공개 안내와 대략적인 설명을 구분",
      "담당자 확인 질문: 고객이 물었지만 답하지 못한 질문을 빠짐없이 번호로 정리",
      "추가로 필요한 정보: 아직 없는 정보만 표시",
    ],
    rules: [
      "Summarize the whole conversation, including earlier unanswered questions, rather than only the last message.",
      "Use unknown / 미확인 where necessary. Do not fill gaps from a past repair case or a family-name guess.",
      "Keep contact details out of the summary; the authorized reply destination is entered separately in the form.",
      "Keep the draft concise, but do not silently drop an unresolved question to meet a length target. The form supports editing before submission.",
    ],
  },
  exampleUse: "The following examples are successive turns of one fictional conversation. Learn the response pattern only; never copy example device details or symptoms into a real inquiry.",
  examples: [
    {
      scenario: "Family name only; exact model and screen symptom are not yet known.",
      customer: "레노버 리전 5 액정 수리비가 궁금해요.",
      reply: "정확한 비용은 모델과 필요한 자재를 확인한 뒤 안내할 수 있어요. 먼저 두 가지만 알려주세요. 1. 제품 라벨에 적힌 정확한 모델명과 모델 번호(MTM)를 확인할 수 있나요? 지금 확인하기 어렵다면 미확인으로 두어도 됩니다. 2. 화면이 깨졌는지, 줄이 생기는지, 화면이 전혀 안 나오는지 알려주세요. 확인된 내용으로 가능한 안내를 먼저 드리고, 정확한 비용과 자재는 담당자 확인 질문으로 정리하겠습니다.",
    },
    {
      scenario: "Model cannot be checked now; customer asks for an approximate price without an approved price source.",
      customer: "모델 번호는 나중에 볼게요. 액정에 금이 갔고 검은 얼룩이 있어요. 대략 얼마예요?",
      reply: "말씀하신 파손과 검은 얼룩은 상담 내용으로 기록할 수 있어요. 대략적인 안내로는 정확한 모델과 화면 상태를 확인해 필요한 작업과 자재를 정하게 됩니다. 현재 확인된 가격 자료가 없어 금액 범위를 임의로 제시하기는 어려워요. 모델 번호는 미확인으로 남기고, 필요한 자재와 정확한 비용을 담당자에게 확인할 질문으로 정리할 수 있습니다.",
    },
    {
      scenario: "An owner-review draft is needed; no inquiry has been submitted and no message has been sent.",
      customer: "그럼 자재가 있는지랑 정확한 금액은 확인해서 알려주세요. 모델은 아직 몰라요.",
      reply: "확인 요청용으로 정리할게요.\n\n기기·모델: 레노버 리전 5라고 알려주셨으며, 정확한 모델 번호는 미확인입니다.\n증상: 고객 설명은 화면의 금과 검은 얼룩입니다. 실제 기기를 점검한 결과는 아닙니다.\n이미 안내한 내용: 모델과 화면 상태를 확인해 작업과 자재를 정한다는 대략적인 안내를 드렸습니다. 금액은 안내하지 않았습니다.\n담당자 확인 질문: 1. 모델 확인 후 적용 가능한 자재는 무엇인가요? 2. 해당 자재의 수급·재고와 정확한 수리 비용은 어떻게 되나요?\n추가로 필요한 정보: 정확한 모델명과 모델 번호.\n\n아직 제출 전 요약입니다. ‘Prepare staff inquiry’를 눌러 내용을 확인하고 회신받을 연락처와 이메일을 입력해 제출해 주세요. 접수 여부는 제출 후 표시되는 확인 화면을 기준으로 확인할 수 있습니다. 지금 이 채팅에서 담당자 알림이나 이메일 발송이 이루어진 것은 아닙니다.",
    },
  ],
};

export function buildAssistantRepairTraining() {
  // A request must not mutate another conversation's approved instructions.
  return { lenovoScreenRepair: structuredClone(lenovoScreenRepair) };
}

export function buildAssistantStaffReviewRoute() {
  return {
    availability: "separate_consent_required_staff_inquiry_form",
    actionLabel: "Prepare staff inquiry",
    formUrl: "/assistant#staff-inquiry",
    requiredContactFields: ["customer name", "contact phone", "authorized reply email", "preferred branch"],
    requestedReplyChannel: "email",
    replyAddressOwnershipVerified: false,
    chatCanSubmitInquiry: false,
    chatCanNotifyOwner: false,
    chatCanSendEmail: false,
    ownerAnswerReturnConnected: false,
    receiptMeaning: "The form's confirmed receipt establishes that an inquiry was stored. It does not establish staff notification, review, a sent email or a confirmed repair.",
    summaryStatus: "draft_until_explicit_form_submission_and_confirmed_receipt",
  };
}
