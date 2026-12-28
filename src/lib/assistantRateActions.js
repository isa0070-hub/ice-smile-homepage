import { rateKey, validateRate } from "./assistantRates.js";

const invalid = { error: "요청을 확인해 주세요.", status: 400 };
const stale = { error: "이미 변경된 항목입니다. 새로고침 후 다시 확인해 주세요.", status: 409 };
export const rateTable = "assistant_reference_rates";
export const adminColumns = "id,revision,draft,live,updated_at";

export function validateRateAction(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return invalid;
  const {action, id, revision} = body;
  if (!["save","publish","hide"].includes(action)) return invalid;
  const create = action === "save" && id == null && revision == null;
  if (!create && (typeof id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu.test(id) ||
      !Number.isSafeInteger(revision) || revision < 1)) return invalid;
  if (action !== "save" && Object.hasOwn(body, "draft")) return invalid;
  return { create, id, revision, action };
}

// A publish reads the stored draft. Never use a client-supplied public snapshot.
// Conditional UPDATE on (id, revision) prevents stale approvals, including double clicks.
export function planRateAction(body, stored, day) {
  const request = validateRateAction(body);
  if (request.error) return request;
  const { action, id, revision, create } = request;
  if (!create && (id !== stored?.id || revision !== stored?.revision)) return stale;
  const patch = create ? {} : { revision: revision + 1, updated_at: new Date().toISOString() };
  if (action === "hide") {
    if (!stored.live) return stale;
    return { patch: { ...patch, live: null, live_key: null } };
  }
  const { value, error } = validateRate(action === "save" ? body.draft : stored.draft, day);
  if (error) return { error, status: 400 };
  const field = action === "save" ? "draft" : "live";
  return { patch: { ...patch, [field]: value, [field + "_key"]: rateKey(value) } };
}

export function publicRateRows(records, day) {
  return records.map(row => validateRate(row.live, day).value).filter(Boolean);
}
