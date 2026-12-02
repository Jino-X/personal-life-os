import { XMLParser } from "./deps.ts";

export type FeedItem = {
  title: string;
  url: string;
  description: string | null;
  imageUrl: string | null;
  publishedAt: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
};

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  parseTagValue: false,
  trimValues: true,
  processEntities: true,
  htmlEntities: true,
});

type Node = Record<string, unknown> | string | undefined;

function text(node: unknown): string {
  if (node === undefined || node === null) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return text(node[0]);
  const obj = node as Record<string, unknown>;
  return text(obj["#text"] ?? obj["__cdata"] ?? "");
}

function list<T>(value: T | T[] | undefined): T[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };

export function stripHtml(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

function firstImage(html: string): string | null {
  const m = /<img[^>]+src=["']([^"']+)["']/i.exec(html);
  return m ? m[1] : null;
}

function linkOf(item: Record<string, unknown>): string {
  const link = item.link;
  if (typeof link === "string") return link;
  for (const l of list(link as Node | Node[])) {
    if (typeof l === "string") return l;
    if (l && typeof l === "object") {
      const rel = (l as Record<string, string>)["@_rel"];
      const href = (l as Record<string, string>)["@_href"] ?? text(l);
      if (href && (!rel || rel === "alternate")) return href;
    }
  }
  return text(item.guid);
}

function imageOf(item: Record<string, unknown>, html: string): string | null {
  for (const key of ["media:content", "media:thumbnail", "enclosure"]) {
    for (const m of list(item[key] as Record<string, string> | Record<string, string>[] | undefined)) {
      const url = m?.["@_url"];
      const type = m?.["@_type"] ?? m?.["@_medium"] ?? "image";
      if (url && /image/i.test(type)) return url;
    }
  }
  const group = item["media:group"] as Record<string, unknown> | undefined;
  if (group) {
    const thumb = list(group["media:thumbnail"] as Record<string, string> | Record<string, string>[] | undefined)[0];
    if (thumb?.["@_url"]) return thumb["@_url"];
  }
  return firstImage(html);
}

/** Parses RSS 2.0, RDF/RSS 1.0 and Atom into a common shape. */
export function parseFeed(xml: string): FeedItem[] {
  const doc = parser.parse(xml) as Record<string, Record<string, unknown>>;
  const items: Record<string, unknown>[] = [
    ...list((doc.rss?.channel as Record<string, unknown> | undefined)?.item as Record<string, unknown>[]),
    ...list(doc["rdf:RDF"]?.item as Record<string, unknown>[]),
    ...list(doc.feed?.entry as Record<string, unknown>[]),
  ];
  return items.map((item) => {
    const html = text(item["content:encoded"] ?? item.description ?? item.summary ?? item.content);
    const source = item.source as Record<string, string> | string | undefined;
    return {
      title: stripHtml(text(item.title)),
      url: linkOf(item).trim(),
      description: stripHtml(html) || null,
      imageUrl: imageOf(item, html),
      publishedAt: text(item.pubDate ?? item.published ?? item.updated ?? item["dc:date"]) || null,
      sourceName: source ? text(source) || null : null,
      sourceUrl: source && typeof source === "object" ? (source["@_url"] ?? null) : null,
    };
  });
}
