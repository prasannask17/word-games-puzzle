import { providerConfigs, callModel } from "./_lib/words.js";

const CURATED_CATEGORIES = [
  {
    theme: "Word & Letter Quirks",
    topics: [
      "Words with Silent Letters (K, W, B, G)",
      "Double Vowel Powerhouses (OO, EE, EA)",
      "Uncommon Letter Z & Q Words",
      "Words Starting and Ending with Same Letter",
      "Compound Words & Portmanteaus",
      "Rhyming Wonders & Onomatopoeia",
    ],
  },
  {
    theme: "Curiosities & Wonders of the World",
    topics: [
      "Bioluminescent Creatures of the Deep",
      "Lost Ancient Cities & Civilizations",
      "Extreme Places on Earth (Coldest, Driest, Highest)",
      "Mysterious Deep Ocean Trenches",
      "World Wonders & Monolithic Architecture",
      "Unusual Natural Phenomena (Aurora, Ball Lightning)",
    ],
  },
  {
    theme: "Science, Cosmos & Future Tech",
    topics: [
      "Exoplanets & Cosmic Nebulae",
      "Microscopic Organisms & Tardigrades",
      "Futuristic Cybernetics & Bionics",
      "Deep Space Telescopes & Probes",
      "Renewable Energy & Geothermal Power",
      "Quantum Physics & Subatomic Particles",
    ],
  },
  {
    theme: "Nature, Animals & Earth",
    topics: [
      "Carnivorous Plants & Jungle Oddities",
      "Nocturnal Predators of the Night",
      "Volcanoes, Magma & Lava Formations",
      "Cave Formations & Stalactites",
      "Coral Reefs & Marine Camouflage",
      "High Altitude Alpine Animals",
    ],
  },
];

export async function generateTopicIdeas(category = "") {
  const providers = providerConfigs();
  if (!providers.length) {
    // Fallback to rich curated list
    return getRandomCuratedTopics();
  }

  const prompt = `You are a creative puzzle book editor. Suggest 8 fresh, highly engaging, unusual, and educational topics for word search puzzles.
Focus on topics that arouse curiosity (e.g. linguistic quirks like "Silent K words", "Words with Double O", wonders of the world, bizarre science, mysterious deep sea, nature oddities, historical secrets).
${category ? `Focus area: ${category}` : ""}

Return only JSON in this format:
{
  "topics": [
    "Topic 1 Name",
    "Topic 2 Name",
    "Topic 3 Name",
    "Topic 4 Name",
    "Topic 5 Name",
    "Topic 6 Name",
    "Topic 7 Name",
    "Topic 8 Name"
  ]
}`;

  for (const provider of providers) {
    try {
      const content = await callModel(prompt, provider);
      const match = content.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        if (Array.isArray(parsed.topics) && parsed.topics.length >= 4) {
          return parsed.topics;
        }
      }
    } catch {
      // try next provider
    }
  }

  return getRandomCuratedTopics();
}

function getRandomCuratedTopics() {
  const all = CURATED_CATEGORIES.flatMap((c) => c.topics);
  // shuffle and take 8
  return [...all].sort(() => 0.5 - Math.random()).slice(0, 8);
}

export default async function handler(req, res) {
  const url = new URL(req.url, "http://localhost");
  const category = (req.query?.category || url.searchParams.get("category") || "").trim();

  try {
    const topics = await generateTopicIdeas(category);
    res.setHeader("Cache-Control", "public, s-maxage=3600");
    res.status(200).json({ topics });
  } catch (err) {
    res.status(200).json({ topics: getRandomCuratedTopics() });
  }
}
