import { buildPrompt } from "./prompt.js";
import { isInappropriate } from "./blocklist.js";

const GENERIC = new Set(
  "thing things stuff people person persons type types kind kinds form forms part parts system systems process processes related various different used using make made new old first last many most some such other large small famous character characters equipment item items style styles service services supply supplies tool tools trait traits feeling feelings accessory accessories cosmetic cosmetics instrument instruments wall walls statue statues idol idols door doors gate gates arch arches shrine shrines tomb tombs rock rocks stone stones hill hills mountain mountains place places site sites building buildings tower towers cross crosses colonnade colonnades column columns pillar pillars city cities country countries capital capitals town towns village villages road roads street streets area areas zone zones land lands park parks".split(
    /\s+/,
  ),
);

function collectKeys(baseName) {
  const keys = [];
  const addKey = (value) => {
    const key = String(value || "").trim();
    if (key && !keys.includes(key)) keys.push(key);
  };

  addKey(process.env[baseName]);
  for (let i = 1; i <= 20; i++) {
    addKey(process.env[`${baseName}${i}`]);
    addKey(process.env[`${baseName}_${i}`]);
  }

  return keys;
}

const cooldowns = new Map();

function providerId(provider) {
  return `${provider.baseUrl}|${provider.model}|${provider.apiKey}`;
}

function isCoolingDown(provider) {
  const until = cooldowns.get(providerId(provider));
  return Boolean(until && until > Date.now());
}

function coolDown(provider, ms) {
  cooldowns.set(providerId(provider), Date.now() + ms);
}

function providerConfigs() {
  const timeoutMs = Number(process.env.LLM_TIMEOUT_MS || 60000);
  const providers = [];
  const seen = new Set();

  const add = (provider) => {
    if (!provider.baseUrl || !provider.apiKey || !provider.model) return;
    const key = `${provider.baseUrl}|${provider.model}|${provider.apiKey}`;
    if (seen.has(key)) return;
    seen.add(key);
    providers.push(provider);
  };

  const primaryBase = (
    process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1"
  ).replace(/\/$/, "");
  const primaryModel =
    process.env.LLM_MODEL || "llama-3.3-70b-versatile";
  const primaryName = process.env.LLM_NAME || primaryModel;
  const primaryKeys = collectKeys("LLM_API_KEY");

  primaryKeys.forEach((apiKey, index) => {
    add({
      name: `${primaryName}${primaryKeys.length > 1 ? ` #${index + 1}` : ""}`,
      baseUrl: primaryBase,
      apiKey,
      model: primaryModel,
      jsonMode: process.env.LLM_JSON_MODE !== "false",
      timeoutMs,
    });
  });

  const fallbackKeys = collectKeys("LLM_FALLBACK_API_KEY");
  const fallbackBase = (
    process.env.LLM_FALLBACK_BASE_URL ||
    (fallbackKeys.length ? "https://api.cohere.ai/compatibility/v1" : "")
  ).replace(/\/$/, "");
  const fallbackModel =
    process.env.LLM_FALLBACK_MODEL ||
    (fallbackKeys.length ? "command-a-plus-05-2026" : "");
  const fallbackName =
    process.env.LLM_FALLBACK_NAME || fallbackModel || "fallback";

  fallbackKeys.forEach((apiKey, index) => {
    add({
      name: `${fallbackName}${
        fallbackKeys.length > 1 ? ` #${index + 1}` : ""
      }`,
      baseUrl: fallbackBase,
      apiKey,
      model: fallbackModel,
      jsonMode: process.env.LLM_FALLBACK_JSON_MODE !== "false",
      timeoutMs: Number(process.env.LLM_FALLBACK_TIMEOUT_MS || timeoutMs),
    });
  });

  if (process.env.LLM_PROVIDERS) {
    try {
      const parsed = JSON.parse(process.env.LLM_PROVIDERS);
      for (const item of parsed) {
        const keys = Array.isArray(item.apiKeys)
          ? item.apiKeys
          : [item.apiKey];
        for (const apiKey of keys) {
          add({
            name: item.name || item.model || "provider",
            baseUrl: String(item.baseUrl || "").replace(/\/$/, ""),
            apiKey: apiKey || "",
            model: item.model || "",
            jsonMode: item.jsonMode !== false,
            timeoutMs: Number(item.timeoutMs || timeoutMs),
          });
        }
      }
    } catch (err) {
      console.warn(`Ignoring invalid LLM_PROVIDERS JSON: ${err.message}`);
    }
  }

  return providers;
}

// In-memory cache for word verification to prevent duplicate API lookups
const wordValidityCache = new Map();

async function isValidWordOrProperNoun(word) {
  const norm = String(word || "").toUpperCase().replace(/[^A-Z]/g, "");
  if (!norm || norm.length < 3 || norm.length > 15) return false;
  if (wordValidityCache.has(norm)) return wordValidityCache.get(norm);

  // Check against Datamuse spelling / dictionary API
  const url = `https://api.datamuse.com/words?sp=${encodeURIComponent(norm.toLowerCase())}&max=1`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (res.ok) {
      const data = await res.json();
      const match = data?.[0]?.word;
      if (match && match.toUpperCase().replace(/[^A-Z]/g, "") === norm) {
        wordValidityCache.set(norm, true);
        return true;
      }
    }
  } catch {
    // If external validation times out or network is offline, don't block
    return true;
  }

  // Also check Wikipedia / Wiktionary API for proper nouns (e.g. TAJMAHAL, EIFFEL, STONEHENGE, ANGKORWAT)
  try {
    const wikiUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(norm)}&limit=1&namespace=0&format=json`;
    const res = await fetch(wikiUrl, { signal: AbortSignal.timeout(3500) });
    if (res.ok) {
      const data = await res.json();
      const title = data?.[1]?.[0];
      // Exact match only: a substring test let fragments like PROT or HYDR
      // pass because Wikipedia returns "Proton" / "Hydrogen" for them.
      if (title && title.toUpperCase().replace(/[^A-Z]/g, "") === norm) {
        wordValidityCache.set(norm, true);
        return true;
      }
    }
  } catch {
    // Fallback
    return true;
  }

  // If both dictionary and proper noun lookups returned a different spelling or empty, reject typo (like PYYRAMID)
  wordValidityCache.set(norm, false);
  return false;
}

async function filterValidWords(words) {
  const verified = [];
  for (const w of words) {
    if (await isValidWordOrProperNoun(w)) {
      verified.push(w);
    } else {
      console.warn(`[words] Dropped misspelled or invalid word: "${w}"`);
    }
  }
  return verified;
}

function clean(raw) {
  const words = raw
    .map((word) => String(word).toUpperCase().replace(/[^A-Z]/g, ""))
    .filter((word) => word.length >= 3 && word.length <= 15)
    .filter((word) => !GENERIC.has(word.toLowerCase()))
    .filter((word) => !isInappropriate(word));
  return Array.from(new Set(words));
}

function collectStrings(value, out) {
  if (typeof value === "string") {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectStrings(item, out);
  }
}

export const VALID_SILENT_WORDS = {
  K: new Set([
    "KNACK", "KNAP", "KNAPSACK", "KNAVE", "KNEAD", "KNEE", "KNEEL", "KNELL", 
    "KNELT", "KNEW", "KNIFE", "KNIGHT", "KNIGHTHOOD", "KNIT", "KNITTING", 
    "KNOB", "KNOCK", "KNOCKOUT", "KNOLL", "KNOT", "KNOTTY", "KNOW", 
    "KNOWING", "KNOWLEDGE", "KNOWLEDGEABLE", "KNOWN", "KNUCKLE"
  ]),
  W: new Set([
    "WRACK", "WRAITH", "WRANGLE", "WRANGLER", "WRAP", "WRAPPER", "WRAPPING", 
    "WRATH", "WRATHFUL", "WREAK", "WREATH", "WREATHE", "WRECK", "WRECKAGE", 
    "WRECKER", "WREN", "WRENCH", "WREST", "WRESTLE", "WRESTLER", "WRESTLING", 
    "WRETCH", "WRETCHED", "WRIGGLE", "WRIGGLY", "WRING", "WRINGER", "WRINKLE", 
    "WRINKLY", "WRIST", "WRISTBAND", "WRISTWATCH", "WRITE", "WRITER", "WRITING", 
    "WRITTEN", "WRONG", "WRONGFUL", "WROTE", "WROUGHT", "WRUNG", "WRY", "WRYLY", 
    "SWORD", "SWORDS", "ANSWER", "ANSWERS", "TWO", "WHOLE", "WHOLESALE", 
    "WHOLESOME", "WHO", "WHOM", "WHOSE"
  ]),
  B: new Set([
    "CLIMB", "CLIMBER", "CLIMBING", "THUMB", "THUMBS", "COMB", "BOMB", 
    "BOMBER", "BOMBING", "CRUMB", "CRUMBS", "CRUMBLE", "CRUMBLY", "NUMB", 
    "NUMBNESS", "LAMB", "LAMBS", "TOMB", "TOMBS", "PLUMBER", "PLUMBING", 
    "LIMB", "LIMBS", "DUMB", "DUMBNESS", "WOMB", "WOMBS", "DEBT", "DEBTS", 
    "DEBTOR", "DOUBT", "DOUBTS", "DOUBTFUL", "SUBTLE", "SUBTLY", "SUBTLETY", 
    "APLOMB", "SUCCUMB"
  ]),
  L: new Set([
    "CALM", "CALMLY", "CALMNESS", "PALM", "PALMS", "HALF", "HALVES", "CALF", 
    "CALVES", "SALMON", "TALK", "TALKING", "WALK", "WALKING", "CHALK", 
    "YOLK", "YOLKS", "COULD", "WOULD", "SHOULD", "BALM", "BALMY", "ALMOND", 
    "ALMONDS", "FOLK", "FOLKS", "STALK", "STALKING", "PSALM", "PSALMS"
  ]),
  G: new Set([
    "GNOME", "GNOMES", "GNAT", "GNATS", "GNAW", "GNAWING", "SIGN", "SIGNS", 
    "SIGNED", "SIGNING", "DESIGN", "DESIGNS", "DESIGNER", "DESIGNING", 
    "RESIGN", "RESIGNED", "RESIGNATION", "ALIGN", "ALIGNED", "ALIGNMENT", 
    "FOREIGN", "FOREIGNER", "CAMPAIGN", "CAMPAIGNS", "REIGN", "REIGNED", 
    "ASSIGN", "ASSIGNED", "ASSIGNMENT", "BENIGN", "FEIGN", "FEIGNED", 
    "SOVEREIGN", "GNOSTIC"
  ]),
  H: new Set([
    "HONOR", "HONORS", "HONOUR", "HONEST", "HONESTY", "HONESTLY", "HOUR", 
    "HOURS", "HOURLY", "HEIR", "HEIRESS", "HEIRS", "GHOST", "GHOSTS", 
    "GHOSTLY", "RHYME", "RHYMES", "ECHO", "ECHOES", "RHYTHM", "RHYTHMS", 
    "RHYTHMIC", "SCHOOL", "SCHOOLS", "CHAOS", "CHAOTIC", "ANCHOR", "ANCHORS", 
    "VEHICLE", "VEHICLES", "CHEMIST", "CHEMISTRY", "CHEMICAL", "SCHOLAR", 
    "SCHOLARS", "STOMACH", "STOMACHS", "CHARACTER", "CHARACTERS", "ARCHITECT", 
    "MONARCH", "MONARCHS"
  ]),
  T: new Set([
    "CASTLE", "CASTLES", "WHISTLE", "WHISTLES", "WHISTLING", "LISTEN", 
    "LISTENS", "LISTENING", "LISTENER", "FASTEN", "FASTENS", "FASTENING", 
    "FASTENER", "RUSTLE", "RUSTLES", "RUSTLING", "MATCH", "MATCHES", 
    "WATCH", "WATCHES", "WATCHING", "CATCH", "CATCHES", "CATCHING", 
    "BUTCHER", "BUTCHERS", "BALLET", "BALLETS", "CHRISTMAS", "MORTGAGE", 
    "MORTGAGES", "WRESTLE", "WRESTLES", "WRESTLING", "HUSTLE", "HUSTLES", 
    "SOFTEN", "SOFTENS", "NESTLE", "NESTLES", "BUFFET", "GOURMET", "DEPOT", 
    "APOSTLE", "BRISTLE", "BRISTLES", "GLISTEN", "GLISTENS", "GLISTENING", 
    "THISTLE", "THISTLES", "WITCH", "WITCHES"
  ]),
  P: new Set([
    "PSALM", "PSALMS", "PSYCHOLOGY", "PSYCHOLOGICAL", "PSYCHOLOGIST", 
    "PSYCHIC", "PSYCHICS", "PNEUMONIA", "PSEUDO", "RECEIPT", "RECEIPTS", 
    "CORPS", "COUP", "COUPS", "RASPBERRY", "RASPBERRIES", "CUPBOARD", "CUPBOARDS"
  ])
};

export const SILENT_POOLS = {
  K: [
    "KNIGHT", "KNIFE", "KNEE", "KNOT", "KNOCK", "KNACK", "KNUCKLE",
    "KNEEL", "KNIT", "KNOW", "KNOWN", "KNEAD", "KNAPSACK", "KNOB",
    "KNOWLEDGE", "KNEW"
  ],
  W: [
    "WRIST", "WRONG", "WRITE", "WRAP", "WREATH", "WRESTLE", "WRINKLE",
    "WRECK", "WRATH", "WRENCH", "SWORD", "ANSWER", "TWO", "WHOLE"
  ],
  B: [
    "CLIMB", "THUMB", "COMB", "BOMB", "CRUMB", "NUMB", "LAMB",
    "TOMB", "PLUMBER", "LIMB", "DUMB", "WOMB", "DEBT", "DOUBT", "SUBTLE"
  ],
  L: [
    "CALM", "PALM", "HALF", "CALF", "SALMON", "TALK", "WALK",
    "CHALK", "YOLK", "COULD", "WOULD", "SHOULD", "BALM"
  ],
  G: [
    "GNOME", "GNAT", "GNAW", "SIGN", "DESIGN", "RESIGN", "ALIGN",
    "FOREIGN", "CAMPAIGN", "REIGN", "ASSIGN"
  ],
  H: [
    "HONOR", "HONEST", "HOUR", "HEIR", "GHOST", "RHYME", "ECHO",
    "RHYTHM", "SCHOOL", "CHAOS", "ANCHOR", "VEHICLE"
  ],
  T: [
    "CASTLE", "WHISTLE", "LISTEN", "FASTEN", "RUSTLE", "MATCH",
    "WATCH", "BUTCHER", "BALLET", "CHRISTMAS", "MORTGAGE", "HUSTLE"
  ],
  P: [
    "PSYCHOLOGY", "PNEUMONIA", "PSALM", "RECEIPT", "CORPS", "COUP"
  ]
};

export const DOUBLE_O_POOL = [
  "MOON", "SPOON", "BALLOON", "ROOSTER", "BAMBOO", "NOODLE", "BOOT",
  "ROOT", "SMOOTH", "IGLOO", "SCOOP", "GOOSE", "WOOD", "TOOTH",
  "BROOM", "BLOOM", "FLOOD", "SCHOOL", "BOOK", "COOK", "LOOK", "ZOOM"
];

export function getSilentLetter(word) {
  const norm = String(word || "").toUpperCase().replace(/[^A-Z]/g, "");
  if (!norm) return null;

  // 1. Authoritative check against verified dictionary of English silent letter words
  for (const [letter, wordSet] of Object.entries(VALID_SILENT_WORDS)) {
    if (wordSet.has(norm)) return letter;
  }

  // Words that are not verified in standard silent letter dictionary are rejected to prevent hallucinated/truncated fragments
  return null;
}

export function validateAndBalanceTopicWords(words, topic, targetCount = 16, exclude = []) {
  const t = String(topic || "").toLowerCase();

  // 1. Silent Letters topic check
  if (t.includes("silent")) {
    const lettersMatch = topic.match(/\(([A-Za-z,\s]+)\)/);
    let targetLetters = lettersMatch
      ? lettersMatch[1].split(/[,/ ]+/).map((l) => l.trim().toUpperCase()).filter(Boolean)
      : [];

    if (!targetLetters.length) {
      for (const k of Object.keys(SILENT_POOLS)) {
        if (new RegExp(`\\b${k}\\b`, "i").test(topic)) {
          targetLetters.push(k);
        }
      }
    }

    if (!targetLetters.length) {
      targetLetters = ["K", "W", "B"];
    }

    const validWords = [];
    const seen = new Set();
    const exSet = new Set((exclude || []).map((w) => String(w).toUpperCase().trim()));

    for (const w of words) {
      const norm = String(w).toUpperCase().trim();
      const detected = getSilentLetter(norm);
      if (detected && targetLetters.includes(detected) && !seen.has(norm) && !exSet.has(norm)) {
        seen.add(norm);
        validWords.push(norm);
      } else {
        console.warn(`[words] Dropped non-compliant word for silent ${targetLetters.join("/")}: "${norm}" (detected: ${detected || "none/pronounced"})`);
      }
    }

    // Round-robin top-up across target letters from verified pool
    let letterIndex = 0;
    while (validWords.length < targetCount) {
      const letter = targetLetters[letterIndex % targetLetters.length];
      const pool = SILENT_POOLS[letter] || [];
      const candidate = pool.find((item) => !seen.has(item) && !exSet.has(item));
      if (candidate) {
        seen.add(candidate);
        validWords.push(candidate);
      }
      letterIndex++;
      if (letterIndex > targetLetters.length * 60) break;
    }

    return validWords;
  }

  // 2. Double Letters / Double O check
  if (t.includes("double o") || (t.includes("double") && t.includes("o"))) {
    const validWords = [];
    const seen = new Set();
    const exSet = new Set((exclude || []).map((w) => String(w).toUpperCase().trim()));

    for (const w of words) {
      const norm = String(w).toUpperCase().trim();
      if (norm.includes("OO") && !seen.has(norm) && !exSet.has(norm)) {
        seen.add(norm);
        validWords.push(norm);
      }
    }

    for (const item of DOUBLE_O_POOL) {
      if (validWords.length >= targetCount) break;
      if (!seen.has(item) && !exSet.has(item)) {
        seen.add(item);
        validWords.push(item);
      }
    }

    return validWords;
  }

  return words;
}

export function formatSingleFact(rawFact) {
  if (!rawFact || typeof rawFact !== "string") return "";
  let text = rawFact.trim().replace(/[\r\n]+/g, " ");
  text = text.replace(/^["'`]|["'`]$/g, "").trim();
  text = text.replace(/^(?:did you know\??\s*:?\s*|fact\s*[0-9]*\s*:?\s*|[0-9]+[.)]\s*)/i, "").trim();

  // If there are multiple sentences separated by punctuation and space, take strictly the first sentence
  const parts = text.split(/(?<=[.!?])\s+(?=[A-Z])/);
  if (parts.length > 1 && parts[0].length >= 25) {
    return parts[0].trim();
  }

  // Fallback to first punctuation boundary if length is sufficient
  // A sentence ends only at . ! ? followed by a space or the end, so ".22" or "2.5" are kept.
  const firstSentence = text.match(/^(.+?[.!?])(?=\s|$)/);
  if (firstSentence && firstSentence[1] && firstSentence[1].trim().length >= 25) {
    return firstSentence[1].trim();
  }

  return text;
}

function extractWordsAndFact(content) {
  let text = String(content || "").trim();
  text = text.replace(/```(?:json)?/gi, "").replace(/```/g, "").trim();

  const attempts = [];
  attempts.push(text);
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) attempts.push(text.slice(start, end + 1));
  const arrStart = text.indexOf("[");
  const arrEnd = text.lastIndexOf("]");
  if (arrStart !== -1 && arrEnd > arrStart) attempts.push(text.slice(arrStart, arrEnd + 1));

  for (const candidate of attempts) {
    try {
      const parsed = JSON.parse(candidate);
      let fact = "";
      if (parsed && typeof parsed === "object" && typeof parsed.fact === "string") {
        fact = formatSingleFact(parsed.fact);
      }
      const strings = [];
      if (parsed && Array.isArray(parsed.words)) {
        for (const item of parsed.words) collectStrings(item, strings);
      } else {
        collectStrings(parsed, strings);
      }
      const words = clean(strings);
      if (words.length > 0) return { words, fact };
    } catch {
      // try next candidate
    }
  }

  return { words: clean(text.match(/[A-Za-z]+/g) || []), fact: "" };
}

function extractWords(content) {
  return extractWordsAndFact(content).words;
}

function mixHint(words) {
  const hard = words.filter((word) => word.length > 8).length;
  if (hard === 0) return "";
  return `\n\nCorrection: every word must be easy, common, 3-8 letters long and suitable for young children. Do not use long, tricky or inappropriate words. Return exactly 16 words.`;
}

function llmError(prefix, status, text) {
  const err = new Error(`${prefix} ${status}: ${String(text).slice(0, 300)}`);
  err.status = status;
  return err;
}

async function callModel(prompt, provider) {
  const { baseUrl, apiKey, model, timeoutMs, jsonMode } = provider;
  if (!apiKey) {
    throw new Error(
      "Word service is not configured. Set LLM_API_KEY, LLM_BASE_URL and LLM_MODEL.",
    );
  }

  const isOllama = /(?:localhost|127\.0\.0\.1):11434/.test(baseUrl);
  if (isOllama) {
    const nativeBase = baseUrl.replace(/\/v1$/, "");
    const response = await fetch(`${nativeBase}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        think: false,
        format: {
          type: "object",
          properties: {
            words: {
              type: "array",
              items: { type: "string" },
              minItems: 16,
              maxItems: 16,
            },
          },
          required: ["words"],
        },
        options: { temperature: 0.8, num_predict: 2000 },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      const body = await response.text();
      throw llmError("Ollama", response.status, body);
    }

    const data = await response.json();
    if (!data.response) throw new Error("Ollama returned an empty response");
    return data.response;
  }

  const body = {
    model,
    messages: [
      {
        role: "system",
        content:
          "You are a word-search word curator. Return only valid JSON with a words array.",
      },
      { role: "user", content: prompt },
    ],
    temperature: 0.8,
  };
  if (jsonMode) body.response_format = { type: "json_object" };

  const request = () =>
    fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });

  let response = await request();

  if (!response.ok) {
    const text = await response.text();
    const canRetryWithoutJson =
      jsonMode &&
      response.status === 400 &&
      /response_format|json_object|json_schema/i.test(text);

    if (!canRetryWithoutJson) {
      throw llmError("LLM", response.status, text);
    }

    delete body.response_format;
    response = await request();
    if (!response.ok) {
      const retryText = await response.text();
      throw llmError("LLM", response.status, retryText);
    }
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("LLM returned an empty response");
  return content;
}

export async function generateTopicWords(topic, options = {}) {
  const attempts = options.attempts || 3;
  const count = options.count || 16;
  const exclude = options.exclude || [];
  const difficultyCounts = options.difficultyCounts || null;
  const ageCategory = options.ageCategory || null;
  const cleanTopic = String(topic || "").trim();
  if (!cleanTopic) throw new Error("Topic is required");

  const providers = providerConfigs();
  if (!providers.length) {
    throw new Error(
      "Word service is not configured. Set LLM_API_KEY, LLM_BASE_URL and LLM_MODEL.",
    );
  }

  let previous = [];
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    const promptCount = Math.max(count, 18);
    const prompt =
      buildPrompt(cleanTopic, { exclude, count: promptCount, difficultyCounts, ageCategory }) +
      (attempt > 1 ? mixHint(previous) : "");

    const available = providers.filter(
      (provider) => !isCoolingDown(provider),
    );
    const candidates = available.length ? available : providers;
    if (!available.length) {
      console.warn(
        `[words] all providers are cooling down; trying anyway for "${cleanTopic}"`,
      );
    }

    for (const provider of candidates) {
      try {
        const content = await callModel(prompt, provider);
        const { words: rawWords, fact } = extractWordsAndFact(content);
        const words = await filterValidWords(rawWords);
        const balanced = validateAndBalanceTopicWords(words, cleanTopic, count, exclude);
        previous = balanced;

        if (balanced.length >= 8) {
          return {
            words: balanced.slice(0, count),
            fact: fact || "",
          };
        }

        lastError = new Error(
          `${provider.name} returned only ${balanced.length} valid words (minimum 8 required)`,
        );
        console.warn(
          `[words] ${provider.name} returned ${balanced.length}/${count} for "${cleanTopic}"; trying next provider`,
        );
      } catch (err) {
        lastError = err;
        if (err.status === 429) {
          coolDown(
            provider,
            Number(process.env.LLM_COOLDOWN_MS || 60000),
          );
        } else if (err.status === 401 || err.status === 403) {
          coolDown(
            provider,
            Number(process.env.LLM_AUTH_COOLDOWN_MS || 600000),
          );
        }
        console.warn(
          `[words] ${provider.name} failed for "${cleanTopic}": ${err.message}`,
        );
      }
    }
  }

  throw lastError || new Error(`Could not generate words for "${cleanTopic}"`);
}

export { GENERIC, isInappropriate, providerConfigs, callModel };
