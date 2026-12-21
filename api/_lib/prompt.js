export function getTopicSpecificRules(topic) {
  const t = topic.toLowerCase();
  const rules = [];

  if (t.includes("silent")) {
    const lettersMatch = topic.match(/\(([A-Za-z,\s]+)\)/);
    const letters = lettersMatch
      ? lettersMatch[1].split(/[,/ ]+/).map((l) => l.trim().toUpperCase()).filter(Boolean)
      : [];

    const lettersStr = letters.length ? letters.join(", ") : "designated letters";

    rules.push(`
CRITICAL LINGUISTIC RULE - SILENT LETTERS (${lettersStr}):
- Every single word MUST contain an UNPRONOUNCED, SILENT letter (${lettersStr}).
- PHONETIC ACCURACY IS MANDATORY:
  * For Silent K: The 'K' must be completely unpronounced and silent (e.g. KNIGHT, KNIFE, KNOT, KNEE, KNOCK, KNACK, KNUCKLE, KNEEL, KNIT, KNOW, KNEAD, KNAPSACK).
  * For Silent W: The 'W' must be completely unpronounced and silent (e.g. WRIST, WRONG, WRITE, WRAP, WREATH, WRESTLE, WRINKLE, WRECK, WRATH, WRENCH, SWORD, ANSWER, TWO).
  * For Silent B: The 'B' must be completely unpronounced and silent (e.g. CLIMB, THUMB, COMB, BOMB, CRUMB, DEBT, DOUBT, SUBTLE, NUMB, LAMB, TOMB, PLUMBER, LIMB).
  * For Silent L: The 'L' must be silent (e.g. CALM, PALM, HALF, CALF, SALMON, TALK, WALK, CHALK, YOLK, COULD, WOULD).
  * For Silent G: The 'G' must be silent (e.g. GNOME, GNAT, GNAW, SIGN, DESIGN, RESIGN, ALIGN, FOREIGN).
  * For Silent H: The 'H' must be silent (e.g. HONOR, HONEST, HOUR, HEIR, GHOST, RHYME, ECHO).
  * For Silent T: The 'T' must be silent (e.g. CASTLE, WHISTLE, LISTEN, FASTEN, RUSTLE, MATCH).
- ABSOLUTELY FORBIDDEN:
  * NEVER truncate, chop off, or shorten words to fit a length! (e.g. NEVER output WRON for WRONG, WRIN for WRING, WRIG for WRIGGLE, or WRAG—these are nonsense non-words). Every word MUST be a real, complete word found in a standard dictionary!
  * If short words (3-5 letters) are needed, use real short words (e.g. KNEE, KNOT, KNOW, KNIT, WRAP, TWO, COMB, BOMB, LAMB, NUMB, LIMB, TOMB, DEBT).
  * NEVER output words where the letter is actually pronounced! (e.g. In BIRD, BATH, BITE, BONE, BOOK, BREAD the 'B' is fully pronounced—FORBIDDEN! In WORM, WATER, WIND, WORK the 'W' is fully pronounced—FORBIDDEN!).
  * NEVER output words with other silent letters not requested (e.g. do NOT output HONOR, HONEY, or THOUGHT if K, W, B are requested).
  * Distribute your words evenly across ALL specified letters (${lettersStr})!
`);
  }

  if (t.includes("double") || t.includes("2 vowel") || t.includes("double o")) {
    rules.push(`
CRITICAL LINGUISTIC RULE - DOUBLE LETTERS:
- Every single word MUST contain the exact consecutive repeated letter specified by the topic.
- For example, if "Double O": every word MUST contain consecutive "OO" (e.g. MOON, SPOON, BALLOON, ROOSTER, BAMBOO, NOODLE, BOOT, ROOT, SMOOTH, IGLOO, SCOOP, GOOSE, WOOD, TOOTH, BROOM).
`);
  }

  if (/stellar|star|astronom|nuclear|fusion|space|cosmo|galax|black hole/.test(t)) {
    rules.push(`
CRITICAL RULE - SCIENCE TERMS (COMPLETE TERMS ONLY):
- Each word must be a COMPLETE scientific term, written in full, never a fragment of one.
- Multi-word terms are joined with no spaces, kept whole, and must fit 15 letters. Examples: SUPERNOVA, REDGIANT, WHITEDWARF, NEUTRONSTAR, PULSAR, PROTOSTAR, FUSION, HYDROGEN, EXPLOSION, MAINSEQUENCE, NEBULA, QUASAR, MAGNETAR.
- FORBIDDEN: stems or cut-off words (e.g. PROT, NEUT, REDG, FUSIO, PULSA, HYDR, EXPLO, MAGNE, DEGEN), a half of a longer term (e.g. WHITE alone for WHITE DWARF, SUPER alone for SUPERNOVA), and ambiguous abbreviations.
- Choose one unambiguous meaning per word. If a term is unclear, pick a different term.
`);
  }

  if (t.includes("compound")) {
    rules.push(`
CRITICAL LINGUISTIC RULE - COMPOUND WORDS:
- Every single word MUST be a true closed compound word formed by joining two distinct standalone English words (e.g. SUNFLOWER, PANCAKE, BUTTERFLY, RAINBOW, FOOTBALL, CUPCAKE, BACKPACK, JELLYFISH, FIREFLY, WATERMELON, SNOWMAN).
`);
  }

  return rules.join("\n");
}

export function buildPrompt(topic, { exclude = [], count = 16, difficultyCounts = null, ageCategory = null } = {}) {
  const exclusion = exclude.length
    ? `\nDo not use any of these words: ${exclude.join(", ")}.`
    : "";

  const specificRules = getTopicSpecificRules(topic);

  let ageGuideline = "";
  if (ageCategory) {
    if (ageCategory === "8-10") {
      ageGuideline = `
Target Age Group: 8–10 Years (Elementary / Kids)
- Select words that are age-appropriate, accessible, and exciting for 8 to 10 year olds.
- Prefer common, recognizable, and clearly spellable topic vocabulary (any length that suits the audience).
- Avoid overly obscure academic jargon, but keep every word strictly authentic to "${topic}".
`;
    } else if (ageCategory === "11-13") {
      ageGuideline = `
Target Age Group: 11–13 Years (Middle School / Intermediate)
- Select words with moderate complexity and engaging depth suitable for 11 to 13 year olds.
- Good balance of common and specialized terms (any length that suits the audience) strictly authentic to "${topic}".
`;
    } else if (ageCategory === "14-16") {
      ageGuideline = `
Target Age Group: 14–16 Years (High School / Advanced & Tricky)
- Select challenging, advanced, sophisticated, or technical vocabulary suitable for 14 to 16 year olds.
- Include distinctive, higher-level terminology and tricky spellings (any length that suits the audience) strictly authentic to "${topic}".
`;
    }
  }

  let difficultyRequirement = "";
  if (difficultyCounts) {
    const { easy = 0, medium = 0, hard = 0, tricky = 0 } = difficultyCounts;
    difficultyRequirement = `
Word length / difficulty guidelines:
- Rough mix requested: ~${easy} easier, ~${medium} medium, ~${hard} harder, ~${tricky} tricky (distinctive/specialist terms). Do not aim for any particular letter count.
- Word length is free: use whatever length the real term has. Every single word MUST strictly belong to "${topic}".
`;
  } else {
    difficultyRequirement = `
Include a balanced mix of word lengths that are authentic to this topic. Do not force any length.
`;
  }

  return `You are a strict, world-class word-search curator. Your highest rule is 100% AUTHENTIC RELEVANCE to the topic: "${topic}".
${ageGuideline}
${specificRules}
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
   - Never output a fragment of a longer word or term. Each word must be complete as written.
   - Each word must fit a 15x15 word search grid (at most 15 letters).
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
