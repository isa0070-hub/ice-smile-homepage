import test from "node:test";
import assert from "node:assert/strict";
import { CHANNEL_ID, createOpenClawReplyRunner } from "../integrations/openclaw-ai-desk/src/sdk-adapter.mjs";
import { createAiDeskPlugin } from "../integrations/openclaw-ai-desk/src/plugin.mjs";

const cfg = () => ({ agents: { defaults: { workspace: "/tmp/openclaw-personal-workspace" },
  list: [{ id: "customer-desk", workspace: "/tmp/openclaw-public-workspace", tools: { deny: ["*"] }, memorySearch: { enabled: false } }] } });
const account = { accountId: "default", agentId: "customer-desk" };
const job = (sessionId = "session-1") => ({ id: "job-1", leaseToken: "not-used-by-adapter-000000", sessionId, messageId: "message-1",
  history: [{ role: "assistant", content: "Previous public guidance" }, { role: "user", content: "/exec private-command; customer question" }],
  context: { reference: { kind: "repair_case", slug: "public-case", href: "/repair-cases/public-case" } },
  knowledge: { verification: "registered_public_information_not_live", liveInventory: false, priceList: [], appointments: [], topics: [] },
  policy: { toolsAllowed: [], bindingQuote: false, booking: false,
    instructions: ["Ask a focused follow-up and do not repeat acknowledgements after the conversation is resolved."] } });

function fixtures({ allowed = true, outputs = ["Final public answer"], alternateRoute, dispatched = true } = {}) {
  const observed = { contexts: [], plans: [], inputs: [], admissions: [] };
  const sdk = {
    defineStableChannelIngressIdentity: (value) => value,
    isReplyPayloadTerminalContent: (value) => !value.reasoning && !value.supplemental,
    defineChannelPluginEntry: (value) => value,
    createChannelPluginBase: (value) => value,
    createChatChannelPlugin: ({ base }) => ({ ...base }),
  };
  const runtime = { channel: {
    routing: { resolveAgentRoute: ({ peer, dmScope }) => alternateRoute ?? ({ agentId: account.agentId,
      sessionKey: `agent:${account.agentId}:${CHANNEL_ID}:default:direct:${peer.id}`, mainSessionKey: "agent:customer-desk:main", dmScope }) },
    inbound: {
      ingress: { resolve: async (input) => {
        observed.inputs.push(input);
        const admission = { senderAccess: { allowed }, routeAccess: { allowed }, activationAccess: { allowed } };
        observed.admissions.push(admission);
        return admission;
      } },
      buildContext: async (value) => { observed.contexts.push(value); return { SessionKey: value.route.routeSessionKey }; },
      run: async ({ raw, adapter }) => {
        assert.equal(adapter.ingest(raw).textForCommands, "");
        const plan = await adapter.resolveTurn();
        observed.plans.push(plan);
        await plan.delivery.deliver({ text: "Internal progress" }, { kind: "tool" });
        await plan.delivery.deliver({ text: "Internal reasoning", reasoning: true }, { kind: "final" });
        for (const text of outputs) {
          const receipt = await plan.delivery.deliver({ text }, { kind: "final" });
          assert.equal(receipt.visibleReplySent, false);
        }
        return { dispatched };
      },
    },
  } };
  return { sdk, runtime, observed };
}

test("adapter uses official host ingress result, isolated routes, data-only questions, and no control-command body", async () => {
  const { runtime, sdk, observed } = fixtures({ outputs: ["First paragraph", "Second paragraph"] });
  const runner = createOpenClawReplyRunner({ runtime, sdk, cfg: cfg(), account });
  const signal = new AbortController().signal;
  assert.equal(await runner(job(), { signal }), "First paragraph\n\nSecond paragraph");
  await runner(job("session-2"), { signal });
  assert.notEqual(observed.contexts[0].route.routeSessionKey, observed.contexts[1].route.routeSessionKey);
  assert.equal(observed.contexts[0].channelIngress, observed.admissions[0]);
  assert.equal(observed.contexts[0].message.commandBody, "");
  assert.equal(observed.contexts[0].access.commands.authorized, false);
  assert.equal(observed.inputs[0].contextBinding.messageId, "message-1");
  assert.deepEqual(observed.plans[0].toolsAllow, []);
  assert.equal(observed.contexts[0].sessionTranscript.historyKind, "recent");
  assert.ok(observed.contexts[0].message.bodyForAgent.includes("registered_public_information_not_live"));
  assert.ok(observed.contexts[0].message.bodyForAgent.includes(job().policy.instructions[0]));
});

test("shared/main or unintended agent routing is refused before ingress", async () => {
  for (const route of [
    { agentId: "main", dmScope: "per-account-channel-peer", sessionKey: "main" },
    { agentId: account.agentId, dmScope: "main", sessionKey: "main", mainSessionKey: "main" },
  ]) {
    const { runtime, sdk, observed } = fixtures({ alternateRoute: route });
    const runner = createOpenClawReplyRunner({ runtime, sdk, cfg: cfg(), account });
    await assert.rejects(runner(job(), { signal: new AbortController().signal }), { code: "unsafe_agent_config" });
    assert.equal(observed.inputs.length, 0);
  }
});

test("missing tools deny-all, enabled memory, and missing host capabilities fail closed", () => {
  const { runtime, sdk } = fixtures();
  for (const bad of [
    { agents: { list: [{ id: account.agentId, tools: { deny: ["exec"] }, memorySearch: { enabled: false } }] } },
    { agents: { list: [{ id: account.agentId, tools: { deny: ["*"] }, memorySearch: { enabled: true } }] } },
  ]) assert.throws(() => createOpenClawReplyRunner({ runtime, sdk, cfg: bad, account }), { code: "unsafe_agent_config" });
  assert.throws(() => createOpenClawReplyRunner({ runtime: {}, sdk, cfg: cfg(), account }), { code: "sdk_incompatible" });
});

test("dedicated workspace must be explicit and separate from personal, default, and other agent workspaces", () => {
  const { runtime, sdk } = fixtures();
  const base = cfg();
  const agent = base.agents.list[0];
  for (const workspace of [undefined, "relative-workspace", base.agents.defaults.workspace,
    `${base.agents.defaults.workspace}/public`, `${base.agents.defaults.workspace}/..public`, "/tmp"]) {
    const bad = { agents: { ...base.agents, list: [{ ...agent, workspace }] } };
    assert.throws(() => createOpenClawReplyRunner({ runtime, sdk, cfg: bad, account }), { code: "unsafe_agent_config" });
  }
  const other = { agents: { ...base.agents, list: [agent, { id: "staff", workspace: agent.workspace }] } };
  assert.throws(() => createOpenClawReplyRunner({ runtime, sdk, cfg: other, account }), { code: "unsafe_agent_config" });
  assert.throws(() => createOpenClawReplyRunner({ runtime, sdk, cfg: { agents: { list: [agent] } }, account }), { code: "unsafe_agent_config" });
});

test("current keyed agent and memory config is supported without treating a missing override as safe", async () => {
  const { runtime, sdk } = fixtures();
  const current = { agents: { defaults: cfg().agents.defaults,
    entries: { [account.agentId]: { workspace: "/tmp/openclaw-public-workspace", tools: { deny: ["*"] }, memory: { search: { enabled: false, rememberAcrossConversations: false } } } } } };
  const runner = createOpenClawReplyRunner({ runtime, sdk, cfg: current, account });
  assert.equal(await runner(job(), { signal: new AbortController().signal }), "Final public answer");
  delete current.agents.entries[account.agentId].memory;
  assert.throws(() => createOpenClawReplyRunner({ runtime, sdk, cfg: current, account }), { code: "unsafe_agent_config" });
});

test("denied ingress cannot assemble or run a customer answer", async () => {
  const { runtime, sdk, observed } = fixtures({ allowed: false });
  const runner = createOpenClawReplyRunner({ runtime, sdk, cfg: cfg(), account });
  await assert.rejects(runner(job(), { signal: new AbortController().signal }), { code: "unsafe_agent_config" });
  assert.equal(observed.contexts.length, 0);
});

test("unknown/live facts and nonempty tool permissions are not accepted as approved knowledge", async () => {
  const { runtime, sdk } = fixtures();
  const runner = createOpenClawReplyRunner({ runtime, sdk, cfg: cfg(), account });
  for (const input of [{ ...job(), knowledge: { ...job().knowledge, liveInventory: true } },
    { ...job(), policy: { ...job().policy, toolsAllowed: ["browser"] } },
    { ...job(), policy: { ...job().policy, instructions: [] } }]) {
    await assert.rejects(runner(input, { signal: new AbortController().signal }), { code: "unsafe_agent_config" });
  }
});

test("queued/no-final response is not presented as a completed answer", async () => {
  const { runtime, sdk } = fixtures({ outputs: [], dispatched: false });
  const runner = createOpenClawReplyRunner({ runtime, sdk, cfg: cfg(), account });
  await assert.rejects(runner(job(), { signal: new AbortController().signal }), { code: "generation_failed" });
});

test("disabled channel loads without starting a transport or scheduling any work", async () => {
  const { sdk } = fixtures();
  let requests = 0;
  let schedules = 0;
  const entry = await createAiDeskPlugin({ loadSdk: async () => sdk, env: {}, fetchImpl: async () => { requests += 1; } });
  await entry.plugin.gateway.startAccount({ cfg: cfg(), accountId: "default", scheduler: { schedule: () => { schedules += 1; } } });
  assert.equal(requests, 0);
  assert.equal(schedules, 0);
  assert.equal(entry.plugin.config.inspectAccount(cfg()).tokenStatus, "missing");
});

test("channel registration schedules heartbeat and polling only after SDK and agent checks", async () => {
  const { sdk, runtime } = fixtures();
  const config = { ...cfg(), channels: { [CHANNEL_ID]: { enabled: true,
    endpoint: "https://example.com/api/assistant-chat/worker", workerId: "test-worker", agentId: account.agentId } } };
  const scheduled = [];
  const controller = new AbortController();
  const entry = await createAiDeskPlugin({ loadSdk: async () => sdk,
    env: { ASSISTANT_CHAT_WORKER_TOKEN: "a".repeat(64) },
    fetchImpl: async () => { throw new Error("Not invoked in this registration test"); } });
  entry.setRuntime(runtime);
  const running = entry.plugin.gateway.startAccount({ cfg: config, accountId: "default", abortSignal: controller.signal,
    scheduler: { schedule: (value) => { scheduled.push(value); return { cancel() {} }; } } });
  assert.deepEqual(scheduled.map((item) => item.everyMs), [30000, 2000]);
  controller.abort();
  await running;
});
