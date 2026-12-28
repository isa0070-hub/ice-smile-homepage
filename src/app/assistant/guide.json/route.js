import { assistantTopics } from "@/lib/assistantGuide";
import { buildCustomerAssistantStatus, CUSTOMER_ASSISTANT_STATUS_VERSION } from "@/lib/assistantCustomerStatus";
import { productionPublicGuideOnly } from "@/lib/assistantBillingMode";
import { branchSeo, branchSlugs } from "@/lib/branchSeo";
import { ASSISTANT_EMAIL } from "@/lib/assistantContact";
import { assistantChat } from "@/lib/assistantChatServer";
import { ownerReviewEnabled } from "@/lib/assistantOwnerReviewServer";
import { ownerBotNotificationReady,chatDigestReady } from "@/lib/assistantOwnerBotNotify";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request) {
  const guideOnly = productionPublicGuideOnly();
  const connection = await (await assistantChat.status(request)).json();
  const available = connection.available === true;
  const staffAnswerReturnEnabled=ownerReviewEnabled();
  const dedicatedBotDispatchEnabled=ownerBotNotificationReady();
  const operationalDigestEnabled=chatDigestReady();
  return Response.json({
    version: CUSTOMER_ASSISTANT_STATUS_VERSION,
    customer_assistant_status: buildCustomerAssistantStatus({modelFree:guideOnly,modelChatAvailable:available}),
    organization: "아이스마일어게인",
    language: "ko",
    url: "https://www.ismileagain.co.kr/assistant",
    interface_language: guideOnly ? "ko" : "en",
    external_customer_ai_integration: {
      human_website_url: "https://www.ismileagain.co.kr/assistant",
      machine_readable_guide_url: "https://www.ismileagain.co.kr/assistant/guide.json",
      public_guide_get_without_authentication: true,
      provider_specific_agent_connection: false,
      a2a_or_mcp_server: false,
      direct_cross_origin_post_enabled: false,
      intake_requires_same_origin_browser_session: true,
      delegated_customer_intake_may_use_authorized_browser_automation: true,
      tool_free_customer_ai_can_read_and_relay_public_guidance_only: true,
      explicit_real_customer_authorization_required: true,
      separate_privacy_and_telegram_consents_required: true,
      must_never_invent_customer_contact_or_consent: true,
      no_unattended_answer_delivery_or_guaranteed_hour: true,
      provider_agent_app_compatibility_unverified: true,
      default_guidance: "Read public pages and relay verified facts. Only a browser-capable assistant authorized by the customer may use the consented website form. Other AI assistants should offer the public website link. Do not attempt a direct cross-origin API POST.",
    },
    format: "business_public_guide",
    mode: guideOnly ? "public_guidance_no_model_calls_and_staff_inquiry" : "public_guidance_and_chat_entry",
    public_guide_answer_method: "deterministic_keyword_matching_and_approved_public_text",
    public_guide_requires_external_ai_api: false,
    model_free_mode: guideOnly,
    can_answer_individual_quotes_or_live_stock: false,
    excluded_repair_products: {
      device_family: "Samsung Galaxy",
      included: ["Galaxy phone", "Galaxy Tab", "Galaxy Book", "Galaxy Fold/Flip", "Galaxy Buds"],
      repair_accepted: false,
      staff_inquiry_accepted: false,
      website_recheck_ticket_accepted: false,
      referral: "manufacturer_official_service",
      policy: "The shop does not repair Galaxy-branded products. Do not submit them through any AI Desk follow-up pathway.",
    },
    capabilities: { public_guidance: true, email_contact: true, live_inventory: false, binding_quote: false, booking_confirmation: false, email_auto_reply: false, agent_to_agent_chat: available, consented_staff_answer_in_original_chat: staffAnswerReturnEnabled, dedicated_owner_bot_notification: dedicatedBotDispatchEnabled },
    chat: {
      available: guideOnly ? false : available,
      availability_reason: guideOnly ? "model_free_mode" : (connection.reason || "backend_unavailable"),
      browser_url: guideOnly ? "/assistant#guide-chat" : "/assistant#agent-inquiry",
      status_url: "/api/assistant-chat/status",
      interface: guideOnly ? "disabled_in_model_free_mode" : "private_session_http_and_browser",
      protocol: "site_specific_http_json; not an A2A or MCP endpoint",
      input: "text_only",
      reply_destination: "same_private_session",
      customer_contact_details_required: false,
      owner_automatic_outcome_digest: {
        available: operationalDigestEnabled,
        trigger: "after each completed AI reply in a newly consented private session",
        destination: "shop owner dedicated Telegram bot (operational report, not a customer ticket)",
        fields: ["selected_branch_category","device_category","public_model_family_and_generation_if_explicitly_known","symptom_category","AI_outcome_label","inquiry_topic_labels","turn_count"],
        excluded_fields: ["customer_name","phone","email","raw_customer_or_AI_messages","exact_model_code","session_identifier","session_token"],
        customer_reply_requested: false,
        internal_shop_question_when_unverified: true,
        owner_answer_storage: "private internal operations note only",
        owner_reply_to_digest_reaches_customer: false,
        enabled_only_after_privacy_notice_cutover: true,
      },
      contact_consent_required_only_for_separate_staff_inquiry: true,
      declined_contact_follow_up: "If the answer resolves the question, close with a simple thank-you and no further request. If a specific question remains unverified and contact/Telegram consent is declined, do not create a staff inquiry or alert. During verified branch business hours with enough time before closing, invite the customer or authorized AI assistant to ask again in about ONE HOUR. Outside business hours, near closing, during breaks or when opening cannot be verified, invite them to ask again during the selected branch's posted hours. This is not an answer guarantee, and no automatic reminder is sent.",
      requires_customer_authorization_and_privacy_consent: true,
      session_access_days: 7,
      max_message_characters: 4000,
      max_customer_turns: 20,
      create_session: { method: "POST", url: "/api/assistant-chat/sessions", content_type: "application/json", required_fields: ["privacyConsent:true"], optional_fields: ["branch", "reference:{kind,slug}"], returns: ["session", "token"] },
      send_message: { method: "POST", url_template: "/api/assistant-chat/sessions/{id}/messages", required_fields: ["clientMessageId:UUIDv4", "text"], authentication: "Authorization: Bearer <session token>" },
      read_conversation: { method: "GET", url_template: "/api/assistant-chat/sessions/{id}", authentication: "Authorization: Bearer <session token>", suggested_poll_seconds: 2, poll_only_while_waiting: true },
      staff_answer_read: {
        available: staffAnswerReturnEnabled,
        method: "GET",
        url_template: "/api/assistant-chat/sessions/{id}/owner-replies",
        authentication: "Authorization: Bearer <original session token>",
        when: "Only after an explicitly consented owner inquiry has been saved AND linked to this exact private chat.",
        response: "replies with branch, approved answer and timestamp; no automatic email",
        suggested_poll_seconds: 30,
        poll_only_during_staff_review_in_an_active_private_room: true,
        no_contact_required_for_general_chat: true,
        customer_read_receipt: false,
      },
      close_session: { method: "POST", url_template: "/api/assistant-chat/sessions/{id}/close", authentication: "Authorization: Bearer <session token>" },
      recovery: "Keep the issued token privately. Never put it or customer questions in URLs. After an uncertain send, read the session for the same clientMessageId before retrying that exact id and text.",
      behavior: guideOnly ? "No LLM-backed chat is accepted. Use the deterministic public guide and an explicitly consented separate staff inquiry; no bookings, quotes or live stock checks." : "Check availability first. Unavailable chat does not accept new questions. No automatic email, staff notification, booking, binding quote or stock verification is performed by chat.",
      privacy_url: "/privacy#assistant-chat",
    },
    website_recheck: {
      available: true,
      mode: "model_free_owner_answer_lookup",
      description: "For a customer or an authorized customer assistant, choose direct staff contact or private website revisit. A website revisit needs no customer phone or email, but requires explicit consent to store the repair question and notify the dedicated AI Desk Telegram owner bot.",
      create: {method:"POST",url:"/api/assistant-followups",content_type:"application/json",
        required_fields:["requestId:UUIDv4","accessToken:64_lowercase_hex_random_secret","branch:gangbyeon|seolleung|sindorim","device","model (or 미확인)","question","actor:self|customer_ai","privacyConsent:true","telegramConsent:true"],
        response_fields:["id","createdAt","expiresAt","notification"]},
      read: {method:"GET",url_template:"/api/assistant-followups/{id}",
        browser_url:"/assistant#website-recheck",
        authentication:"Authorization: Bearer <64-character accessToken>",
        returns:["pending|answered","approved_owner_answer","expiresAt"],
        no_contact_details_required:true,token_never_in_url:true,token_kept_by_customer_or_authorized_assistant:true,
        follow_up:"Suggest checking again in about one hour during confirmed business hours. No guaranteed answer or automated reminder.",
        expires_after_days:7 },
      owner_reply: "Reply to the exact dedicated Telegram notice; otherwise admin page fallback. The answer is private to the original ticket.",
      direct_contact: {url:"/assistant#staff-inquiry", methods:["email","manual_SMS_or_phone"],requires_customer_contact_consent:true},
      paid_model_inference:false,
    },
    email_inquiry: {
      address: ASSISTANT_EMAIL,
      requested_details: ["device_model", "symptom", "preferred_branch", "question", "reply_to_email"],
      reply_destination: "State the requested reply email in the message, especially if it differs from the sender.",
      requires_sender_mail_access: true,
      customer_authorization_required: true,
      automatic_reply: false,
    },
    inquiry: {
      url: "https://www.ismileagain.co.kr/assistant#staff-inquiry",
      intake_source: "ai_desk",
      telegram_destination: "dedicated_owner_bot_after_explicit_consent",
      interface: "browser_form",
      requires_javascript: true,
      required_fields: ["customer_name", "phone", "preferred_branch", "symptom", "reply_channel", "privacy_consent", "telegram_consent"],
      conditional_reply_requirements: {
        email: ["reply_to_email", "reply_to_confirmed"],
        sms: ["reply_phone_confirmed"],
        call: ["reply_phone_confirmed"],
      },
      sms_automatic_delivery: false,
      telegram_notification: "Attempt after a consented saved inquiry; Telegram acceptance is not proof of staff reading.",
      optional_fields: ["device", "model"],
      requested_reply_channel: "email_sms_or_phone_call_manual_staff_response",
      reply_destination: "reply_to_email_or_customer_phone",
      reply_address_authorization: "customer_or_authorized_assistant; declared by submitter, not verified",
      reply_address_delivery_verified: false,
      processing: "staff_review",
      automatic_reply: false,
      web_reply_thread: staffAnswerReturnEnabled,
      dedicated_owner_bot_notification: dedicatedBotDispatchEnabled,
      customer_authorization_required: true,
      customer_consent_rule: "Ask the actual customer or authorized representative before collecting name, phone, email or forwarding an inquiry through Telegram. Do not infer consent from the AI assistant's request. Every consent checkbox must reflect explicit authorization; do not fabricate customer data.",
      if_contact_consent_declined: { submit: false, staff_telegram_notification: false, automatic_reminder: false,
        response: "If enough information was supplied, simply thank the customer. If an unresolved repair fact requires shop confirmation but contact consent is declined, continue available guidance. Suggest returning in about one hour only within verified business hours (not close to closing), otherwise during the selected branch's posted hours. No assured turnaround, no contact collection, no staff dispatch, no automatic reminder. Existing private chat expires after seven days, and its access token may be lost if the tab closes." },
      submission_effect: "Successful form submission records the inquiry and requested reply address. It does not send an email or confirm a booking or quote.",
      email_only_alternative: ASSISTANT_EMAIL,
      public_reference: {
        entry_routes: ["repair_case", "repair_service"],
        identifiers: { repair_case: "case", repair_service: "service" },
        checked_on_load_and_submission: true,
        inclusion_optional: true,
        customer_device_and_symptom_autofill: false,
        meaning: "A supplied public reference, not proof of referral or a diagnosis, quote or availability for this customer.",
      },
    },
    topics: assistantTopics,
    branches: branchSlugs.map((slug) => {
      const { shortName, phone, address1, address2, businessHours } = branchSeo[slug];
      return { slug, name: shortName, phone, address: `${address1} ${address2}`, businessHours, url: `https://www.ismileagain.co.kr/branches/${slug}` };
    }),
  }, { headers: { "X-Robots-Tag": "noindex", "Cache-Control": "no-store, max-age=0" } });
}
