import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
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
    isReplyPayloadTerminalContent: (value) => !value.isReasoning && !value.isCommentary && !value.isStatusNotice,
    // These are the public entry names returned by the published 2026.12.12 SDK.
    defineChannelPluginEntry: ({ plugin, setRuntime, ...value }) => ({
      ...value, channelPlugin: plugin, setChannelRuntime: setRuntime,
    }),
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
        await plan.delivery.deliver({ text: "Internal reasoning", isReasoning: true }, { kind: "final" });
        await plan.delivery.deliver({ text: "Internal commentary", isCommentary: true }, { kind: "final" });
        await plan.delivery.deliver({ text: "Internal status", isStatusNotice: true }, { kind: "final" });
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
  const entry = createAiDeskPlugin({ sdk, env: {}, fetchImpl: async () => { requests += 1; } });
  await entry.channelPlugin.gateway.startAccount({ cfg: cfg(), accountId: "default", scheduler: { schedule: () => { schedules += 1; } } });
  assert.equal(requests, 0);
  assert.equal(schedules, 0);
  assert.equal(entry.channelPlugin.config.inspectAccount(cfg()).tokenStatus, "missing");
  assert.equal(entry.channelPlugin.meta.label, "iSmile AI Desk");
  assert.equal(entry.channelPlugin.threading, undefined);
});

test("channel registration schedules heartbeat and polling only after SDK and agent checks", async () => {
  const { sdk, runtime } = fixtures();
  const config = { ...cfg(), channels: { [CHANNEL_ID]: { enabled: true,
    endpoint: "https://example.com/api/assistant-chat/worker", workerId: "test-worker", agentId: account.agentId } } };
  const scheduled = [];
  const controller = new AbortController();
  const entry = createAiDeskPlugin({ sdk,
    env: { ASSISTANT_CHAT_WORKER_TOKEN: "a".repeat(64) },
    fetchImpl: async () => { throw new Error("Not invoked in this registration test"); } });
  entry.setChannelRuntime(runtime);
  const running = entry.channelPlugin.gateway.startAccount({ cfg: config, accountId: "default", abortSignal: controller.signal,
    scheduler: { schedule: (value) => { scheduled.push(value); return { cancel() {} }; } } });
  assert.deepEqual(scheduled.map((item) => item.everyMs), [30000, 2000]);
  controller.abort();
  await running;
});

// The host SDK remains an operator-provided dependency. Set this to an isolated
// openclaw@2026.12.12/package.json to run the released helper/registration gate.
// This test uses no Gateway, auth store, model call, customer endpoint, or service.
const sdkTestPackage = process.env.OPENCLAW_SDK_TEST_PACKAGE;
test("published 2026.12.12 SDK registers the external channel and preserves isolated public contexts", {
  skip: !sdkTestPackage,
}, async () => {
  const req = createRequire(sdkTestPackage);
  assert.equal(req("./package.json").version, "2026.12.12");
  const readSdk = (subpath) => import(pathToFileURL(req.resolve(`openclaw/plugin-sdk/${subpath}`)).href);
  const [core, ingress, reply, routing, context] = await Promise.all([
    readSdk("channel-core"), readSdk("channel-ingress-runtime"), readSdk("reply-payload"),
    readSdk("routing"), readSdk("channel-inbound"),
  ]);
  const sdk = { ...core, ...ingress, ...reply };
  let requests = 0;
  const entry = createAiDeskPlugin({ sdk, env: {},
    fetchImpl: async () => { requests += 1; throw new Error("Network is not part of this test"); } });
  const registered = [];
  entry.register({ registrationMode: "full", runtime: {}, registerChannel: (value) => registered.push(value) });
  assert.equal(registered.length, 1);
  assert.equal(registered[0].plugin, entry.channelPlugin);
  for (const key of ["id", "label", "selectionLabel", "docsPath", "blurb"]) {
    assert.equal(typeof entry.channelPlugin.meta[key], "string");
    assert.ok(entry.channelPlugin.meta[key].length > 0);
  }
  assert.equal(entry.channelPlugin.threading, undefined);
  await entry.channelPlugin.gateway.startAccount({ cfg: {}, accountId: "default" });
  assert.equal(requests, 0);

  // Run the released pure route/ingress/context/reply helpers, keeping the
  // inference dispatcher replaced by the in-memory final-text fixture.
  const fixture = fixtures();
  const finalized = [];
  fixture.runtime.channel.routing.resolveAgentRoute = routing.resolveAgentRoute;
  const admissions = [];
  fixture.runtime.channel.inbound.ingress.resolve = async (input) => {
    const value = await ingress.resolveChannelMessageIngress(input);
    admissions.push(value);
    return value;
  };
  fixture.runtime.channel.inbound.buildContext = (input) => {
    const value = context.buildChannelInboundEventContext(input);
    finalized.push(value);
    return value;
  };
  const current = { agents: { defaults: cfg().agents.defaults, entries: {
    [account.agentId]: { workspace: "/tmp/openclaw-public-workspace", tools: { deny: ["*"] },
      memory: { search: { enabled: false, rememberAcrossConversations: false } } },
  } } };
  const runner = createOpenClawReplyRunner({ runtime: fixture.runtime, sdk, cfg: current, account });
  const signal = new AbortController().signal;
  assert.equal(await runner(job(), { signal }), "Final public answer");
  assert.equal(await runner(job("session-2"), { signal }), "Final public answer");
  assert.equal(admissions[0].senderAccess.allowed, true);
  assert.equal(admissions[0].commandAccess.authorized, false);
  assert.notEqual(finalized[0].SessionKey, finalized[1].SessionKey);
  assert.equal(finalized[0].AgentId, account.agentId);
  assert.equal(finalized[0].CommandAuthorized, false);
  assert.equal(finalized[0].BodyForCommands, "");
  assert.equal(finalized[0].ChatType, "direct");
  assert.equal(finalized[0].To, "session-1");
  assert.equal(finalized[0].OriginatingTo, "session-1");
  assert.equal(finalized[0].ReplyToId, "message-1");
  assert.ok(finalized[0].BodyForAgent.includes(job().policy.instructions[0]));
});
