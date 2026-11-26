export function buildPrompt(topic, { exclude = [], count = 16, difficultyCounts = null } = {}) {
  const exclusion = exclude.length
    ? `\nDo not use any of these words: ${exclude.join(", ")}.`
    : "";

  let difficultyRequirement = "";
  if (difficultyCounts) {
    const { easy = 0, medium = 0, hard = 0, tricky = 0 } = difficultyCounts;
    difficultyRequirement = `
You MUST split the words exactly into these difficulty categories:
- Exactly ${easy} EASY words: short (3-5 letters), common, high-frequency, simple words.
- Exactly ${medium} MEDIUM words: moderate length (6-7 letters), familiar topic terms.
- Exactly ${hard} HARD words: longer (8-10 letters), specific terminology or disciplines.
- Exactly ${tricky} TRICKY words: unusual spelling/consonant blends, unexpected topic vocabulary, or overlapping patterns (6-10 letters).
`;
  } else {
    difficultyRequirement = `
Balance the words nicely: include a mix of short 4-5 letter words, medium 6-7 letter words, and longer 8-10 letter words. Avoid overly simplistic 3-letter words.
`;
  }

  return `You are an expert word-search word curator. For the topic, output exactly ${count} uppercase A-Z words (no spaces, no punctuation, no duplicate words) strongly related to it.
${difficultyRequirement}
These puzzles should be engaging and family-friendly: every word must be appropriate, real, correctly spelled, and directly related to the topic. Never use offensive, vulgar, or inappropriate words.

Rules:
- Write multi-word names as one combined word without spaces (e.g., IRONMAN, HIGHJUMP, LONGJUMP, SNOWBOARD).
- Avoid generic filler words like MAN, SUPER, THING, STUFF, ITEM, PART, GAME, GAMES.
- Use real, standard dictionary words; do not truncate or invent words.
- Every word must fit within a 15x15 word search grid (maximum length 12 letters).
- Output exactly ${count} unique words in total.${exclusion}

Topic: ${topic}
Return only JSON in this shape: {
  "fact": "A fascinating, little-known, surprising 1-2 sentence fun fact about this topic.",
  "words": ["WORD1", "WORD2", "... exactly ${count} ..."]
}`;
}
