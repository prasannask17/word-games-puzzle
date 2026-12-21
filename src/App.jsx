import { useState, useEffect } from "react";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import { generateWords } from "./lib/words.js";
import {
  generateWordSearch,
  replaceWordInPuzzle,
  hashString,
  validatePuzzle,
} from "./lib/wordSearch.js";
import { generateSudoku } from "./lib/sudoku.js";

const HISTORY_STORAGE_KEY = "ws_puzzle_book_history_v1";
const HIDDEN_HISTORY_STORAGE_KEY = "ws_hidden_puzzle_history_v1";

function loadSavedHistory(key = HISTORY_STORAGE_KEY) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveHistoryToStorage(historyList, key = HISTORY_STORAGE_KEY) {
  try {
    localStorage.setItem(key, JSON.stringify(historyList));
  } catch (err) {
    console.error("Failed to save history to localStorage", err);
  }
}

export function parseTopicsList(input) {
  if (!input) return [];
  const lines = String(input).split("\n");
  const topics = [];

  for (const line of lines) {
    let current = "";
    let parenDepth = 0;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === "(" || char === "[" || char === "{") {
        parenDepth++;
        current += char;
      } else if (char === ")" || char === "]" || char === "}") {
        parenDepth = Math.max(0, parenDepth - 1);
        current += char;
      } else if (char === "," && parenDepth === 0) {
        const trimmed = current.trim();
        if (trimmed) topics.push(trimmed);
        current = "";
      } else {
        current += char;
      }
    }
    const trimmed = current.trim();
    if (trimmed) topics.push(trimmed);
  }

  // Strip leading list numbering or letters like "1.", "1)", "A.", "A)", "- ", "* "
  return topics
    .map((t) => t.replace(/^(?:[0-9]+|[A-Za-z])[.)]\s*|^[-*•]\s*/, "").trim())
    .filter((t) => t.length > 0);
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

function HistoryModal({
  history,
  onLoadEntry,
  onDeleteEntry,
  onClearAll,
  onClose,
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-content history-modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3>📚 Generation History ({history.length})</h3>
          <button className="modal-close-btn" onClick={onClose}>
            &times;
          </button>
        </div>
        <div className="modal-body history-modal-body">
          {history.length === 0 ? (
            <div className="history-empty">
              <p>No saved puzzle books yet.</p>
              <small>
                Every time you generate puzzles, they are automatically saved
                here so you never lose them upon refresh.
              </small>
            </div>
          ) : (
            <>
              <div className="history-actions-bar">
                <small>Select an entry to load and edit its pages:</small>
                <button
                  type="button"
                  className="btn-history-clear-all"
                  onClick={onClearAll}
                >
                  Clear All History
                </button>
              </div>
              <div className="history-list">
                {history.map((item) => (
                  <div className="history-card" key={item.id}>
                    <div className="history-card-header">
                      <strong className="history-title">
                        {item.topicsSummary || "Untitled Book"}
                      </strong>
                      <span className="history-date">
                        {new Date(item.timestamp).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>

                    <div className="history-details">
                      <span>📄 {item.puzzles?.length || 0} Puzzle Page(s)</span>
                      <span className="history-topics-tags">
                        {item.topicsList?.join(" • ")}
                      </span>
                    </div>

                    <div className="history-card-actions">
                      <button
                        type="button"
                        className="btn-history-load"
                        onClick={() => onLoadEntry(item)}
                      >
                        📂 Load & Edit
                      </button>
                      <button
                        type="button"
                        className="btn-history-delete"
                        onClick={() => onDeleteEntry(item.id)}
                        title="Delete this history entry"
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DifficultyDistributionControls({
  difficultyCounts,
  onChange,
  disabled,
}) {
  const PRESETS = [
    { name: "Balanced", counts: { easy: 4, medium: 5, hard: 4, tricky: 3 } },
    { name: "Challenging", counts: { easy: 2, medium: 4, hard: 6, tricky: 4 } },
    { name: "Beginner", counts: { easy: 6, medium: 6, hard: 3, tricky: 1 } },
    { name: "All Hard", counts: { easy: 0, medium: 4, hard: 8, tricky: 4 } },
  ];

  const total =
    difficultyCounts.easy +
    difficultyCounts.medium +
    difficultyCounts.hard +
    difficultyCounts.tricky;

  const handleChange = (key, val) => {
    const num = Math.max(0, Math.min(16, parseInt(val, 10) || 0));
    onChange({ ...difficultyCounts, [key]: num });
  };

  return (
    <div className="difficulty-controls-container">
      <div className="diff-header">
        <label>Word Difficulty Split (Total: {total})</label>
        <span className={`diff-total-badge ${total === 16 ? "valid" : "warning"}`}>
          {total}/16 words
        </span>
      </div>

      <div className="preset-buttons">
        {PRESETS.map((p) => (
          <button
            key={p.name}
            type="button"
            className="preset-btn"
            onClick={() => onChange(p.counts)}
            disabled={disabled}
          >
            {p.name}
          </button>
        ))}
      </div>

      <div className="diff-inputs-grid">
        <div className="diff-input-card easy">
          <div className="diff-label">
            <span className="diff-dot dot-easy"></span>
            <strong>Easy</strong>
            <small>(3–5 letters)</small>
          </div>
          <input
            type="number"
            min="0"
            max="16"
            value={difficultyCounts.easy}
            onChange={(e) => handleChange("easy", e.target.value)}
            disabled={disabled}
          />
        </div>

        <div className="diff-input-card medium">
          <div className="diff-label">
            <span className="diff-dot dot-medium"></span>
            <strong>Medium</strong>
            <small>(6–7 letters)</small>
          </div>
          <input
            type="number"
            min="0"
            max="16"
            value={difficultyCounts.medium}
            onChange={(e) => handleChange("medium", e.target.value)}
            disabled={disabled}
          />
        </div>

        <div className="diff-input-card hard">
          <div className="diff-label">
            <span className="diff-dot dot-hard"></span>
            <strong>Hard</strong>
            <small>(8–10 letters)</small>
          </div>
          <input
            type="number"
            min="0"
            max="16"
            value={difficultyCounts.hard}
            onChange={(e) => handleChange("hard", e.target.value)}
            disabled={disabled}
          />
        </div>

        <div className="diff-input-card tricky">
          <div className="diff-label">
            <span className="diff-dot dot-tricky"></span>
            <strong>Tricky</strong>
            <small>(Unique patterns)</small>
          </div>
          <input
            type="number"
            min="0"
            max="16"
            value={difficultyCounts.tricky}
            onChange={(e) => handleChange("tricky", e.target.value)}
            disabled={disabled}
          />
        </div>
      </div>
      {total !== 16 && (
        <div className="diff-hint">
          * Recommended total is 16 words for the 15x15 puzzle grid.
        </div>
      )}
    </div>
  );
}

function TopicInspirationGenerator({ onAddTopic, onReplaceAllTopics, disabled }) {
  const [topicIdeas, setTopicIdeas] = useState([
    "Words with Silent Letters (K, W, B)",
    "Words with 2 Vowels or Double O",
    "Bioluminescent Creatures of the Deep",
    "Extreme Places on Earth",
    "Lost Ancient Civilizations",
    "Cosmic Nebulae & Black Holes",
    "Carnivorous Plants & Flora Oddities",
    "Futuristic Bionics & Robotics",
  ]);
  const [isFetching, setIsFetching] = useState(false);
  const [selectedTheme, setSelectedTheme] = useState("all");
  const [copiedIndex, setCopiedIndex] = useState(null);

  const THEMES = [
    { id: "all", label: "🌟 Surprise Mix" },
    { id: "word-quirks", label: "🔤 Word & Letter Quirks" },
    { id: "world-wonders", label: "🌍 Wonders of the World" },
    { id: "science-space", label: "🚀 Deep Science & Cosmos" },
    { id: "nature-oddities", label: "🌿 Nature Oddities" },
  ];

  const handleFetchIdeas = async (themeId = selectedTheme) => {
    setIsFetching(true);
    try {
      const themeObj = THEMES.find((t) => t.id === themeId);
      const query = themeId === "all" ? "" : (themeObj?.label || "");
      const res = await fetch(`/api/topics?category=${encodeURIComponent(query)}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.topics) && data.topics.length > 0) {
          setTopicIdeas(data.topics);
        }
      }
    } catch {
      // Keep existing list on failure
    } finally {
      setIsFetching(false);
    }
  };

  const handleSelectTheme = (themeId) => {
    setSelectedTheme(themeId);
    handleFetchIdeas(themeId);
  };

  const handleCopy = (topic, index) => {
    navigator.clipboard.writeText(topic);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 1500);
  };

  return (
    <div className="topic-generator-container">
      <div className="topic-gen-header">
        <div className="topic-gen-title">
          <span>💡</span>
          <strong>Need Topic Ideas?</strong>
        </div>
        <button
          type="button"
          className="topic-gen-refresh-btn"
          onClick={() => handleFetchIdeas(selectedTheme)}
          disabled={disabled || isFetching}
          title="Generate fresh topic ideas"
        >
          {isFetching ? "Generating..." : "🔄 Generate New Ideas"}
        </button>
      </div>

      <div className="topic-theme-pills">
        {THEMES.map((theme) => (
          <button
            key={theme.id}
            type="button"
            className={`theme-pill ${selectedTheme === theme.id ? "active" : ""}`}
            onClick={() => handleSelectTheme(theme.id)}
            disabled={disabled || isFetching}
          >
            {theme.label}
          </button>
        ))}
      </div>

      <div className="topic-ideas-scroll-list">
        {topicIdeas.map((idea, index) => (
          <div className="topic-idea-chip" key={index}>
            <span className="topic-idea-text" title={idea}>
              {idea}
            </span>
            <div className="topic-idea-actions">
              <button
                type="button"
                className="chip-action-btn add-btn"
                onClick={() => onAddTopic(idea)}
                disabled={disabled}
                title="Add to topic list"
              >
                + Add
              </button>
              <button
                type="button"
                className="chip-action-btn copy-btn"
                onClick={() => handleCopy(idea, index)}
                title="Copy to clipboard"
              >
                {copiedIndex === index ? "✓" : "📋"}
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="topic-gen-footer-actions">
        <button
          type="button"
          className="btn-use-all"
          onClick={() => onReplaceAllTopics(topicIdeas.slice(0, 4).join(", "))}
          disabled={disabled}
        >
          Use Top 4 Ideas As Book Topics
        </button>
      </div>
    </div>
  );
}

function TopicInput({ value, onChange, disabled }) {
  return (
    <div className="topic-input-container">
      <label htmlFor="topics">Topics</label>
      <textarea
        id="topics"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="animals, space, human body, non metals, cars, planets"
        disabled={disabled}
        rows={4}
      />
    </div>
  );
}

function WordControls({
  status,
  isGenerating,
  hasPuzzles,
  historyCount,
  onOpenHistory,
  onGenerate,
  onClear,
  onPrint,
  progress,
}) {
  return (
    <div className="generate-controls">
      <div className="button-group">
        <button
          className="btn-primary"
          onClick={onGenerate}
          disabled={isGenerating}
        >
          {hasPuzzles ? "Regenerate" : "Generate Puzzle"}
        </button>
        <button
          type="button"
          className="btn-history-toggle"
          onClick={onOpenHistory}
          disabled={isGenerating}
          title="Open previously generated puzzle books"
        >
          📚 History {historyCount > 0 ? `(${historyCount})` : ""}
        </button>
        {hasPuzzles && (
          <>
            <button
              className="btn-secondary"
              onClick={onPrint}
              disabled={isGenerating}
            >
              Download PDF / Print
            </button>
            <button
              className="btn-outline"
              onClick={onClear}
              disabled={isGenerating}
            >
              Clear
            </button>
          </>
        )}
      </div>
      {progress && (
        <div className="progress-bar-wrap">
          <div className="progress-bar-header">
            <span>{progress.label}</span>
            <span>{Math.round((progress.done / progress.total) * 100)}%</span>
          </div>
          <div className="progress-bar-track">
            <div
              className="progress-bar-fill"
              style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
            />
          </div>
        </div>
      )}
      {status && <div className="status-text">{status}</div>}
    </div>
  );
}

function PuzzleGrid({ puzzle }) {
  return (
    <div className="puzzle-grid">
      {puzzle.grid.map((row, rowIndex) => (
        <div className="puzzle-row" key={`row-${rowIndex}`}>
          {row.map((letter, colIndex) => (
            <div
              className="puzzle-cell"
              key={`cell-${rowIndex}-${colIndex}`}
            >
              {letter}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function WordList({ words, onDeleteWord, disabled }) {
  return (
    <div className="word-list">
      {words.map((word, index) => (
        <div
          className={`word-item${word.length >= 10 ? " word-item-long" : ""}`}
          key={index}
        >
          <span className="checkbox" />
          <span className="word-text">{word}</span>
          {onDeleteWord && (
            <button
              type="button"
              className="word-delete-btn no-print"
              onClick={() => onDeleteWord(word)}
              disabled={disabled}
              title={`Replace "${word}" with a new word`}
            >
              ×
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function AgeCategorySelector({ selectedAge, onSelect, disabled }) {
  const CATEGORIES = [
    {
      id: "8-10",
      label: "8–10 Yrs",
      sub: "Kids / Beginner",
      desc: "Familiar words, simple spelling, 4–7 letters",
      icon: "🧒",
    },
    {
      id: "11-13",
      label: "11–13 Yrs",
      sub: "Middle / Intermediate",
      desc: "Moderate vocabulary, 5–9 letters",
      icon: "🧑",
    },
    {
      id: "14-16",
      label: "14–16 Yrs",
      sub: "Teens / Advanced",
      desc: "Challenging & tricky terms, 6–12 letters",
      icon: "🎓",
    },
  ];

  const current = CATEGORIES.find((c) => c.id === selectedAge) || CATEGORIES[1];

  return (
    <div className="age-category-controls">
      <div className="age-category-header">
        <label>Difficulty by Age Group (8–16 yrs)</label>
        <span className="age-category-badge">{current.label}</span>
      </div>
      <div className="age-category-cards">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`age-card ${selectedAge === cat.id ? "active" : ""}`}
            onClick={() => onSelect(cat.id)}
            disabled={disabled}
          >
            <span className="age-emoji">{cat.icon}</span>
            <strong className="age-title">{cat.label}</strong>
            <small className="age-sub">{cat.sub}</small>
          </button>
        ))}
      </div>
      <div className="age-desc-hint">
        💡 <strong>{current.label} ({current.sub}):</strong> {current.desc}. Strictly on-topic.
      </div>
    </div>
  );
}

function PuzzlePage({
  puzzle,
  pageNumber,
  tabIndex = 0,
  tabCount = 1,
  puzzleName,
  onDelete,
  onRegenerate,
  onDeleteWord,
  disabled,
  isHidden,
}) {
  const isHiddenMode = Boolean(isHidden || puzzle.isHidden);

  return (
    <div className="page-wrapper">
      {(onDelete || onRegenerate) && (
        <div className="puzzle-action-bar no-print">
          <span className="puzzle-action-title">
            Page {pageNumber}: <strong>{puzzle.topic}</strong>
            {isHiddenMode && (
              <span
                style={{
                  marginLeft: 8,
                  fontSize: "0.72rem",
                  background: "#000",
                  color: "#fff",
                  padding: "2px 6px",
                  borderRadius: 3,
                  fontWeight: 600,
                  textTransform: "uppercase",
                }}
              >
                Hidden ({puzzle.ageCategory ? `${puzzle.ageCategory} yrs` : "No Word List"})
              </span>
            )}
          </span>
          <div className="puzzle-action-btns">
            <button
              type="button"
              className="page-btn page-btn-regen"
              onClick={onRegenerate}
              disabled={disabled}
              title="Regenerate this topic's puzzle"
            >
              🔄 Regenerate
            </button>
            <button
              type="button"
              className="page-btn page-btn-delete"
              onClick={onDelete}
              disabled={disabled}
              title="Delete or replace this puzzle"
            >
              🗑️ Delete / Replace
            </button>
          </div>
        </div>
      )}
      <div className={`page puzzle-page ${pageNumber % 2 === 1 ? "recto" : "verso"}`}>
        <div
          className={`index-tab ${pageNumber % 2 === 1 ? "tab-right" : "tab-left"}`}
          style={{
            top: `${14 + (tabCount > 1 ? tabIndex / (tabCount - 1) : 0) * 168}mm`,
          }}
        />
        <div className="page-header puzzle-head">
          <div className="puzzle-num-block">
            <span className="puzzle-kicker">PUZZLE</span>
            <span className="puzzle-num">
              {String(pageNumber).padStart(2, "0")}
            </span>
          </div>
          <h1 className="topic-title">{puzzle.topic}</h1>
        </div>
        {puzzle.fact && (
          <div className="puzzle-fact-container">
            <div className="fact-body">
              <span className="fact-badge">DID YOU KNOW?</span>
              <p className="fact-text">{formatSingleFact(puzzle.fact)}</p>
            </div>
          </div>
        )}
        <div className="grid-container">
          <PuzzleGrid puzzle={puzzle} />
        </div>
        {isHiddenMode ? (
          <div className="hidden-search-container">
            <span className="hidden-mystery-badge">HIDDEN WORD SEARCH</span>
            <p className="hidden-mystery-text">
              Find the hidden words related to <strong>{puzzle.topic}</strong> in the puzzle grid! (No word list provided)
            </p>
            <div className="hidden-mystery-meta">
              <span>🎯 {puzzle.words?.length || 16} Mystery Words</span>
              {puzzle.ageCategory && <span>🧒 Ages {puzzle.ageCategory} Yrs</span>}
            </div>
          </div>
        ) : (
          <div className="word-list-container">
            <WordList
              words={puzzle.words}
              onDeleteWord={onDeleteWord}
              disabled={disabled}
            />
          </div>
        )}
        <div className="page-footer">{pageNumber}</div>
      </div>
    </div>
  );
}

function WordSolution({ puzzle, puzzleIndex }) {
  return (
    <div className="solution-container">
      <div className="solution-header">
        <span className="solution-page-ref">#{puzzleIndex + 1}</span>
      </div>
      <div className="solution-grid-wrapper">
        <div className="puzzle-grid solution-grid">
          {puzzle.grid.map((row, rowIndex) => (
            <div className="puzzle-row" key={`srow-${rowIndex}`}>
              {row.map((letter, colIndex) => (
                <div
                  className="puzzle-cell"
                  key={`scell-${rowIndex}-${colIndex}`}
                >
                  {letter}
                </div>
              ))}
            </div>
          ))}
          <svg
            className="solution-overlay"
            viewBox="0 0 15 15"
            preserveAspectRatio="none"
          >
            {puzzle.placements.map((placement, index) => {
              const x1 = placement.startCol + 0.5;
              const y1 = placement.startRow + 0.5;
              const x2 = placement.endCol + 0.5;
              const y2 = placement.endRow + 0.5;
              const dx = x2 - x1;
              const dy = y2 - y1;
              const cx = (x1 + x2) / 2;
              const cy = (y1 + y2) / 2;
              const length = Math.sqrt(dx * dx + dy * dy) + 0.8;
              const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
              return (
                <rect
                  key={`rect-${index}`}
                  x={cx - length / 2}
                  y={cy - 0.44}
                  width={length}
                  height={0.88}
                  rx={0.44}
                  ry={0.44}
                  fill="none"
                  stroke="#000"
                  strokeWidth="0.09"
                  transform={`rotate(${angle} ${cx} ${cy})`}
                />
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}

function WordSolutionsPage({ puzzles, pageNumber, startIndex }) {
  return (
    <div className="page solution-page">
      <div className="solutions-header">
        <h2 className="solutions-page-title">ANSWERS</h2>
      </div>
      <div className="solutions-grid">
        {puzzles.map((puzzle, index) => (
          <WordSolution puzzle={puzzle} puzzleIndex={startIndex + index} key={index} />
        ))}
      </div>
      <div className="page-footer">{pageNumber}</div>
    </div>
  );
}

function DeleteReplaceModal({
  puzzle,
  pageNumber,
  onClose,
  onDeleteOnly,
  onReplaceTopic,
  isReplacing,
}) {
  const [newTopic, setNewTopic] = useState("");

  const handleReplaceSubmit = (e) => {
    e.preventDefault();
    if (newTopic.trim()) {
      onReplaceTopic(newTopic.trim());
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Delete or Replace Puzzle</h3>
          <button className="modal-close-btn" onClick={onClose}>
            &times;
          </button>
        </div>
        <div className="modal-body">
          <p>
            You are managing <strong>Page {pageNumber}</strong> (Topic:{" "}
            <em>{puzzle.topic}</em>).
          </p>
          <p className="modal-subtext">Choose an option:</p>

          <form onSubmit={handleReplaceSubmit} className="modal-replace-form">
            <label htmlFor="modal-new-topic">
              <strong>Option 1: Replace with a new topic</strong>
            </label>
            <div className="modal-input-row">
              <input
                id="modal-new-topic"
                type="text"
                placeholder="e.g. Oceans, Dinosaurs, Robots..."
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value)}
                disabled={isReplacing}
                autoFocus
              />
              <button
                type="submit"
                className="btn-primary modal-action-btn"
                disabled={!newTopic.trim() || isReplacing}
              >
                {isReplacing ? "Generating..." : "Generate & Replace"}
              </button>
            </div>
          </form>

          <div className="modal-divider">
            <span>OR</span>
          </div>

          <div className="modal-delete-section">
            <label>
              <strong>Option 2: Delete and skip this page</strong>
            </label>
            <p className="modal-note">
              This page will be removed, and all subsequent page numbers &
              answer sheets will automatically re-align.
            </p>
            <button
              type="button"
              className="btn-danger modal-action-btn"
              onClick={onDeleteOnly}
              disabled={isReplacing}
            >
              🗑️ Delete & Recalculate Pages
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function WordPreview({
  puzzles,
  onDeletePuzzle,
  onRegeneratePuzzle,
  onDeleteWord,
  disabled,
  isHidden,
}) {
  if (puzzles.length === 0) return null;

  const solutionPages = [];
  for (let i = 0; i < puzzles.length; i += 4) {
    solutionPages.push(puzzles.slice(i, i + 4));
  }

  return (
    <div className="page-preview-container">
      <div className="print-area">
        {puzzles.map((puzzle, index) => (
          <PuzzlePage
            puzzle={puzzle}
            pageNumber={index + 1}
            tabIndex={index}
            tabCount={puzzles.length}
            key={`puzzle-${index}-${puzzle.topic}`}
            onDelete={() => onDeletePuzzle(index)}
            onRegenerate={() => onRegeneratePuzzle(index)}
            onDeleteWord={(word) => onDeleteWord(index, word)}
            disabled={disabled}
            isHidden={isHidden || puzzle.isHidden}
          />
        ))}
        {solutionPages.map((page, index) => (
          <WordSolutionsPage
            puzzles={page}
            pageNumber={puzzles.length + index + 1}
            startIndex={index * 4}
            key={`solution-${index}`}
          />
        ))}
      </div>
    </div>
  );
}

function SudokuControls({
  count,
  setCount,
  difficulty,
  setDifficulty,
  customTitle,
  setCustomTitle,
  status,
  isGenerating,
  hasPuzzles,
  onGenerate,
  onClear,
  onPrint,
  progress,
}) {
  return (
    <div className="sudoku-controls">
      <div className="control-group">
        <label htmlFor="sudoku-count">Number of Puzzles</label>
        <select
          id="sudoku-count"
          value={count}
          onChange={(event) => setCount(Number(event.target.value))}
          disabled={isGenerating}
          className="select-input"
        >
          <option value={1}>1 Puzzle</option>
          <option value={4}>4 Puzzles (1 solution page)</option>
          <option value={8}>8 Puzzles (2 solution pages)</option>
          <option value={12}>12 Puzzles (3 solution pages)</option>
          <option value={16}>16 Puzzles (4 solution pages)</option>
        </select>
      </div>

      <div className="control-group">
        <label htmlFor="sudoku-diff">Difficulty Level</label>
        <select
          id="sudoku-diff"
          value={difficulty}
          onChange={(event) => setDifficulty(event.target.value)}
          disabled={isGenerating}
          className="select-input"
        >
          <option value="easy">Easy (38 clues)</option>
          <option value="medium">Medium (32 clues)</option>
          <option value="hard">Hard (28 clues)</option>
          <option value="expert">Expert (24 clues)</option>
        </select>
      </div>

      <div className="control-group">
        <label htmlFor="sudoku-title">Custom Header Title (Optional)</label>
        <input
          id="sudoku-title"
          type="text"
          value={customTitle}
          onChange={(event) => setCustomTitle(event.target.value)}
          placeholder={`SUDOKU - ${difficulty.toUpperCase()}`}
          disabled={isGenerating}
          className="text-input"
        />
      </div>

      <div className="button-group">
        <button
          className="btn-primary"
          onClick={onGenerate}
          disabled={isGenerating}
        >
          {isGenerating ? "Generating..." : "Generate Sudoku Puzzles"}
        </button>
        {hasPuzzles && (
          <>
            <button
              className="btn-secondary"
              onClick={onPrint}
              disabled={isGenerating}
            >
              Download PDF (140x210)
            </button>
            <button
              className="btn-outline"
              onClick={onClear}
              disabled={isGenerating}
            >
              Clear
            </button>
          </>
        )}
      </div>
      {progress && (
        <div className="progress-bar-wrap">
          <div className="progress-bar-header">
            <span>{progress.label}</span>
            <span>{Math.round((progress.done / progress.total) * 100)}%</span>
          </div>
          <div className="progress-bar-track">
            <div
              className="progress-bar-fill"
              style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
            />
          </div>
        </div>
      )}
      {status && <div className="status-text">{status}</div>}
    </div>
  );
}

function SudokuGrid({ grid, size = "normal" }) {
  return (
    <div className={`sudoku-grid sudoku-grid-${size}`}>
      {grid.map((row, rowIndex) => (
        <div className="sudoku-row" key={`srow-${rowIndex}`}>
          {row.map((value, colIndex) => {
            const boxRight = (colIndex + 1) % 3 === 0 && colIndex < 8;
            const boxBottom = (rowIndex + 1) % 3 === 0 && rowIndex < 8;
            return (
              <div
                className={`sudoku-cell ${boxRight ? "border-box-right" : ""} ${
                  boxBottom ? "border-box-bottom" : ""
                }`}
                key={`scell-${rowIndex}-${colIndex}`}
              >
                {value !== 0 ? value : ""}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function SudokuPage({ puzzle, pageNumber }) {
  return (
    <div className="page sudoku-page">
      <div className="page-header sudoku-page-header">
        <span className="puzzle-label">#{puzzle.id}</span>
      </div>
      <div className="sudoku-container">
        <SudokuGrid grid={puzzle.puzzleGrid} size="normal" />
      </div>
      <div className="page-footer">{pageNumber}</div>
    </div>
  );
}

function SudokuSolution({ puzzle, puzzleIndex }) {
  return (
    <div className="solution-container">
      <div className="solution-header">
        <span className="solution-page-ref">#{puzzleIndex + 1}</span>
      </div>
      <div className="sudoku-solution-wrapper">
        <SudokuGrid grid={puzzle.solutionGrid} size="compact" />
      </div>
    </div>
  );
}

function SudokuSolutionsPage({ puzzles, pageNumber, startIndex }) {
  return (
    <div className="page solution-page">
      <div className="solutions-header">
        <h2 className="solutions-page-title">SUDOKU ANSWERS</h2>
      </div>
      <div className="solutions-grid">
        {puzzles.map((puzzle, index) => (
          <SudokuSolution puzzle={puzzle} puzzleIndex={startIndex + index} key={`sudoku-sol-${puzzle.id}`} />
        ))}
      </div>
      <div className="page-footer">{pageNumber}</div>
    </div>
  );
}

function SudokuPreview({ puzzles }) {
  if (puzzles.length === 0) return null;

  const solutionPages = [];
  for (let i = 0; i < puzzles.length; i += 4) {
    solutionPages.push(puzzles.slice(i, i + 4));
  }

  return (
    <div className="page-preview-container">
      <div className="print-area">
        {puzzles.map((puzzle, index) => (
          <SudokuPage
            puzzle={puzzle}
            pageNumber={index + 1}
            key={`sudoku-page-${puzzle.id}`}
          />
        ))}
        {solutionPages.map((page, index) => (
          <SudokuSolutionsPage
            puzzles={page}
            pageNumber={puzzles.length + index + 1}
            startIndex={index * 4}
            key={`sudoku-solution-page-${index}`}
          />
        ))}
      </div>
    </div>
  );
}

function getAgeDifficultyCounts(ageCategory) {
  if (ageCategory === "8-10") {
    return { easy: 7, medium: 6, hard: 3, tricky: 0 };
  }
  if (ageCategory === "14-16") {
    return { easy: 1, medium: 4, hard: 7, tricky: 4 };
  }
  // Default: 11-13
  return { easy: 4, medium: 6, hard: 4, tricky: 2 };
}

export default function App() {
  const [tab, setTab] = useState("words");

  const [topics, setTopics] = useState("");
  const [puzzles, setPuzzles] = useState([]);
  const [difficultyCounts, setDifficultyCounts] = useState({
    easy: 4,
    medium: 5,
    hard: 4,
    tricky: 3,
  });
  const [status, setStatus] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState(null);

  // Hidden Word Search State
  const [hiddenTopics, setHiddenTopics] = useState("");
  const [hiddenPuzzles, setHiddenPuzzles] = useState([]);
  const [hiddenAgeCategory, setHiddenAgeCategory] = useState("11-13");
  const [hiddenStatus, setHiddenStatus] = useState("");
  const [hiddenIsGenerating, setHiddenIsGenerating] = useState(false);
  const [pdfProgress, setPdfProgress] = useState(null);
  const [hiddenError, setHiddenError] = useState(null);
  const [hiddenHistory, setHiddenHistory] = useState(() =>
    loadSavedHistory(HIDDEN_HISTORY_STORAGE_KEY),
  );
  const [showHiddenHistoryModal, setShowHiddenHistoryModal] = useState(false);
  const [activeHiddenModalPuzzleIndex, setActiveHiddenModalPuzzleIndex] = useState(null);
  const [isReplacingHiddenPuzzle, setIsReplacingHiddenPuzzle] = useState(false);

  const [sudokuPuzzles, setSudokuPuzzles] = useState([]);
  const [sudokuCount, setSudokuCount] = useState(4);
  const [sudokuDifficulty, setSudokuDifficulty] = useState("medium");
  const [sudokuTitle, setSudokuTitle] = useState("");
  const [sudokuStatus, setSudokuStatus] = useState("");
  const [sudokuGenerating, setSudokuGenerating] = useState(false);
  const [sudokuError, setSudokuError] = useState(null);

  const [history, setHistory] = useState(() => loadSavedHistory());
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  // Sync latest puzzles and topics on initial load from history if empty
  useEffect(() => {
    if (puzzles.length === 0 && history.length > 0) {
      const latest = history[0];
      if (latest.puzzles && latest.puzzles.length > 0) {
        setPuzzles(latest.puzzles);
        setTopics(latest.topicsRaw || latest.topicsList?.join(", ") || "");
        setStatus(`Restored from history: "${latest.topicsSummary}" (${latest.puzzles.length} pages).`);
      }
    }
  }, []);

  useEffect(() => {
    if (hiddenPuzzles.length === 0 && hiddenHistory.length > 0) {
      const latest = hiddenHistory[0];
      if (latest.puzzles && latest.puzzles.length > 0) {
        setHiddenPuzzles(latest.puzzles);
        setHiddenTopics(latest.topicsRaw || latest.topicsList?.join(", ") || "");
        if (latest.ageCategory) setHiddenAgeCategory(latest.ageCategory);
        setHiddenStatus(`Restored from history: "${latest.topicsSummary}" (${latest.puzzles.length} pages).`);
      }
    }
  }, []);

  // Whenever puzzles change by user action (generation, delete, replace, regen), auto-save into history
  const recordToHistory = (newPuzzles, currentTopicsRaw) => {
    if (!newPuzzles || newPuzzles.length === 0) return;
    const topicsList = newPuzzles.map((p) => p.topic);
    const summary = topicsList.slice(0, 3).join(", ") + (topicsList.length > 3 ? "..." : "");
    const newEntry = {
      id: Date.now().toString(),
      timestamp: Date.now(),
      topicsSummary: summary,
      topicsRaw: currentTopicsRaw,
      topicsList,
      puzzles: newPuzzles,
    };

    setHistory((prev) => {
      // Keep up to 25 previous runs
      const updated = [newEntry, ...prev.filter((item) => item.topicsSummary !== summary)].slice(0, 25);
      saveHistoryToStorage(updated);
      return updated;
    });
  };

  const recordToHiddenHistory = (newPuzzles, currentTopicsRaw, ageCat = hiddenAgeCategory) => {
    if (!newPuzzles || newPuzzles.length === 0) return;
    const topicsList = newPuzzles.map((p) => p.topic);
    const summary = topicsList.slice(0, 3).join(", ") + (topicsList.length > 3 ? "..." : "");
    const newEntry = {
      id: Date.now().toString(),
      timestamp: Date.now(),
      topicsSummary: summary,
      topicsRaw: currentTopicsRaw,
      topicsList,
      ageCategory: ageCat,
      puzzles: newPuzzles,
    };

    setHiddenHistory((prev) => {
      const updated = [newEntry, ...prev.filter((item) => item.topicsSummary !== summary)].slice(0, 25);
      saveHistoryToStorage(updated, HIDDEN_HISTORY_STORAGE_KEY);
      return updated;
    });
  };

  const handleLoadHistoryEntry = (entry) => {
    if (!entry || !entry.puzzles) return;
    setPuzzles(entry.puzzles);
    setTopics(entry.topicsRaw || entry.topicsList?.join(", ") || "");
    setShowHistoryModal(false);
    setStatus(`Loaded "${entry.topicsSummary}" (${entry.puzzles.length} pages) from history. Ready to edit or export.`);
  };

  const handleDeleteHistoryEntry = (id) => {
    setHistory((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      saveHistoryToStorage(updated);
      return updated;
    });
  };

  const handleClearAllHistory = () => {
    if (window.confirm("Are you sure you want to clear all generation history?")) {
      setHistory([]);
      saveHistoryToStorage([]);
      setStatus("History cleared.");
    }
  };

  const handleLoadHiddenHistoryEntry = (entry) => {
    if (!entry || !entry.puzzles) return;
    setHiddenPuzzles(entry.puzzles);
    setHiddenTopics(entry.topicsRaw || entry.topicsList?.join(", ") || "");
    if (entry.ageCategory) setHiddenAgeCategory(entry.ageCategory);
    setShowHiddenHistoryModal(false);
    setHiddenStatus(`Loaded "${entry.topicsSummary}" (${entry.puzzles.length} pages) from history. Ready to edit or export.`);
  };

  const handleDeleteHiddenHistoryEntry = (id) => {
    setHiddenHistory((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      saveHistoryToStorage(updated, HIDDEN_HISTORY_STORAGE_KEY);
      return updated;
    });
  };

  const handleClearAllHiddenHistory = () => {
    if (window.confirm("Are you sure you want to clear all Hidden Word Search history?")) {
      setHiddenHistory([]);
      saveHistoryToStorage([], HIDDEN_HISTORY_STORAGE_KEY);
      setHiddenStatus("History cleared.");
    }
  };

  const [activeModalPuzzleIndex, setActiveModalPuzzleIndex] = useState(null);
  const [isReplacingPuzzle, setIsReplacingPuzzle] = useState(false);

  const buildSinglePuzzle = async (topic, difficultySettings) => {
    const result = await generateWords(topic, { difficultyCounts: difficultySettings });
    const words = Array.isArray(result) ? result : (result.words || []);
    const fact = (!Array.isArray(result) && result.fact) ? result.fact : "";

    if (words.length < 8) {
      throw new Error(`Expected at least 8 words for "${topic}", got ${words.length}`);
    }

    let puzzle = null;
    let attempt = 0;
    while (!puzzle && attempt < 25) {
      attempt++;
      const seed = hashString(topic + Date.now().toString() + attempt.toString());
      try {
        const candidate = generateWordSearch(topic.toUpperCase(), words, seed);
        if (validatePuzzle(candidate)) {
          puzzle = { ...candidate, fact };
        }
      } catch {
        // try next seed
      }
    }

    // Fallback: if very crowded, try fitting the best 14-15 words
    if (!puzzle && words.length > 10) {
      for (let count = words.length - 1; count >= 10 && !puzzle; count--) {
        const candidateWords = words.slice(0, count);
        for (let a = 0; a < 10 && !puzzle; a++) {
          const seed = hashString(topic + "fb" + count + a);
          try {
            const candidate = generateWordSearch(topic.toUpperCase(), candidateWords, seed);
            if (validatePuzzle(candidate)) {
              puzzle = { ...candidate, fact };
            }
          } catch {}
        }
      }
    }

    if (!puzzle) {
      throw new Error(`Could not fit words for "${topic}" into the grid.`);
    }

    return puzzle;
  };

  const handleGenerateWords = async () => {
    setError(null);
    const topicList = parseTopicsList(topics);

    if (topicList.length === 0) {
      setError("Please enter at least one topic.");
      return;
    }

    setIsGenerating(true);
    setPuzzles([]);

    const generated = [];
    try {
      for (let index = 0; index < topicList.length; index++) {
        const topic = topicList[index];
        setStatus(
          `Generating words for "${topic}" (${index + 1}/${topicList.length})...`,
        );

        const puzzle = await buildSinglePuzzle(topic, difficultyCounts);
        generated.push(puzzle);
      }

      setStatus("Creating solutions...");
      setPuzzles(generated);
      recordToHistory(generated, topics);
      setStatus("Ready (Saved to History)");
    } catch (err) {
      setError(err.message || "An unexpected error occurred.");
      setStatus("");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleAddTopicIdea = (newTopic) => {
    setTopics((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return newTopic;
      return `${trimmed}, ${newTopic}`;
    });
  };

  const handleClearWords = () => {
    setTopics("");
    setPuzzles([]);
    setStatus("");
    setError(null);
  };

  const handleDeletePuzzleOnly = (indexToDelete) => {
    const updated = puzzles.filter((_, i) => i !== indexToDelete);
    setPuzzles(updated);
    setActiveModalPuzzleIndex(null);
    recordToHistory(updated, topics);
    setStatus(`Puzzle removed. Page numbers updated (now ${updated.length} puzzle${updated.length === 1 ? "" : "s"}).`);
  };

  const handleReplacePuzzleTopic = async (indexToReplace, newTopicName) => {
    setIsReplacingPuzzle(true);
    setStatus(`Generating replacement puzzle for "${newTopicName}"...`);
    setError(null);

    try {
      const newPuzzle = await buildSinglePuzzle(newTopicName, difficultyCounts);
      const updated = [...puzzles];
      updated[indexToReplace] = newPuzzle;
      setPuzzles(updated);
      setActiveModalPuzzleIndex(null);
      recordToHistory(updated, topics);
      setStatus(`Replaced Page ${indexToReplace + 1} with "${newTopicName}".`);
    } catch (err) {
      setError(err.message || "Failed to replace puzzle topic.");
    } finally {
      setIsReplacingPuzzle(false);
    }
  };

  const handleRegenerateSinglePuzzle = async (indexToRegen) => {
    const currentTopic = puzzles[indexToRegen]?.topic;
    if (!currentTopic) return;

    setIsGenerating(true);
    setStatus(`Regenerating puzzle for "${currentTopic}"...`);
    setError(null);

    try {
      const newPuzzle = await buildSinglePuzzle(currentTopic, difficultyCounts);
      const updated = [...puzzles];
      updated[indexToRegen] = newPuzzle;
      setPuzzles(updated);
      recordToHistory(updated, topics);
      setStatus(`Regenerated puzzle for "${currentTopic}".`);
    } catch (err) {
      setError(err.message || "Failed to regenerate puzzle.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDeleteSingleWord = async (puzzleIndex, wordToDelete) => {
    const targetPuzzle = puzzles[puzzleIndex];
    if (!targetPuzzle) return;

    setIsGenerating(true);
    setStatus(`Replacing "${wordToDelete}" in ${targetPuzzle.topic}...`);
    setError(null);

    // Track excluded words for this puzzle
    const existingExcluded = targetPuzzle.excludedWords || [];
    const updatedExcluded = [...new Set([...existingExcluded, wordToDelete, ...targetPuzzle.words])];

    try {
      // Fetch fresh candidate words excluding deleted word and current words
      const result = await generateWords(targetPuzzle.topic, {
        difficultyCounts,
        exclude: updatedExcluded,
      });

      const candidateWords = Array.isArray(result) ? result : (result.words || []);
      const newWord = candidateWords.find(
        (w) => !targetPuzzle.words.includes(w) && !updatedExcluded.includes(w),
      );

      let newGridPuzzle;
      if (newWord) {
        // Swap ONLY this single word in the grid, preserving all other word positions & letters
        newGridPuzzle = replaceWordInPuzzle(targetPuzzle, wordToDelete, newWord);
        newGridPuzzle.excludedWords = updatedExcluded;
        newGridPuzzle.fact = targetPuzzle.fact || "";
      } else {
        // If no additional word is found, keep the remaining words
        const remainingWords = targetPuzzle.words.filter((w) => w !== wordToDelete);
        const seed = hashString(targetPuzzle.topic + Date.now().toString());
        newGridPuzzle = generateWordSearch(targetPuzzle.topic.toUpperCase(), remainingWords, seed);
        newGridPuzzle.excludedWords = updatedExcluded;
        newGridPuzzle.fact = targetPuzzle.fact || "";
      }

      const updatedPuzzles = [...puzzles];
      updatedPuzzles[puzzleIndex] = newGridPuzzle;
      setPuzzles(updatedPuzzles);
      recordToHistory(updatedPuzzles, topics);
      setStatus(newWord ? `Replaced "${wordToDelete}" with "${newWord}".` : `Removed "${wordToDelete}".`);
    } catch (err) {
      setError(err.message || `Failed to replace word "${wordToDelete}".`);
      setStatus("");
    } finally {
      setIsGenerating(false);
    }
  };

  const buildSingleHiddenPuzzle = async (topic, ageCat) => {
    const diffCounts = getAgeDifficultyCounts(ageCat);
    const result = await generateWords(topic, {
      difficultyCounts: diffCounts,
      ageCategory: ageCat,
    });
    const words = Array.isArray(result) ? result : (result.words || []);
    const fact = (!Array.isArray(result) && result.fact) ? result.fact : "";

    if (words.length < 8) {
      throw new Error(`Expected at least 8 words for "${topic}", got ${words.length}`);
    }

    let puzzle = null;
    let attempt = 0;
    while (!puzzle && attempt < 25) {
      attempt++;
      const seed = hashString(topic + Date.now().toString() + attempt.toString());
      try {
        const candidate = generateWordSearch(topic.toUpperCase(), words, seed);
        if (validatePuzzle(candidate)) {
          puzzle = { ...candidate, fact, isHidden: true, ageCategory: ageCat };
        }
      } catch {
        // try next seed
      }
    }

    // Fallback: if very crowded, try fitting the best 14-15 words
    if (!puzzle && words.length > 10) {
      for (let count = words.length - 1; count >= 10 && !puzzle; count--) {
        const candidateWords = words.slice(0, count);
        for (let a = 0; a < 10 && !puzzle; a++) {
          const seed = hashString(topic + "fb" + count + a);
          try {
            const candidate = generateWordSearch(topic.toUpperCase(), candidateWords, seed);
            if (validatePuzzle(candidate)) {
              puzzle = { ...candidate, fact, isHidden: true, ageCategory: ageCat };
            }
          } catch {}
        }
      }
    }

    if (!puzzle) {
      throw new Error(`Could not fit words for "${topic}" into the grid.`);
    }

    return puzzle;
  };

  const handleGenerateHiddenWords = async () => {
    setHiddenError(null);
    const topicList = parseTopicsList(hiddenTopics);

    if (topicList.length === 0) {
      setHiddenError("Please enter at least one topic.");
      return;
    }

    setHiddenIsGenerating(true);
    setHiddenPuzzles([]);

    const generated = [];
    try {
      for (let index = 0; index < topicList.length; index++) {
        const topic = topicList[index];
        setHiddenStatus(
          `Generating words for "${topic}" [Age: ${hiddenAgeCategory}] (${index + 1}/${topicList.length})...`,
        );

        const puzzle = await buildSingleHiddenPuzzle(topic, hiddenAgeCategory);
        generated.push(puzzle);
      }

      setHiddenStatus("Creating solutions...");
      setHiddenPuzzles(generated);
      recordToHiddenHistory(generated, hiddenTopics, hiddenAgeCategory);
      setHiddenStatus("Ready (Saved to History)");
    } catch (err) {
      setHiddenError(err.message || "An unexpected error occurred.");
      setHiddenStatus("");
    } finally {
      setHiddenIsGenerating(false);
    }
  };

  const handleAddHiddenTopicIdea = (newTopic) => {
    setHiddenTopics((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return newTopic;
      return `${trimmed}, ${newTopic}`;
    });
  };

  const handleClearHiddenWords = () => {
    setHiddenTopics("");
    setHiddenPuzzles([]);
    setHiddenStatus("");
    setHiddenError(null);
  };

  const handleDeleteHiddenPuzzleOnly = (indexToDelete) => {
    const updated = hiddenPuzzles.filter((_, i) => i !== indexToDelete);
    setHiddenPuzzles(updated);
    setActiveHiddenModalPuzzleIndex(null);
    recordToHiddenHistory(updated, hiddenTopics, hiddenAgeCategory);
    setHiddenStatus(`Puzzle removed. (now ${updated.length} puzzle${updated.length === 1 ? "" : "s"}).`);
  };

  const handleReplaceHiddenPuzzleTopic = async (indexToReplace, newTopicName) => {
    setIsReplacingHiddenPuzzle(true);
    setHiddenStatus(`Generating replacement puzzle for "${newTopicName}"...`);
    setHiddenError(null);

    try {
      const newPuzzle = await buildSingleHiddenPuzzle(newTopicName, hiddenAgeCategory);
      const updated = [...hiddenPuzzles];
      updated[indexToReplace] = newPuzzle;
      setHiddenPuzzles(updated);
      setActiveHiddenModalPuzzleIndex(null);
      recordToHiddenHistory(updated, hiddenTopics, hiddenAgeCategory);
      setHiddenStatus(`Replaced Page ${indexToReplace + 1} with "${newTopicName}".`);
    } catch (err) {
      setHiddenError(err.message || "Failed to replace puzzle topic.");
    } finally {
      setIsReplacingHiddenPuzzle(false);
    }
  };

  const handleRegenerateSingleHiddenPuzzle = async (indexToRegen) => {
    const currentTopic = hiddenPuzzles[indexToRegen]?.topic;
    if (!currentTopic) return;

    setHiddenIsGenerating(true);
    setHiddenStatus(`Regenerating puzzle for "${currentTopic}"...`);
    setHiddenError(null);

    try {
      const targetAge = hiddenPuzzles[indexToRegen]?.ageCategory || hiddenAgeCategory;
      const newPuzzle = await buildSingleHiddenPuzzle(currentTopic, targetAge);
      const updated = [...hiddenPuzzles];
      updated[indexToRegen] = newPuzzle;
      setHiddenPuzzles(updated);
      recordToHiddenHistory(updated, hiddenTopics, targetAge);
      setHiddenStatus(`Regenerated puzzle for "${currentTopic}".`);
    } catch (err) {
      setHiddenError(err.message || "Failed to regenerate puzzle.");
    } finally {
      setHiddenIsGenerating(false);
    }
  };

  const handleDeleteSingleHiddenWord = async (puzzleIndex, wordToDelete) => {
    const targetPuzzle = hiddenPuzzles[puzzleIndex];
    if (!targetPuzzle) return;

    setHiddenIsGenerating(true);
    setHiddenStatus(`Replacing "${wordToDelete}" in ${targetPuzzle.topic}...`);
    setHiddenError(null);

    const targetAge = targetPuzzle.ageCategory || hiddenAgeCategory;
    const diffCounts = getAgeDifficultyCounts(targetAge);

    const existingExcluded = targetPuzzle.excludedWords || [];
    const updatedExcluded = [...new Set([...existingExcluded, wordToDelete, ...targetPuzzle.words])];

    try {
      const result = await generateWords(targetPuzzle.topic, {
        difficultyCounts: diffCounts,
        ageCategory: targetAge,
        exclude: updatedExcluded,
      });

      const candidateWords = Array.isArray(result) ? result : (result.words || []);
      const newWord = candidateWords.find(
        (w) => !targetPuzzle.words.includes(w) && !updatedExcluded.includes(w),
      );

      let newGridPuzzle;
      if (newWord) {
        newGridPuzzle = replaceWordInPuzzle(targetPuzzle, wordToDelete, newWord);
        newGridPuzzle.excludedWords = updatedExcluded;
        newGridPuzzle.fact = targetPuzzle.fact || "";
        newGridPuzzle.isHidden = true;
        newGridPuzzle.ageCategory = targetAge;
      } else {
        const remainingWords = targetPuzzle.words.filter((w) => w !== wordToDelete);
        const seed = hashString(targetPuzzle.topic + Date.now().toString());
        newGridPuzzle = generateWordSearch(targetPuzzle.topic.toUpperCase(), remainingWords, seed);
        newGridPuzzle.excludedWords = updatedExcluded;
        newGridPuzzle.fact = targetPuzzle.fact || "";
        newGridPuzzle.isHidden = true;
        newGridPuzzle.ageCategory = targetAge;
      }

      const updatedPuzzles = [...hiddenPuzzles];
      updatedPuzzles[puzzleIndex] = newGridPuzzle;
      setHiddenPuzzles(updatedPuzzles);
      recordToHiddenHistory(updatedPuzzles, hiddenTopics, targetAge);
      setHiddenStatus(newWord ? `Replaced "${wordToDelete}" with "${newWord}".` : `Removed "${wordToDelete}".`);
    } catch (err) {
      setHiddenError(err.message || `Failed to replace word "${wordToDelete}".`);
      setHiddenStatus("");
    } finally {
      setHiddenIsGenerating(false);
    }
  };

  const handleGenerateSudoku = () => {
    setSudokuGenerating(true);
    setSudokuStatus("Generating Sudoku puzzles...");
    setSudokuError(null);

    setTimeout(() => {
      try {
        const generated = [];
        for (let id = 1; id <= sudokuCount; id++) {
          const title =
            sudokuTitle.trim() || `SUDOKU - ${sudokuDifficulty.toUpperCase()}`;
          generated.push(generateSudoku(id, sudokuDifficulty, title));
        }
        setSudokuPuzzles(generated);
        setSudokuStatus(
          `Generated ${sudokuCount} Sudoku puzzle(s)! Ready to export.`,
        );
      } catch (err) {
        setSudokuError(err.message || "Failed to generate Sudoku.");
        setSudokuStatus("");
      } finally {
        setSudokuGenerating(false);
      }
    }, 60);
  };

  const handleClearSudoku = () => {
    setSudokuPuzzles([]);
    setSudokuStatus("");
    setSudokuError(null);
  };

  // One-click download: each page is captured as an image into a 140x210mm PDF.
  // Print-ready vector output (bleed, crop marks, index tabs) comes from `npm run book`.
  const downloadPdf = async (filename) => {
    const pages = document.querySelectorAll(".page");
    if (pages.length === 0) {
      const setErr =
        tab === "words" ? setError : tab === "hidden" ? setHiddenError : setSudokuError;
      setErr("Nothing to download yet. Generate puzzles first.");
      return;
    }
    const progressKey = tab;
    const total = pages.length;
    const reportProgress = (done, label) =>
      setPdfProgress({ key: progressKey, done, total, label });

    const setActiveStatus =
      tab === "words"
        ? setStatus
        : tab === "hidden"
        ? setHiddenStatus
        : setSudokuStatus;
    const setActiveError =
      tab === "words"
        ? setError
        : tab === "hidden"
        ? setHiddenError
        : setSudokuError;
    const setActiveGenerating =
      tab === "words"
        ? setIsGenerating
        : tab === "hidden"
        ? setHiddenIsGenerating
        : setSudokuGenerating;

    setActiveGenerating(true);
    setActiveStatus("Generating PDF (140x210mm)...");
    reportProgress(0, "Preparing PDF");
    document.body.classList.add("exporting");

    try {
      // Sheet = 140x210 trim + 3mm bleed + 10mm slug (166x236mm); trim sits at 13mm.
      const SHEET_W = 166;
      const SHEET_H = 236;
      const OFFSET = 13;
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: [SHEET_W, SHEET_H],
      });

      for (let index = 0; index < pages.length; index++) {
        reportProgress(index, `Rendering page ${index + 1} of ${total}`);
        // Let the browser paint the progress bar before the heavy work.
        await new Promise((resolve) => setTimeout(resolve, 0));
        const pageEl = pages[index];
        const canvas = await html2canvas(pageEl, {
          scale: 3,
          useCORS: true,
          backgroundColor: "#ffffff",
        });
        const image = canvas.toDataURL("image/jpeg", 1.0);
        if (index > 0) {
          pdf.addPage([SHEET_W, SHEET_H], "portrait");
        }
        pdf.addImage(image, "JPEG", OFFSET, OFFSET, 140, 210);

        // Index tabs: vector rectangles, drawn across the trim edge into the bleed.
        const pr = pageEl.getBoundingClientRect();
        const scale = 140 / pr.width;
        pdf.setFillColor(0, 0, 0);
        pageEl.querySelectorAll(".index-tab").forEach((tabEl) => {
          const r = tabEl.getBoundingClientRect();
          pdf.rect(
            OFFSET + (r.left - pr.left) * scale,
            OFFSET + (r.top - pr.top) * scale,
            r.width * scale,
            r.height * scale,
            "F",
          );
        });

        // Crop marks: 5mm long, 0.2mm thick, starting 3mm outside the trim.
        pdf.setDrawColor(0, 0, 0);
        pdf.setLineWidth(0.2);
        const corners = [
          [OFFSET, OFFSET, -1, -1],
          [OFFSET + 140, OFFSET, 1, -1],
          [OFFSET, OFFSET + 210, -1, 1],
          [OFFSET + 140, OFFSET + 210, 1, 1],
        ];
        corners.forEach(([x, y, dx, dy]) => {
          pdf.line(x + dx * 3, y, x + dx * 8, y);
          pdf.line(x, y + dy * 3, x, y + dy * 8);
        });
      }

      reportProgress(total, "Saving file");
      pdf.save(filename);
      setActiveStatus("PDF downloaded successfully!");
    } catch (err) {
      console.error(err);
      setActiveError("Failed to generate PDF: " + err.message);
      setActiveStatus("");
    } finally {
      document.body.classList.remove("exporting");
      setPdfProgress(null);
      setActiveGenerating(false);
    }
  };

  return (
    <div className="app-container">
      <div className="sidebar no-print">
        <nav className="sidebar-nav">
          <button
            className={`nav-tab ${tab === "words" ? "active" : ""}`}
            onClick={() => setTab("words")}
          >
            Word Search
          </button>
          <button
            className={`nav-tab ${tab === "hidden" ? "active" : ""}`}
            onClick={() => setTab("hidden")}
          >
            Hidden Word Search
          </button>
          <button
            className={`nav-tab ${tab === "sudoku" ? "active" : ""}`}
            onClick={() => setTab("sudoku")}
          >
            Sudoku
          </button>
        </nav>

        {tab === "words" ? (
          <>
            <header>
              <h1>WORD SEARCH GENERATOR</h1>
              <p>Create printable word-search puzzle books from any topic.</p>
            </header>
            <main>
              {error && <div className="error-message">{error}</div>}
              <TopicInspirationGenerator
                onAddTopic={handleAddTopicIdea}
                onReplaceAllTopics={setTopics}
                disabled={isGenerating}
              />
              <TopicInput
                value={topics}
                onChange={setTopics}
                disabled={isGenerating}
              />
              <DifficultyDistributionControls
                difficultyCounts={difficultyCounts}
                onChange={setDifficultyCounts}
                disabled={isGenerating}
              />
              <WordControls
                status={status}
                isGenerating={isGenerating}
                hasPuzzles={puzzles.length > 0}
                historyCount={history.length}
                onOpenHistory={() => setShowHistoryModal(true)}
                onGenerate={handleGenerateWords}
                onClear={handleClearWords}
                onPrint={() => downloadPdf("word-search-puzzles.pdf")}
                progress={pdfProgress?.key === "words" ? pdfProgress : null}
              />
            </main>
          </>
        ) : tab === "hidden" ? (
          <>
            <header>
              <h1>HIDDEN WORD SEARCH</h1>
              <p>Mystery word search puzzles without word lists below the grid.</p>
            </header>
            <main>
              {hiddenError && <div className="error-message">{hiddenError}</div>}
              <TopicInspirationGenerator
                onAddTopic={handleAddHiddenTopicIdea}
                onReplaceAllTopics={setHiddenTopics}
                disabled={hiddenIsGenerating}
              />
              <TopicInput
                value={hiddenTopics}
                onChange={setHiddenTopics}
                disabled={hiddenIsGenerating}
              />
              <AgeCategorySelector
                selectedAge={hiddenAgeCategory}
                onSelect={setHiddenAgeCategory}
                disabled={hiddenIsGenerating}
              />
              <WordControls
                status={hiddenStatus}
                isGenerating={hiddenIsGenerating}
                hasPuzzles={hiddenPuzzles.length > 0}
                historyCount={hiddenHistory.length}
                onOpenHistory={() => setShowHiddenHistoryModal(true)}
                onGenerate={handleGenerateHiddenWords}
                onClear={handleClearHiddenWords}
                onPrint={() => downloadPdf("hidden-word-search-puzzles.pdf")}
                progress={pdfProgress?.key === "hidden" ? pdfProgress : null}
              />
            </main>
          </>
        ) : (
          <>
            <header>
              <h1>SUDOKU GENERATOR</h1>
              <p>Create printable 9x9 Sudoku puzzle books with answer keys.</p>
            </header>
            <main>
              {sudokuError && (
                <div className="error-message">{sudokuError}</div>
              )}
              <SudokuControls
                count={sudokuCount}
                setCount={setSudokuCount}
                difficulty={sudokuDifficulty}
                setDifficulty={setSudokuDifficulty}
                customTitle={sudokuTitle}
                setCustomTitle={setSudokuTitle}
                status={sudokuStatus}
                isGenerating={sudokuGenerating}
                hasPuzzles={sudokuPuzzles.length > 0}
                onGenerate={handleGenerateSudoku}
                onClear={handleClearSudoku}
                onPrint={() => downloadPdf("sudoku-puzzles.pdf")}
                progress={pdfProgress?.key === "sudoku" ? pdfProgress : null}
              />
            </main>
          </>
        )}
      </div>

      <div className="preview-area">
        {tab === "words" ? (
          <>
            <WordPreview
              puzzles={puzzles}
              onDeletePuzzle={(index) => setActiveModalPuzzleIndex(index)}
              onRegeneratePuzzle={handleRegenerateSinglePuzzle}
              onDeleteWord={handleDeleteSingleWord}
              disabled={isGenerating || isReplacingPuzzle}
            />
            {activeModalPuzzleIndex !== null && puzzles[activeModalPuzzleIndex] && (
              <DeleteReplaceModal
                puzzle={puzzles[activeModalPuzzleIndex]}
                pageNumber={activeModalPuzzleIndex + 1}
                onClose={() => setActiveModalPuzzleIndex(null)}
                onDeleteOnly={() => handleDeletePuzzleOnly(activeModalPuzzleIndex)}
                onReplaceTopic={(newTopic) =>
                  handleReplacePuzzleTopic(activeModalPuzzleIndex, newTopic)
                }
                isReplacing={isReplacingPuzzle}
              />
            )}
            {showHistoryModal && (
              <HistoryModal
                history={history}
                onLoadEntry={handleLoadHistoryEntry}
                onDeleteEntry={handleDeleteHistoryEntry}
                onClearAll={handleClearAllHistory}
                onClose={() => setShowHistoryModal(false)}
              />
            )}
          </>
        ) : tab === "hidden" ? (
          <>
            <WordPreview
              puzzles={hiddenPuzzles}
              onDeletePuzzle={(index) => setActiveHiddenModalPuzzleIndex(index)}
              onRegeneratePuzzle={handleRegenerateSingleHiddenPuzzle}
              onDeleteWord={handleDeleteSingleHiddenWord}
              disabled={hiddenIsGenerating || isReplacingHiddenPuzzle}
              isHidden={true}
            />
            {activeHiddenModalPuzzleIndex !== null && hiddenPuzzles[activeHiddenModalPuzzleIndex] && (
              <DeleteReplaceModal
                puzzle={hiddenPuzzles[activeHiddenModalPuzzleIndex]}
                pageNumber={activeHiddenModalPuzzleIndex + 1}
                onClose={() => setActiveHiddenModalPuzzleIndex(null)}
                onDeleteOnly={() => handleDeleteHiddenPuzzleOnly(activeHiddenModalPuzzleIndex)}
                onReplaceTopic={(newTopic) =>
                  handleReplaceHiddenPuzzleTopic(activeHiddenModalPuzzleIndex, newTopic)
                }
                isReplacing={isReplacingHiddenPuzzle}
              />
            )}
            {showHiddenHistoryModal && (
              <HistoryModal
                history={hiddenHistory}
                onLoadEntry={handleLoadHiddenHistoryEntry}
                onDeleteEntry={handleDeleteHiddenHistoryEntry}
                onClearAll={handleClearAllHiddenHistory}
                onClose={() => setShowHiddenHistoryModal(false)}
              />
            )}
          </>
        ) : (
          <SudokuPreview puzzles={sudokuPuzzles} />
        )}
      </div>
    </div>
  );
}
