function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateWords(topic, { retries = 2, difficultyCounts = null, ageCategory = null, exclude = [] } = {}) {
  let lastError;

  const params = new URLSearchParams({ topic });
  if (ageCategory) {
    params.set("ageCategory", ageCategory);
  }
  if (difficultyCounts) {
    if (difficultyCounts.easy !== undefined) params.set("easy", difficultyCounts.easy);
    if (difficultyCounts.medium !== undefined) params.set("medium", difficultyCounts.medium);
    if (difficultyCounts.hard !== undefined) params.set("hard", difficultyCounts.hard);
    if (difficultyCounts.tricky !== undefined) params.set("tricky", difficultyCounts.tricky);
  }
  if (Array.isArray(exclude) && exclude.length > 0) {
    params.set("exclude", exclude.join(","));
  }

  const expectedMin = difficultyCounts
    ? (difficultyCounts.easy + difficultyCounts.medium + difficultyCounts.hard + difficultyCounts.tricky)
    : 15;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(`/api/words?${params.toString()}`);
      if (!response.ok) {
        const body = await response.text();
        throw new Error(
          `Word service ${response.status}: ${body.slice(0, 300)}`,
        );
      }

      const data = await response.json();
      const words = Array.isArray(data.words) ? data.words : [];
      if (words.length < 8) {
        throw new Error(`Expected at least 8 relevant words, got ${words.length}`);
      }
      return {
        words: words.slice(0, expectedMin || 16),
        fact: typeof data.fact === "string" ? data.fact.trim() : "",
      };
    } catch (err) {
      lastError = err;
      if (attempt < retries) await sleep(1000 * (attempt + 1));
    }
  }

  throw lastError;
}
