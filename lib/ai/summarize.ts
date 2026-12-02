"use client";

import { generateText } from "@/lib/ai/webllm";

const STOPWORDS = new Set(
  "a an and are as at be but by for from has have he her his i in is it its of on or our she that the their them they this to was we were will with you your not can also more than into about over after before".split(
    " ",
  ),
);

/**
 * Extractive summary (no model needed): scores sentences by word frequency
 * and position and keeps the best few in original order. Works for English
 * and Tamil text alike since it only relies on word boundaries.
 */
export function extractiveSummary(text: string, maxSentences = 3): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const sentences = clean.match(/[^.!?।]+[.!?।]+|[^.!?।]+$/g)?.map((s) => s.trim()).filter((s) => s.length > 20) ?? [clean];
  if (sentences.length <= maxSentences) return sentences.join(" ");

  const freq = new Map<string, number>();
  for (const word of clean.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (word.length < 3 || STOPWORDS.has(word)) continue;
    freq.set(word, (freq.get(word) ?? 0) + 1);
  }
  const scored = sentences.map((sentence, index) => {
    const words = sentence.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const score = words.reduce((sum, w) => sum + (freq.get(w) ?? 0), 0) / Math.max(words.length, 1);
    const positionBoost = index === 0 ? 1.4 : index < 3 ? 1.1 : 1;
    return { sentence, index, score: score * positionBoost };
  });
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSentences)
    .sort((a, b) => a.index - b.index)
    .map((s) => s.sentence)
    .join(" ");
}

/** Summarises with on-device WebLLM when available, otherwise extractively. */
export async function summarize(
  text: string,
  options: { useAi: boolean; modelId: string; ensureModel: () => Promise<boolean>; language?: "en" | "ta"; signal?: AbortSignal },
): Promise<{ summary: string; model: string }> {
  const input = text.slice(0, 6000);
  if (options.useAi && (await options.ensureModel())) {
    try {
      const summary = await generateText({
        modelId: options.modelId,
        system:
          options.language === "ta"
            ? "நீங்கள் உரைகளை சுருக்கமாக தமிழில் சுருக்கும் உதவியாளர். 2–3 வாக்கியங்களில் முக்கிய கருத்துகளை மட்டும் எழுதுங்கள்."
            : "You write faithful, concise summaries. Use 2–3 sentences, plain language, no preamble, and never invent facts.",
        user: input,
        maxTokens: 180,
        signal: options.signal,
      });
      if (summary) return { summary, model: options.modelId };
    } catch (error) {
      if ((error as Error).name === "AbortError") throw error;
    }
  }
  return { summary: extractiveSummary(input), model: "extractive" };
}
