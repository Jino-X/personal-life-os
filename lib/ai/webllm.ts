"use client";

import type { ChatCompletionMessageParam, InitProgressReport, MLCEngineInterface } from "@mlc-ai/web-llm";

/**
 * On-device LLM (WebLLM + WebGPU). Nothing is sent to a server: prompts,
 * bill text and voice commands are processed locally in a Web Worker.
 */

export const AI_MODELS = [
  { id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC", label: "Qwen 2.5 · 1.5B", note: "Recommended · ~1.6 GB", sizeMB: 1630 },
  { id: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC", label: "Qwen 2.5 · 0.5B", note: "Fastest · ~0.9 GB", sizeMB: 945 },
  { id: "Llama-3.2-1B-Instruct-q4f16_1-MLC", label: "Llama 3.2 · 1B", note: "Balanced · ~0.9 GB", sizeMB: 880 },
  { id: "Qwen2.5-3B-Instruct-q4f16_1-MLC", label: "Qwen 2.5 · 3B", note: "Most accurate · ~2.5 GB", sizeMB: 2505 },
] as const;

export type AiModelId = (typeof AI_MODELS)[number]["id"];
export const DEFAULT_MODEL: AiModelId = AI_MODELS[0].id;

export function isKnownModel(id: string | null | undefined): id is AiModelId {
  return AI_MODELS.some((m) => m.id === id);
}

export type WebGpuSupport = { supported: boolean; reason?: string };

let supportPromise: Promise<WebGpuSupport> | null = null;

export function checkWebGpu(): Promise<WebGpuSupport> {
  supportPromise ??= (async () => {
    if (typeof navigator === "undefined") return { supported: false, reason: "Not running in a browser." };
    const gpu = (navigator as Navigator & NavigatorGPU).gpu;
    if (!gpu) return { supported: false, reason: "This browser doesn't support WebGPU yet." };
    try {
      const adapter = await gpu.requestAdapter({ powerPreference: "high-performance" });
      if (!adapter) return { supported: false, reason: "No compatible GPU adapter was found." };
      return { supported: true };
    } catch (error) {
      return { supported: false, reason: (error as Error).message || "WebGPU is unavailable." };
    }
  })();
  return supportPromise;
}

let engine: MLCEngineInterface | null = null;
let engineModel: string | null = null;
let pending: Promise<MLCEngineInterface> | null = null;
let worker: Worker | null = null;

export async function loadEngine(
  modelId: string,
  onProgress?: (report: InitProgressReport) => void,
): Promise<MLCEngineInterface> {
  if (engine && engineModel === modelId) return engine;
  if (pending) {
    await pending.catch(() => undefined);
    if (engine && engineModel === modelId) return engine;
  }

  pending = (async () => {
    const support = await checkWebGpu();
    if (!support.supported) throw new Error(support.reason);
    const webllm = await import("@mlc-ai/web-llm");
    if (engine) {
      engine.setInitProgressCallback(onProgress ?? (() => undefined));
      await engine.reload(modelId);
    } else {
      worker = new Worker(new URL("../../workers/webllm.worker.ts", import.meta.url), { type: "module" });
      engine = await webllm.CreateWebWorkerMLCEngine(worker, modelId, { initProgressCallback: onProgress });
    }
    engineModel = modelId;
    return engine;
  })();

  try {
    return await pending;
  } finally {
    pending = null;
  }
}

export function loadedModel(): string | null {
  return engineModel;
}

export async function unloadEngine(): Promise<void> {
  await engine?.unload().catch(() => undefined);
  worker?.terminate();
  engine = null;
  engineModel = null;
  worker = null;
}

export function interrupt(): void {
  engine?.interruptGenerate();
}

/** Runs a chat completion that must return a JSON object matching `schema`. */
export async function generateJson(options: {
  modelId: string;
  system: string;
  user: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
  signal?: AbortSignal;
}): Promise<unknown> {
  const llm = await loadEngine(options.modelId);
  const onAbort = () => llm.interruptGenerate();
  options.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: options.system },
      { role: "user", content: options.user },
    ];
    const reply = await llm.chat.completions.create({
      messages,
      temperature: 0,
      max_tokens: options.maxTokens ?? 400,
      response_format: { type: "json_object", schema: JSON.stringify(options.schema) },
    });
    if (options.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    const content = reply.choices[0]?.message?.content ?? "";
    return JSON.parse(content);
  } finally {
    options.signal?.removeEventListener("abort", onAbort);
  }
}

/** Free-form generation (summaries). */
export async function generateText(options: {
  modelId: string;
  system: string;
  user: string;
  maxTokens?: number;
  signal?: AbortSignal;
}): Promise<string> {
  const llm = await loadEngine(options.modelId);
  const onAbort = () => llm.interruptGenerate();
  options.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const reply = await llm.chat.completions.create({
      messages: [
        { role: "system", content: options.system },
        { role: "user", content: options.user },
      ],
      temperature: 0.3,
      max_tokens: options.maxTokens ?? 220,
    });
    return (reply.choices[0]?.message?.content ?? "").trim();
  } finally {
    options.signal?.removeEventListener("abort", onAbort);
  }
}
