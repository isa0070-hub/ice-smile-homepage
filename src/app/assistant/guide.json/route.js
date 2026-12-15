import { assistantTopics } from "@/lib/assistantGuide";
import { branchSeo, branchSlugs } from "@/lib/branchSeo";
import { ASSISTANT_EMAIL } from "@/lib/assistantContact";

export const dynamic = "force-static";

export function GET() {
  return Response.json({
    version: "2026-12-15.1",
    organization: "아이스마일어게인",
    language: "ko",
    url: "https://www.ismileagain.co.kr/assistant",
    interface_language: "en",
    format: "business_public_guide",
    mode: "public_guidance_and_inquiry_intake",
    capabilities: { public_guidance: true, email_contact: true, live_inventory: false, binding_quote: false, booking_confirmation: false, email_auto_reply: false, agent_to_agent_chat: false },
    email_inquiry: {
      address: ASSISTANT_EMAIL,
      requested_details: ["device_model", "symptom", "preferred_branch", "question", "reply_to_email"],
      reply_destination: "State the requested reply email in the message, especially if it differs from the sender.",
      requires_sender_mail_access: true,
      customer_authorization_required: true,
      automatic_reply: false,
    },
    inquiry: {
      url: "https://www.ismileagain.co.kr/assistant#agent-inquiry",
      interface: "browser_form",
      requires_javascript: true,
      required_fields: ["customer_name", "phone", "preferred_branch", "symptom", "reply_to_email", "reply_to_confirmed", "privacy_consent", "telegram_consent"],
      optional_fields: ["device", "model"],
      requested_reply_channel: "email",
      reply_destination: "reply_to_email",
      reply_address_authorization: "customer_or_authorized_assistant; declared by submitter, not verified",
      reply_address_delivery_verified: false,
      processing: "staff_review",
      automatic_reply: false,
      web_reply_thread: false,
      customer_authorization_required: true,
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
  }, { headers: { "X-Robots-Tag": "noindex", "Cache-Control": "public, max-age=300" } });
}
