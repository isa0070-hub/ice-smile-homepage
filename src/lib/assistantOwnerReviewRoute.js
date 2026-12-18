import "server-only";
import { requireAdminRequest } from "./adminApi.js";
import { ownerReviewEnabled, ownerReviewStore } from "./assistantOwnerReviewServer.js";
import { createOwnerReviewHttp } from "./assistantOwnerReviewHttp.js";
import { notifyOwnerBotReview } from "./assistantOwnerBotNotify.js";
export const ownerReviewHttp=createOwnerReviewHttp({
  store:ownerReviewStore, enabled:ownerReviewEnabled, notify:notifyOwnerBotReview,
  authorizeAdmin:(req,write=false)=>requireAdminRequest(req,{requireSameOrigin:write}),
});
