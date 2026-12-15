import {
  createChannelPluginBase,
  createChatChannelPlugin,
  defineChannelPluginEntry,
} from "openclaw/plugin-sdk/channel-core";
import { defineStableChannelIngressIdentity } from "openclaw/plugin-sdk/channel-ingress-runtime";
import { isReplyPayloadTerminalContent } from "openclaw/plugin-sdk/reply-payload";
import { createAiDeskPlugin } from "./src/plugin.mjs";

// Loading the entry requires the host SDK. Loading transport/worker modules does
// not load OpenClaw, start a worker, read mail, or contact the website.
// The host's validator/loader expects a synchronous entry. Native ESM top-level
// await can import in Node while failing the host's plugin compilation path.
export default createAiDeskPlugin({ sdk: {
  createChannelPluginBase,
  createChatChannelPlugin,
  defineChannelPluginEntry,
  defineStableChannelIngressIdentity,
  isReplyPayloadTerminalContent,
} });
