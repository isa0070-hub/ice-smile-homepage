import { assistantTopics } from "@/lib/assistantGuide";
import { branchSeo, branchSlugs } from "@/lib/branchSeo";
import { ASSISTANT_EMAIL } from "@/lib/assistantContact";

export const dynamic = "force-static";

export function GET() {
  return Response.json({
    version: "2026-12-14",
    organization: "아이스마일어게인",
    language: "ko",
    url: "https://www.ismileagain.co.kr/assistant",
    mode: "rules_only",
    capabilities: { public_guidance: true, email_contact: true, live_inventory: false, binding_quote: false, booking_confirmation: false, email_auto_reply: false, agent_to_agent_chat: false },
    email_inquiry: {
      address: ASSISTANT_EMAIL,
      requested_details: ["device_model", "symptom", "preferred_branch", "question"],
      customer_authorization_required: true,
      automatic_reply: false,
    },
    inquiry: {
      url: "https://www.ismileagain.co.kr/contact",
      required_fields: ["customer_name", "phone", "symptom", "privacy_consent", "telegram_consent"],
      optional_fields: ["preferred_branch", "device", "model", "contact_time", "memo"],
      customer_authorization_required: true,
      result: "Inquiry received for branch review; not a confirmed booking or quote.",
    },
    topics: assistantTopics,
    branches: branchSlugs.map((slug) => {
      const { shortName, phone, address1, address2, businessHours } = branchSeo[slug];
      return { slug, name: shortName, phone, address: `${address1} ${address2}`, businessHours, url: `https://www.ismileagain.co.kr/branches/${slug}` };
    }),
  }, { headers: { "X-Robots-Tag": "noindex", "Cache-Control": "public, max-age=300" } });
}
