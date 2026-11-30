export const GRID_SIZE = 15;

export const DIRECTIONS = [
  "horizontal",
  "horizontal-reverse",
  "vertical",
  "vertical-reverse",
  "diagonal-down",
  "diagonal-down-reverse",
  "diagonal-up",
  "diagonal-up-reverse",
];

function seededRandom(seed) {
  let value = seed;
  return function () {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

export function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash);
}

function offsetCell(row, col, offset, direction) {
  let r = row;
  let c = col;
  switch (direction) {
    case "horizontal":
      c += offset;
      break;
    case "horizontal-reverse":
      c -= offset;
      break;
    case "vertical":
      r += offset;
      break;
    case "vertical-reverse":
      r -= offset;
      break;
    case "diagonal-down":
      r += offset;
      c += offset;
      break;
    case "diagonal-down-reverse":
      r -= offset;
      c -= offset;
      break;
    case "diagonal-up":
      r -= offset;
      c += offset;
      break;
    case "diagonal-up-reverse":
      r += offset;
      c -= offset;
      break;
  }
  return { r, c };
}

function canPlace(grid, word, row, col, direction) {
  for (let i = 0; i < word.length; i++) {
    const { r, c } = offsetCell(row, col, i, direction);
    if (
      r < 0 ||
      r >= GRID_SIZE ||
      c < 0 ||
      c >= GRID_SIZE ||
      (grid[r][c] !== "" && grid[r][c] !== word[i])
    ) {
      return false;
    }
  }
  return true;
}

function placeWord(grid, word, row, col, direction, placements) {
  const end = offsetCell(row, col, word.length - 1, direction);
  placements.push({
    word,
    startRow: row,
    startCol: col,
    endRow: end.r,
    endCol: end.c,
    direction,
  });
  for (let i = 0; i < word.length; i++) {
    const { r, c } = offsetCell(row, col, i, direction);
    grid[r][c] = word[i];
  }
}

export function generateWordSearch(topic, words, seed) {
  const random = seededRandom(seed);
  const grid = Array(GRID_SIZE)
    .fill(null)
    .map(() => Array(GRID_SIZE).fill(""));
  const placements = [];
  const sorted = [...words].sort((a, b) => b.length - a.length);

  for (const word of sorted) {
    let placed = false;
    let attempts = 0;
    while (!placed && attempts < 500) {
      attempts++;
      const direction = DIRECTIONS[Math.floor(random() * DIRECTIONS.length)];
      const row = Math.floor(random() * GRID_SIZE);
      const col = Math.floor(random() * GRID_SIZE);
      if (canPlace(grid, word, row, col, direction)) {
        placeWord(grid, word, row, col, direction, placements);
        placed = true;
      }
    }

    // If random attempts didn't find a spot, do a systematic scan over all possible positions & directions
    if (!placed) {
      outer: for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          for (const direction of DIRECTIONS) {
            if (canPlace(grid, word, r, c, direction)) {
              placeWord(grid, word, r, c, direction, placements);
              placed = true;
              break outer;
            }
          }
        }
      }
    }

    if (!placed) {
      throw new Error(`Failed to place word: ${word}`);
    }
  }

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r][c] === "") {
        const code = Math.floor(random() * 26) + 65;
        grid[r][c] = String.fromCharCode(code);
      }
    }
  }

  return { topic, words, grid, placements, seed };
}

export function replaceWordInPuzzle(puzzle, oldWord, newWord) {
  // Keep the exact same words list order, swapping only oldWord for newWord
  const oldWordUpper = oldWord.toUpperCase();
  const newWordUpper = newWord.toUpperCase();
  const updatedWords = puzzle.words.map((w) => (w.toUpperCase() === oldWordUpper ? newWordUpper : w));

  // Try to keep existing placements for all unaffected words
  const survivingPlacements = puzzle.placements.filter((p) => p.word.toUpperCase() !== oldWordUpper);
  const grid = Array(GRID_SIZE)
    .fill(null)
    .map(() => Array(GRID_SIZE).fill(""));

  // Reconstruct grid from the surviving placements
  for (const p of survivingPlacements) {
    for (let i = 0; i < p.word.length; i++) {
      const { r, c } = offsetCell(p.startRow, p.startCol, i, p.direction);
      grid[r][c] = p.word[i];
    }
  }

  // Try to fit only the new replacement word into the existing grid layout
  const random = seededRandom(puzzle.seed ? puzzle.seed + 101 : Date.now());
  let placed = false;
  let attempts = 0;
  const newPlacements = [...survivingPlacements];

  while (!placed && attempts < 500) {
    attempts++;
    const direction = DIRECTIONS[Math.floor(random() * DIRECTIONS.length)];
    const row = Math.floor(random() * GRID_SIZE);
    const col = Math.floor(random() * GRID_SIZE);
    if (canPlace(grid, newWordUpper, row, col, direction)) {
      placeWord(grid, newWordUpper, row, col, direction, newPlacements);
      placed = true;
    }
  }

  if (placed) {
    // Fill remaining cells using original puzzle's random background letters where possible
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (grid[r][c] === "") {
          grid[r][c] = puzzle.grid[r][c] || String.fromCharCode(Math.floor(random() * 26) + 65);
        }
      }
    }
    return {
      ...puzzle,
      words: updatedWords,
      grid,
      placements: newPlacements,
    };
  }

  // Fallback: If the new word cannot slot into existing empty spaces, regenerate puzzle with the updated word list
  return generateWordSearch(puzzle.topic, updatedWords, puzzle.seed ? puzzle.seed + 7 : Date.now());
}

export function validatePuzzle(puzzle) {
  if (
    !puzzle ||
    !Array.isArray(puzzle.grid) ||
    puzzle.grid.length !== GRID_SIZE ||
    puzzle.grid.some((row) => !Array.isArray(row) || row.length !== GRID_SIZE) ||
    !Array.isArray(puzzle.words) ||
    puzzle.words.length < 8 ||
    puzzle.words.length > 20 ||
    !Array.isArray(puzzle.placements) ||
    puzzle.placements.length !== puzzle.words.length
  ) {
    return false;
  }

  for (const placement of puzzle.placements) {
    let r = placement.startRow;
    let c = placement.startCol;
    for (let i = 0; i < placement.word.length; i++) {
      if (
        r < 0 ||
        r >= GRID_SIZE ||
        c < 0 ||
        c >= GRID_SIZE ||
        puzzle.grid[r][c] !== placement.word[i]
      ) {
        return false;
      }
      switch (placement.direction) {
        case "horizontal":
          c++;
          break;
        case "horizontal-reverse":
          c--;
          break;
        case "vertical":
          r++;
          break;
        case "vertical-reverse":
          r--;
          break;
        case "diagonal-down":
          r++;
          c++;
          break;
        case "diagonal-down-reverse":
          r--;
          c--;
          break;
        case "diagonal-up":
          r--;
          c++;
          break;
        case "diagonal-up-reverse":
          r++;
          c--;
          break;
      }
    }
  }
  return true;
}
