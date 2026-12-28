// This is an explicit public contract for customer-owned AI assistants.
// Describes verified code capability, NOT a real-time inventory or SLA.
// No model inference, customer data, payment, or remote fetch occurs here.
export const CUSTOMER_ASSISTANT_STATUS_VERSION="2026-12-28.3";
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
        "For 홈페이지에서 답변 확인, obtain permission to save the question for 7 days and send the shop its Telegram notification. No contact details. Preserve the receipt and secret key privately. Return to /assistant#website-recheck during business hours and relay the actual staff answer only after it is posted.",
        "For 이메일로 답변 받기, 전화로 답변 받기 or 문자로 답변 받기, confirm the authorized destination and separate privacy and notification consents. The shop replies manually. Never claim that someone has called or emailed based on a receipt alone.",
        "Without consent, do not submit or promise that an answer will appear. Offer a return visit during posted hours. Never include private lookup credentials in a link or a staff message.",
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
      incomplete_ko:"매장 확인이 필요한 내용이 남아 있습니다. 연락처 없이 홈페이지에서 답변을 확인하시겠어요, 아니면 이메일이나 전화로 답변받으시겠어요?",
      resolved:"Relay confirmed public information and close; do not demand contacts.",
      direct_contact:"Only with real customer authorization and explicit contact/Telegram consent. Submit name, reachable phone and chosen email, SMS or phone-call method. Staff replies manually. No automatic response.",
      private_website_recheck:"Only with customer authorization and consent to store a repair question and notify the dedicated owner bot. No customer name, phone or email is required. Keep private ticket id and 64-character access token; revisit website with the token in an Authorization header (never a URL). Owner reply is available only when actually saved.",
      no_permission:"Provide the supported public guidance; never submit a ticket, notify Telegram, collect contact details or promise a callback.",
    },
    contact_browser_path:"/assistant#staff-inquiry",
    recheck_browser_path:"/assistant#website-recheck",
    recheck_access_ttl_days:7,
    recheck_time:"About 1 hour during verified business hours when questions remain unresolved; otherwise revisit during posted business hours. An answer is not guaranteed and no automatic reminder is created.",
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
