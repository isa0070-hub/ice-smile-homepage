import { createAiDeskPlugin } from "./src/plugin.mjs";

// Loading the entry requires the host SDK. Loading transport/worker modules does
// not load OpenClaw, start a worker, read mail, or contact the website.
export default await createAiDeskPlugin();
