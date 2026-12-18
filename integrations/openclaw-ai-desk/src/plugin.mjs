import { createQueueClient, WorkerError } from "./transport.mjs";
import { createQueueWorker } from "./worker.mjs";
import { CHANNEL_ID, assertOpenClawSdk, createOpenClawReplyRunner } from "./sdk-adapter.mjs";

export function createAiDeskPlugin({ sdk,
  env = process.env, fetchImpl = globalThis.fetch } = {}) {
  assertOpenClawSdk(sdk);
  let storedRuntime;
  const workers = new Map();
  const resolveAccount = (cfg) => {
    const config = cfg?.channels?.[CHANNEL_ID] ?? {};
    return { accountId: "default", enabled: config.enabled === true,
      endpoint: config.endpoint, workerId: config.workerId, agentId: config.agentId,
      dmPolicy: "open", allowFrom: ["*"] };
  };
  const plugin = sdk.createChatChannelPlugin({
    base: sdk.createChannelPluginBase({
      id: CHANNEL_ID,
      // This is an external channel, so the host's bundled catalog has no
      // display metadata to fill in for us.
      meta: {
        label: "iSmile AI Desk",
        selectionLabel: "iSmile AI Desk (website)",
        docsPath: "https://github.com/isa0070-hub/ice-smile-homepage/blob/codex/ai-assistant-intake-20261214/integrations/openclaw-ai-desk/README.md",
        docsLabel: "AI Desk setup",
        blurb: "Private website repair conversations.",
      },
      config: {
        listAccountIds: () => ["default"], resolveAccount,
        inspectAccount(cfg) {
          const account = resolveAccount(cfg);
          return { enabled: account.enabled,
            configured: Boolean(account.endpoint && account.workerId && account.agentId && env.ASSISTANT_CHAT_WORKER_TOKEN),
            tokenStatus: env.ASSISTANT_CHAT_WORKER_TOKEN ? "available" : "missing" };
        },
      },
    }),
    security: { dm: { channelKey: CHANNEL_ID, resolvePolicy: (account) => account.dmPolicy,
      resolveAllowFrom: (account) => account.allowFrom, defaultPolicy: "open" } },
    // The website owns reply placement. topLevelReplyToMode is a channel key
    // lookup in this SDK, not a literal delivery mode.
  });
  plugin.capabilities = { ...plugin.capabilities, chatTypes: ["direct"] };
  plugin.gateway = {
    apiVersion: 2,
    async startAccount(ctx) {
      const account = resolveAccount(ctx.cfg);
      if (!account.enabled) return;
      if (ctx.accountId !== "default" || !ctx.scheduler?.schedule || !ctx.abortSignal) {
        throw new WorkerError("sdk_incompatible");
      }
      if (workers.has(ctx.accountId)) throw new WorkerError("worker_already_running");
      const runtime = ctx.channelRuntime ? { channel: ctx.channelRuntime } : storedRuntime;
      const runReply = createOpenClawReplyRunner({ runtime, cfg: ctx.cfg, account, sdk });
      const client = createQueueClient({ endpoint: account.endpoint, workerId: account.workerId,
        token: env.ASSISTANT_CHAT_WORKER_TOKEN,
        vercelProtectionBypass: env.ASSISTANT_CHAT_VERCEL_PROTECTION_BYPASS, fetchImpl });
      const worker = createQueueWorker({ client, runReply, signal: ctx.abortSignal,
        onState: ({ state }) => ctx.setStatus?.({ ...ctx.getStatus?.(),
          running: !ctx.abortSignal.aborted, connected: ["ready", "working", "committing", "completed"].includes(state),
          lastError: ["unavailable", "commit_uncertain", "failed", "lease_lost"].includes(state) ? state : null }),
      });
      workers.set(ctx.accountId, worker);
      let heartbeat;
      let poll;
      try {
        heartbeat = ctx.scheduler.schedule({ id: "ai-desk-heartbeat", delayMs: 0,
          everyMs: 30000, run: () => worker.heartbeat() });
        poll = ctx.scheduler.schedule({ id: "ai-desk-claim", delayMs: 0,
          everyMs: 2000, run: () => worker.tick() });
        await new Promise((resolve) => {
          if (ctx.abortSignal.aborted) resolve();
          else ctx.abortSignal.addEventListener("abort", resolve, { once: true });
        });
      } finally {
        heartbeat?.cancel(); poll?.cancel();
        await worker.stop();
        workers.delete(ctx.accountId);
      }
    },
    async stopAccount(ctx) { await workers.get(ctx.accountId)?.stop(); },
  };
  return sdk.defineChannelPluginEntry({
    id: CHANNEL_ID, name: "iSmile AI Desk",
    description: "Outbound-only queue channel. A real OpenClaw host must be compatibility-tested before activation.",
    plugin, setRuntime: (runtime) => { storedRuntime = runtime; },
  });
}
