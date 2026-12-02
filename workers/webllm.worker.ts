/// <reference lib="webworker" />
/**
 * Runs WebLLM inference off the main thread so model loading and token
 * generation never block the UI. Model weights are cached by WebLLM in the
 * browser's Cache Storage after the first download.
 */
import { WebWorkerMLCEngineHandler } from "@mlc-ai/web-llm";

const handler = new WebWorkerMLCEngineHandler();

self.onmessage = (message: MessageEvent) => {
  handler.onmessage(message);
};
