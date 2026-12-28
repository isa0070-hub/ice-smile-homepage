// This is an explicit public contract for customer-owned AI assistants.
// Describes verified code capability, NOT a real-time inventory or SLA.
// No model inference, customer data, payment, or remote fetch occurs here.
export const CUSTOMER_ASSISTANT_STATUS_VERSION="2026-12-28.4";
export const PRIVATE_RECHECK_URL="https://www.ismileagain.co.kr/assistant#website-recheck";
export const PRIVATE_RECHECK_GUIDANCE = [
  "Only after a confirmed, consented private website receipt, give the customer the following link and ask them to return with their private ticket ID and key. " + PRIVATE_RECHECK_URL,
  "Keep both credentials private and out of links and messages. Use the selected branch's posted business hours in Asia/Seoul.",
  "During business hours the shop reports replies within 30 minutes on average. Suggest checking about 30 minutes after submission. This is a reply estimate, never a repair duration.",
  "Outside business hours, after closing or on a day off, check the next day after opening. If that day is closed, check on the next business day after opening. Before opening on a working day, check after opening today.",
  "Near closing, do not promise a reply before closing. If still pending at closing, check after the next opening. During a break, check after it ends. If hours or holidays are uncertain, check the branch schedule first.",
  "A reply time is not guaranteed. No automatic reminder is sent. If pending, keep the original receipt and do not resubmit.",
].join(" ");
export const DECLINED_CONTACT_GUIDANCE = "If resolved, thank the customer and close. If direct contact is declined, do not collect contact details or submit the direct form. A separate private website inquiry requires its own explicit storage and Telegram consents. Without consent, do not submit a staff inquiry, notify Telegram or promise a callback. Offer public guidance or another inquiry during posted business hours. Do not direct the customer to check a reply without a saved private website ticket. No automatic reminder is sent.";
export function buildCustomerAssistantStatus({modelFree=true,modelChatAvailable=false}={}) {
  return {
    version:CUSTOMER_ASSISTANT_STATUS_VERSION,
    audience:"customer_and_authorized_customer_ai_assistant",
    shop:"아이스마일어게인",
    consultation_mode:modelFree?"registered_public_guidance_no_paid_ai_model":"model_chat_status_must_be_checked",
    public_guidance_available:true,
    browser_followup: {
      path: "/assistant#guide-chat",
      mode: "in_page_rule_based_guidance",
      question_field: "#assistant-question",
      summary: "#assistant-current-summary",
      scope: "One device in the current page only. Reloading clears unsent guidance.",
      instructions: [
        "Choose 고객 AI 비서 대리 문의. Enter one model, symptoms and the preferred branch without personal data. Press 안내 확인하기.",
        "Answer the latest follow-up questions in the same field. Correct the model explicitly or select a new branch. Verify the summary and the actual draft with the customer.",
        "If the answer is incomplete, tell the customer what the branch must check and ask how they would like to receive the reply. Select only the method requested, check the branch and review the prefilled draft together. A choice is not consent or submission.",
        "For 홈페이지에서 답변 확인, obtain permission to save the question for 7 days and send the shop its Telegram notification. No contact details. Follow recheck_time only after a valid private receipt. Relay the actual staff answer only after it is posted.",
        "For 이메일로 답변 받기, 전화로 답변 받기 or 문자로 답변 받기, confirm the authorized destination and separate privacy and notification consents. The shop replies manually. Never claim that someone has called or emailed based on a receipt alone.",
        "Do not give private recheck instructions for direct contact, declined consent or an unconfirmed submission. Never include private lookup credentials in a link or a staff message.",
        "Use 새 상담 for a different device. Public guidance never submits a request. Only use the selected staff form with separate customer authorization and consents.",
      ],
      public_references: {
        case_matching: "Published examples only. Identified model, fault category and selected branch when provided. Absence of a match says nothing about repairability.",
        estimates: "Optional approved non-binding price and work-time ranges for a single issue at a selected branch. Expiry uses Korea dates. Never promise price, lead time, stock or a booking.",
        privacy: "The browser filters public reference data locally. No question text or device query is sent for this lookup.",
      },
      pending_or_unknown_submission: "Do not submit a new ticket or switch channels. Verify the original receipt first.",
      live_inventory_or_booking: false,
      automatic_push_to_customer_ai: false,
    },
    model_chat_available:modelFree?false:modelChatAvailable===true,
    not_connected:["live_repair_price","stock","exact_part_compatibility","booking_confirmation","guaranteed_turnaround","automatic_outbound_email_sms_or_call"],
    supported_public_guidance:["approved_product_families","model_identification","general_repair_symptom_safety","published_branch_information","shipping_and_warranty_general_policy"],
    excluded_repair_families:["Samsung Galaxy phones","Galaxy Tab","Galaxy Book","Galaxy Fold/Flip","Galaxy Buds"],
    human_verification_required_for:["repair_acceptance_for_exact_model","price","parts_stock","exact_compatibility","turnaround","warranty_exception","booking"],
    customer_ai_decision:{
      incomplete_ko:"담당자가 확인할 내용이 남아 있습니다. 연락처 없이 홈페이지에 다시 방문해 답변을 확인하시겠어요? 이메일·전화·문자로도 답변을 받으실 수 있습니다.",
      after_private_receipt_ko:`문의번호와 비공개 조회키를 안전하게 보관해 주세요. 별도 알림이 없으니 7일 이내에 홈페이지에 다시 방문해 답변을 확인해 주세요. ${PRIVATE_RECHECK_URL}`,
      private_recheck_timing_ko:{
        open:"영업시간 중에는 평균 30분 이내에 답변드립니다. 접수 후 약 30분 뒤에 확인해 주세요. 매장 상황에 따라 답변이 늦어질 수 있습니다.",
        near_closing:"마감이 가까워 오늘 중 답변이 어려울 수 있습니다. 마감까지 답변이 없으면 다음 영업일에 문을 연 뒤 확인해 주세요.",
        after_closing_or_day_off:"다음 날 영업을 시작한 뒤 확인해 주세요. 다음 날이 휴무라면 그다음 영업일에 확인해 주세요.",
        before_opening:"오늘 영업을 시작한 뒤 확인해 주세요.",
        break:"휴게시간이 끝난 뒤 확인해 주세요.",
        unknown:"선택하신 지점의 영업시간과 휴무일을 확인한 뒤 영업시간에 다시 확인해 주세요.",
      },
      resolved:"Relay confirmed public information and close; do not demand contacts.",
      direct_contact:"Only with real customer authorization and explicit contact/Telegram consent. Submit name, reachable phone and chosen email, SMS or phone-call method. Staff replies manually. No automatic response.",
      private_website_recheck:"Only with customer authorization and consent to store a repair question and notify the dedicated owner bot. No customer name, phone or email is required. Keep private ticket id and 64-character access token; revisit website with the token in an Authorization header (never a URL). Owner reply is available only when actually saved.",
      no_permission:"Provide the supported public guidance; never submit a ticket, notify Telegram, collect contact details or promise a callback.",
    },
    contact_browser_path:"/assistant#staff-inquiry",
    recheck_browser_path:"/assistant#website-recheck",
    recheck_access_ttl_days:7,
    recheck_time:PRIVATE_RECHECK_GUIDANCE,
    delivery_assurances:{
      telegram_api_acceptance_does_not_prove_owner_read:true,
      saved_ticket_does_not_prove_owner_answer:true,
      owner_reply_requires_verified_owner:true,
      no_unconsented_contact_collection:true,
      reply_full_live_cycle:"production_synthetic_owner_reply_and_private_bearer_recheck_verified_20261218",
    },
    recommended_customer_relay_ko:"아이스마일어게인에서 모델별 기본 수리 안내는 확인할 수 있습니다. 정확한 수리비·재고·수리 시간은 매장 확인 전이라 확정할 수 없습니다. 고객님이 원하시면 동의하신 연락처로 담당자가 직접 회신하거나, 연락처 없이 비공개 문의번호로 홈페이지에 다시 방문해 답변을 확인할 수 있습니다. 갤럭시 제품군은 수리 취급 대상이 아닙니다.",
  };
}
