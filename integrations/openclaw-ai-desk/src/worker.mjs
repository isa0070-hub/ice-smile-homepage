import { WorkerError, validateAnswer } from "./transport.mjs";

export function abortableDelay(milliseconds, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new WorkerError("stopped"));
    const abort = () => { clearTimeout(timer); reject(new WorkerError("stopped")); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", abort); resolve(); }, milliseconds);
    signal?.addEventListener("abort", abort, { once: true });
  });
}

function awaitUnlessAborted(work, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new WorkerError("stopped"));
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve(work).then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

/** Scheduling is owned by the OpenClaw account. This object starts no timers or sockets on import. */
export function createQueueWorker({ client, runReply, signal, now = Date.now,
  delay = abortableDelay, idlePollMs = 15000, activePollMs = 2000,
  generationTimeoutMs = 120000, onState = () => {} }) {
  const lifetime = new AbortController();
  const stopFromOwner = () => lifetime.abort();
  signal?.addEventListener("abort", stopFromOwner, { once: true });
  if (signal?.aborted) lifetime.abort();
  let active = null;
  let running = null;
  let heartbeatRunning = null;
  let nextPollAt = 0;
  let suspended = false;
  const completedAnswers = new Map();
  const publish = (state) => {
    try { onState(Object.freeze({ state, active: Boolean(active) })); }
    catch { /* Status rendering cannot change job custody or publication. */ }
  };
  const remember = (id, text) => {
    completedAnswers.set(id, text);
    if (completedAnswers.size > 100) completedAnswers.delete(completedAnswers.keys().next().value);
  };

  async function heartbeat() {
    if (lifetime.signal.aborted || suspended) return;
    if (heartbeatRunning) return heartbeatRunning;
    const heartbeatOwner = active;
    heartbeatRunning = (async () => {
      try {
        await client.heartbeat(heartbeatOwner?.job, { signal: lifetime.signal });
        if (!lifetime.signal.aborted) publish(active ? active.stage : "ready");
      } catch (error) {
        if (error?.code === "worker_unauthorized") { suspended = true; lifetime.abort(); }
        if (error?.code === "lease_lost" && heartbeatOwner !== active) return;
        if (error?.code === "lease_lost" && active) {
          active.leaseLost = true;
          active.controller.abort();
        }
        publish("unavailable");
      } finally { heartbeatRunning = null; }
    })();
    return heartbeatRunning;
  }

  async function completeExactlyThisAnswer(job, text, jobSignal) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (jobSignal.aborted) throw new WorkerError("stopped");
      try { return await client.complete(job, text, { signal: jobSignal }); }
      catch (error) {
        if (!error?.retryable || attempt === 2) throw error;
        await delay(1000 * (attempt + 1), jobSignal);
      }
    }
  }

  async function processNext() {
    let job;
    try { job = await client.claim({ signal: lifetime.signal }); }
    catch (error) {
      if (error?.code === "worker_unauthorized") suspended = true;
      nextPollAt = now() + idlePollMs;
      publish("unavailable");
      return;
    }
    if (!job) { nextPollAt = now() + idlePollMs; return; }
    if (lifetime.signal.aborted) return; // The server retains custody until its lease expires.
    const controller = new AbortController();
    const cancel = () => controller.abort();
    lifetime.signal.addEventListener("abort", cancel, { once: true });
    active = { job, controller, stage: "working" };
    publish("working");
    let timedOut = false;
    let committing = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, generationTimeoutMs);
    try {
      // A repeated claim in this process can reconcile an already generated answer without another model call.
      const text = completedAnswers.get(job.id) ?? validateAnswer(await awaitUnlessAborted(
        runReply(job, { signal: controller.signal }), controller.signal,
      ));
      if (controller.signal.aborted) throw new WorkerError(timedOut ? "timeout" : "stopped");
      clearTimeout(timer);
      remember(job.id, text);
      committing = true;
      active.stage = "committing";
      await completeExactlyThisAnswer(job, text, controller.signal);
      publish("completed");
    } catch (error) {
      if (error?.code === "worker_unauthorized") { suspended = true; lifetime.abort(); }
      if (committing) {
        // Never turn an uncertain successful commit into failure, regenerate, or send changed content.
        publish(error?.code === "lease_lost" ? "lease_lost" : "commit_uncertain");
      } else if (!lifetime.signal.aborted && !active?.leaseLost && error?.code !== "lease_lost") {
        const code = timedOut ? "timeout" : error?.code === "invalid_answer" ? "invalid_answer"
          : ["sdk_unavailable", "sdk_incompatible", "unsafe_agent_config"].includes(error?.code)
            ? "adapter_unavailable" : "generation_failed";
        try { await client.fail(job, code, { signal: lifetime.signal }); }
        catch { /* One bounded report only. The durable server queue owns recovery. */ }
        publish("failed");
      }
    } finally {
      clearTimeout(timer);
      lifetime.signal.removeEventListener("abort", cancel);
      active = null;
      nextPollAt = now() + activePollMs;
    }
  }

  async function tick() {
    if (lifetime.signal.aborted || suspended || now() < nextPollAt) return;
    if (running) return running;
    running = processNext().finally(() => { running = null; });
    return running;
  }

  return Object.freeze({
    tick, heartbeat,
    snapshot: () => Object.freeze({ active: Boolean(active), suspended, stopped: lifetime.signal.aborted }),
    async stop() {
      lifetime.abort();
      signal?.removeEventListener("abort", stopFromOwner);
      await Promise.allSettled([running, heartbeatRunning].filter(Boolean));
      completedAnswers.clear();
    },
  });
}
