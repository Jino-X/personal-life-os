/**
 * News sources. Google News RSS gives consistent English *and* Tamil topic
 * feeds for India; publisher feeds add thumbnails and depth. Add or remove
 * entries freely — each article keeps its original source attribution.
 */
export type FeedConfig = {
  url: string;
  feed: "general" | "ai";
  category: "india" | "world" | "technology" | "business" | "science" | "ai";
  language: "en" | "ta";
  /** Overrides the source name (publisher feeds). Google News items carry their own. */
  source?: string;
  limit?: number;
};

const gn = (topic: string, lang: "en" | "ta") =>
  `https://news.google.com/rss/headlines/section/topic/${topic}?${lang === "ta" ? "hl=ta&gl=IN&ceid=IN:ta" : "hl=en-IN&gl=IN&ceid=IN:en"}`;
const gnSearch = (q: string, lang: "en" | "ta") =>
  `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&${lang === "ta" ? "hl=ta&gl=IN&ceid=IN:ta" : "hl=en-IN&gl=IN&ceid=IN:en"}`;

export const FEEDS: FeedConfig[] = [
  // ---------------------------------------------------------- English news
  { url: gn("NATION", "en"), feed: "general", category: "india", language: "en", limit: 30 },
  { url: "https://www.thehindu.com/news/national/feeder/default.rss", feed: "general", category: "india", language: "en", source: "The Hindu", limit: 20 },
  { url: gn("WORLD", "en"), feed: "general", category: "world", language: "en", limit: 25 },
  { url: "https://feeds.bbci.co.uk/news/world/rss.xml", feed: "general", category: "world", language: "en", source: "BBC News", limit: 20 },
  { url: gn("TECHNOLOGY", "en"), feed: "general", category: "technology", language: "en", limit: 25 },
  { url: "https://feeds.bbci.co.uk/news/technology/rss.xml", feed: "general", category: "technology", language: "en", source: "BBC News", limit: 15 },
  { url: gn("BUSINESS", "en"), feed: "general", category: "business", language: "en", limit: 25 },
  { url: "https://www.thehindu.com/business/feeder/default.rss", feed: "general", category: "business", language: "en", source: "The Hindu", limit: 15 },
  { url: gn("SCIENCE", "en"), feed: "general", category: "science", language: "en", limit: 20 },
  { url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", feed: "general", category: "science", language: "en", source: "BBC News", limit: 15 },

  // ------------------------------------------------------------ Tamil news
  { url: gn("NATION", "ta"), feed: "general", category: "india", language: "ta", limit: 30 },
  { url: "https://feeds.bbci.co.uk/tamil/rss.xml", feed: "general", category: "india", language: "ta", source: "BBC தமிழ்", limit: 25 },
  { url: gn("WORLD", "ta"), feed: "general", category: "world", language: "ta", limit: 25 },
  { url: gn("TECHNOLOGY", "ta"), feed: "general", category: "technology", language: "ta", limit: 25 },
  { url: gn("BUSINESS", "ta"), feed: "general", category: "business", language: "ta", limit: 25 },
  { url: gn("SCIENCE", "ta"), feed: "general", category: "science", language: "ta", limit: 20 },

  // --------------------------------------------------------------- AI news
  { url: "https://openai.com/news/rss.xml", feed: "ai", category: "ai", language: "en", source: "OpenAI", limit: 15 },
  { url: "https://deepmind.google/blog/rss.xml", feed: "ai", category: "ai", language: "en", source: "Google DeepMind", limit: 15 },
  { url: "https://blog.google/technology/ai/rss/", feed: "ai", category: "ai", language: "en", source: "Google AI", limit: 15 },
  { url: "https://blogs.microsoft.com/ai/feed/", feed: "ai", category: "ai", language: "en", source: "Microsoft AI", limit: 15 },
  { url: "https://huggingface.co/blog/feed.xml", feed: "ai", category: "ai", language: "en", source: "Hugging Face", limit: 15 },
  { url: "https://techcrunch.com/category/artificial-intelligence/feed/", feed: "ai", category: "ai", language: "en", source: "TechCrunch", limit: 20 },
  { url: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", feed: "ai", category: "ai", language: "en", source: "The Verge", limit: 20 },
  { url: "https://www.technologyreview.com/topic/artificial-intelligence/feed", feed: "ai", category: "ai", language: "en", source: "MIT Technology Review", limit: 10 },
  { url: "https://rss.arxiv.org/rss/cs.CL", feed: "ai", category: "ai", language: "en", source: "arXiv (cs.CL)", limit: 10 },
  { url: gnSearch('Anthropic OR "Claude AI"', "en"), feed: "ai", category: "ai", language: "en", limit: 15 },
  { url: gnSearch('"Meta AI" OR Llama model', "en"), feed: "ai", category: "ai", language: "en", limit: 15 },
  { url: gnSearch('"open-source" LLM OR "open weights" model', "en"), feed: "ai", category: "ai", language: "en", limit: 15 },
  { url: gnSearch("AI OR செயற்கை நுண்ணறிவு OR ChatGPT", "ta"), feed: "ai", category: "ai", language: "ta", limit: 30 },
];

export const AI_TOPIC_RULES: Array<[string, RegExp]> = [
  ["openai", /openai|chatgpt|\bgpt-?\d|\bsora\b|sam altman|\bo\d(-mini|-pro)?\b/i],
  ["google", /deepmind|gemini|google ai|\bgemma\b|alphafold|\bveo\b|notebooklm/i],
  ["anthropic", /anthropic|\bclaude\b/i],
  ["meta", /meta ai|\bllama\b|\bmeta\b/i],
  ["microsoft", /microsoft|copilot|azure ai|\bphi-\d/i],
  ["open_source", /open[- ]source|open[- ]weights?|hugging ?face|mistral|\bqwen|deepseek|\bllama\b|\bgemma\b|ollama/i],
  ["research", /research|paper|arxiv|study|benchmark|researchers|dataset|breakthrough|ஆய்வு/i],
  ["releases", /release[sd]?\b|launch(es|ed)?|unveil|introduc|announc|new model|model card|\bv\d(\.\d)?\b|அறிமுக/i],
  ["tools", /launch|app\b|tool|feature|plugin|agent|assistant|product|rolls? out|available (now|today)/i],
  ["devtools", /\bsdk\b|\bapi\b|developer|coding|\bcode\b|github|\bide\b|framework|\bcli\b/i],
];
