export function buildPrompt(topic, { exclude = [], count = 16, difficultyCounts = null, ageCategory = null } = {}) {
  const exclusion = exclude.length
    ? `\nDo not use any of these words: ${exclude.join(", ")}.`
    : "";

  let ageGuideline = "";
  if (ageCategory) {
    if (ageCategory === "8-10") {
      ageGuideline = `
Target Age Group: 8–10 Years (Elementary / Kids)
- Select words that are age-appropriate, accessible, and exciting for 8 to 10 year olds.
- Prefer common, recognizable, and clearly spellable topic vocabulary (mostly 4 to 7 letters).
- Avoid overly obscure academic jargon, but keep every word strictly authentic to "${topic}".
`;
    } else if (ageCategory === "11-13") {
      ageGuideline = `
Target Age Group: 11–13 Years (Middle School / Intermediate)
- Select words with moderate complexity and engaging depth suitable for 11 to 13 year olds.
- Good balance of common and specialized terms (mostly 5 to 9 letters) strictly authentic to "${topic}".
`;
    } else if (ageCategory === "14-16") {
      ageGuideline = `
Target Age Group: 14–16 Years (High School / Advanced & Tricky)
- Select challenging, advanced, sophisticated, or technical vocabulary suitable for 14 to 16 year olds.
- Include distinctive, higher-level terminology and tricky spellings (mostly 6 to 12 letters) strictly authentic to "${topic}".
`;
    }
  }

  let difficultyRequirement = "";
  if (difficultyCounts) {
    const { easy = 0, medium = 0, hard = 0, tricky = 0 } = difficultyCounts;
    difficultyRequirement = `
Word length / difficulty guidelines:
- Desired breakdown if available: ~${easy} Easy (3-5 letters), ~${medium} Medium (6-7 letters), ~${hard} Hard (8-10 letters), ~${tricky} Tricky (distinctive/specialist terms).
- CRITICAL FALLBACK RULE: If genuine, strictly relevant words DO NOT EXIST for a requested length (e.g. if you cannot find enough short/easy words for this topic), MOVE ON TO MEDIUM OR HARD WORDS. DO NOT EVER force short generic words, filler words, or words outside the topic! Strict topic relevance ALWAYS overrides the difficulty split. Every single word MUST strictly belong to "${topic}".
`;
  } else {
    difficultyRequirement = `
Include a balanced mix of word lengths (4 to 10 letters) that are authentic to this topic.
`;
  }

  return `You are a strict, world-class word-search curator. Your highest rule is 100% AUTHENTIC RELEVANCE to the topic: "${topic}".
${ageGuideline}
CRITICAL INSTRUCTIONS:
1. STRICT TOPIC RELEVANCE & ZERO TOLERANCE FOR OFF-TOPIC WORDS:
   - Every single word MUST be 100% directly and authentically related to "${topic}".
   - If a requested difficulty or length (such as "easy" 3-5 letters) lacks authentic topic words, simply provide longer genuine topic words instead. NEVER hallucinate, never bring in filler words, random dictionary words, or loose associations just to satisfy a length count!
   - Prefer iconic, famous, concrete, and recognizable entities and terms over generic, vague categories.
   - For example, if the topic is "Indian Languages" (or any "Languages" topic): output ONLY actual, legitimate language names (e.g. HINDI, TAMIL, TELUGU, BENGALI, MARATHI, GUJARATI, KANNADA, MALAYALAM, PUNJABI, ODIA, ASSAMESE, SANSKRIT, URDU, KONKANI, MAITHILI, NEPALI, SINDHI, MANIPURI, DOGRI, BODO). NEVER output generic cultural words, foods, greetings, or filler words like "NAMASTE", "CURRY", "INDIA", "SPEAK", "WORD", "TALK", "DIALECT".
   - If the topic is "Monuments": Every single word MUST BE A SPECIFIC FAMOUS WORLD MONUMENT / LANDMARK BY NAME (e.g. TAJMAHAL, COLOSSEUM, STONEHENGE, PYRAMID, SPHINX, PARTHENON, ACROPOLIS, EIFFEL, BIGBEN, PETRA, ALHAMBRA, ANGKORWAT, PENTAGON, LOUVRE, SAGRADA, KREMLIN, MACHUPICCHU, CHICHENITZA).
     STRICTLY FORBIDDEN:
     * NEVER output generic architectural or structural nouns like "STATUE", "WALL", "TOWER", "CROSS", "COLONNADE", "COLUMN", "PILLAR", "ARCH", "SHRINE", "TOMB", "DOOR", "GATE", "STONE", "ROCK", "BUILDING", "OBELISK", "STELAE", "CENOTAPH".
     * NEVER output cities or countries where monuments are located like "PARIS", "ROME", "LONDON", "EGYPT", "INDIA".
   - If the topic is "Cars": output recognizable components and mechanics (e.g. ENGINE, BRAKE, CLUTCH, CHASSIS, EXHAUST, PISTON, GEARBOX, RADIATOR, STEERING), NOT generic words like "RIDE", "ROAD", "DRIVE", "TRIP".
   - If the topic is "AI": output actual machine learning concepts (e.g. NEURAL, DATASET, WEIGHTS, EPOCH, TENSOR, GRADIENT, BACKPROP, EMBEDDING, ATTENTION), NOT vague terms like "SMART", "BRAIN", "MIND", "THINK".
   - If the topic is "Olympics": output actual disciplines, awards, and venues (e.g. MARATHON, JAVELIN, TRIATHLON, VELODROME, PODIUM, ARCHERY, FENCING, GYMNAST), NOT filler words like "GAME", "HYPE", "WAVE", "WIN", "PLAY".

2. EXACT SEMANTIC TARGETING (NO CATEGORY LEAKAGE):
   - If the topic asks for a specific group (e.g. "Languages", "Rivers", "Scientists", "Planets", "Presidents", "Capitals"): EVERY word must literally BE a member of that category (e.g. every word in "Indian Languages" must literally be a language, not a region, clothing item, or festival).
   - If you cannot find ${count} genuine, strictly relevant words, return ONLY the genuine words you can find (minimum 8 words). DO NOT pad the list with loose associations or random English words!
   - Maximum ${count} words.

3. FORMATTING:
   - Output uppercase A-Z only (no spaces, hyphens, or special characters).
   - Multi-word names must be concatenated without spaces (e.g. TAJMAHAL, BIGBEN, ANGKORWAT).
   - Real, standard dictionary or proper noun names only; no typos or truncated words.
   - Maximum 12 letters each to fit a 15x15 word search grid.
   - No duplicate words.

4. FUN FACT (STRICTLY EXACTLY 1 RARE FACT IN 1 SENTENCE):
   - Provide strictly ONE single, rare, surprising fact about "${topic}".
   - Output EXACTLY ONE single complete sentence.
   - STRICTLY FORBIDDEN: NEVER output 2 facts, NEVER provide a second sentence, and NEVER write multiple paragraphs or bullet points. Output only 1 rare, captivating sentence (around 20-30 words).
${difficultyRequirement}${exclusion}

Topic: ${topic}
Return only JSON in this shape: {
  "fact": "Exactly one rare, surprising, single-sentence fun fact about this topic.",
  "words": ["WORD1", "WORD2", "... strictly related iconic words only ..."]
}`;
}
