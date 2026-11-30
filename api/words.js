import { generateTopicWords } from "./_lib/words.js";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const cache = new Map();

export default async function handler(req, res) {
  const url = new URL(req.url, "http://localhost");
  const topic = (req.query?.topic || url.searchParams.get("topic") || "").trim();
  const easy = parseInt(req.query?.easy || url.searchParams.get("easy") || "0", 10);
  const medium = parseInt(req.query?.medium || url.searchParams.get("medium") || "0", 10);
  const hard = parseInt(req.query?.hard || url.searchParams.get("hard") || "0", 10);
  const tricky = parseInt(req.query?.tricky || url.searchParams.get("tricky") || "0", 10);
  const ageCategory = (req.query?.ageCategory || url.searchParams.get("ageCategory") || "").trim();
  const excludeParam = (req.query?.exclude || url.searchParams.get("exclude") || "").trim();
  const exclude = excludeParam ? excludeParam.split(",").map((w) => w.trim().toUpperCase()).filter(Boolean) : [];

  if (!topic) {
    res.status(400).json({ error: "Missing topic" });
    return;
  }

  const difficultyCounts = (easy || medium || hard || tricky) ? { easy, medium, hard, tricky } : null;
  const totalCount = difficultyCounts ? (easy + medium + hard + tricky) : 16;
  const key = `${topic.toLowerCase()}:${easy}_${medium}_${hard}_${tricky}:${ageCategory}:${exclude.sort().join(",")}`;
  const isNoCache = req.query?.nocache === "1" || url.searchParams.get("nocache") === "1" || exclude.length > 0;
  const cached = isNoCache ? null : cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    res.status(200).json({ words: cached.words, cached: true });
    return;
  }

  try {
    const result = await generateTopicWords(topic, { count: totalCount, difficultyCounts, ageCategory, exclude });
    const payload = Array.isArray(result)
      ? { words: result, fact: "" }
      : { words: result.words || [], fact: result.fact || "" };
    cache.set(key, { ...payload, at: Date.now() });
    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    res.status(200).json(payload);
  } catch (err) {
    res.status(502).json({ error: err.message || "Failed to generate words" });
  }
}
