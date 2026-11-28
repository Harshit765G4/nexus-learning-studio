
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

// Usage:
// node scripts/validate-question-bank.mjs [seed-file] [config-file]
const INPUT = path.resolve(ROOT, process.argv[2] || "src/data/seed.json");
const CONFIG_PATH = path.resolve(
  ROOT,
  process.argv[3] || "src/data/validation-config.json"
);
const REPORT_DIR = path.resolve(ROOT, "reports");

const REQUIRED_FIELDS = [
  "id",
  "subjectId",
  "topic",
  "difficulty",
  "type",
  "question",
  "options",
  "correctAnswer",
  "explanation",
  "hint"
];

const VALID_DIFFICULTIES = ["Basic", "Medium", "Hard", "Expert"];
const VALID_TYPES = ["mcq", "code"];

const DEFAULT_SIMILARITY = {
  stemThreshold: 0.91,
  optionThreshold: 0.90
};

const DEFAULT_PATTERN_WARNING_COUNT = 15;
const DEFAULT_DIFFICULTY_TOLERANCE = 1.2;
const DEFAULT_MIN_SAMPLE_SIZE = 50;

const duplicateCandidateKeys = new Set();

const report = {
  generatedAt: new Date().toISOString(),
  input: INPUT,
  config: CONFIG_PATH,
  summary: {
    subjects: 0,
    questions: 0,
    errors: 0,
    warnings: 0
  },
  subjectStats: {},
  errors: [],
  warnings: [],
  duplicateCandidates: [],
  difficultyDistribution: {},
  topicCoverage: {}
};

// ============================================================
// REPORT HELPERS
// ============================================================

function addError(code, message, questionId = null) {
  report.errors.push({ code, message, questionId });
}

function addWarning(code, message, questionId = null) {
  report.warnings.push({ code, message, questionId });
}

// ============================================================
// TEXT NORMALIZATION
// ============================================================

// Exact option normalization.
//
// IMPORTANT:
// Preserve numbers, operators, parentheses and punctuation.
// Do not use normalizeText() for duplicate-option checking.
//
// For example, these must remain different:
//   P(A) + P(B)
//   P(A) × P(B)
//   -0.6
//   0.6

function normalizeOption(value) {
  return String(value ?? "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[‐‑‒–—−﹣－]/gu, "-")
    .replace(/[‘’]/gu, "'")
    .replace(/[“”]/gu, '"')
    .replace(/\s*([=<>≤≥≈≠+*/^×÷(),{}\[\]])\s*/gu, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

// Natural-language normalization for question stems.
// Numbers are retained, but punctuation is removed.

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function tokenizeText(value) {
  const normalized = normalizeText(value);

  return normalized
    ? normalized.split(" ").filter(Boolean)
    : [];
}

// ============================================================
// TEXT SIMILARITY
// ============================================================

function setJaccard(tokensA, tokensB) {
  const A = new Set(tokensA);
  const B = new Set(tokensB);

  if (!A.size || !B.size) return 0;

  const intersection = [...A].filter(token => B.has(token)).length;
  const union = new Set([...A, ...B]).size;

  return intersection / union;
}

function ngramSimilarity(tokensA, tokensB, n = 2) {
  function makeNgrams(tokens) {
    const grams = new Set();

    for (let i = 0; i <= tokens.length - n; i++) {
      grams.add(tokens.slice(i, i + n).join(" "));
    }

    return grams;
  }

  const A = makeNgrams(tokensA);
  const B = makeNgrams(tokensB);

  // Handle short strings without considering two empty
  // n-gram sets automatically identical.

  if (!A.size || !B.size) {
    return tokensA.join(" ") === tokensB.join(" ") ? 1 : 0;
  }

  const common = [...A].filter(gram => B.has(gram)).length;

  return (2 * common) / (A.size + B.size);
}

function combinedTextSimilarity(a, b) {
  const tokensA = tokenizeText(a);
  const tokensB = tokenizeText(b);

  if (!tokensA.length || !tokensB.length) return 0;

  return (
    setJaccard(tokensA, tokensB) * 0.6 +
    ngramSimilarity(tokensA, tokensB, 2) * 0.4
  );
}

// ============================================================
// ANSWER OPTION SIMILARITY
// ============================================================

// Only ordinary prose is checked using natural-language similarity.
//
// Excluded:
// - Numeric answers
// - Mathematical expressions
// - Code fragments
// - Symbolic expressions
// - Short answers

function isComparableProseOption(value) {
  if (typeof value !== "string") return false;

  const text = value.trim();

  if (!text) return false;

  if (/[\d=<>≤≥≈≠+*/^×÷%\\()[\]{}]/u.test(text)) {
    return false;
  }

  if (!/^[\p{L}\p{M}\s,.;:'’"!?-]+$/u.test(text)) {
    return false;
  }

  const words = text.match(/[\p{L}\p{M}]+/gu) ?? [];

  return words.length >= 4;
}

function optionSimilarity(a, b) {
  const tokenize = value =>
    String(value)
      .normalize("NFC")
      .toLowerCase()
      .match(/[\p{L}\p{M}]+/gu) ?? [];

  const tokensA = tokenize(a);
  const tokensB = tokenize(b);

  if (!tokensA.length || !tokensB.length) return 0;

  const jaccard = setJaccard(tokensA, tokensB);

  function bigrams(items) {
    const result = new Set();

    for (let i = 0; i < items.length - 1; i++) {
      result.add(`${items[i]} ${items[i + 1]}`);
    }

    return result;
  }

  const A = bigrams(tokensA);
  const B = bigrams(tokensB);

  let dice = 0;

  if (A.size && B.size) {
    const common = [...A].filter(gram => B.has(gram)).length;

    dice = (2 * common) / (A.size + B.size);
  } else if (tokensA.join(" ") === tokensB.join(" ")) {
    dice = 1;
  }

  return 0.6 * jaccard + 0.4 * dice;
}

// ============================================================
// CODE NORMALIZATION AND SIMILARITY
// ============================================================

// Tokenize code without discarding:
// - Numeric literals
// - Operators
// - Identifiers
// - String values
//
// Single-quoted and double-quoted strings with the same content
// are normalized to the same token.

function tokenizeCode(value) {
  const source = String(value ?? "").replace(/\r\n?/g, "\n");

  const pattern =
    /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|[A-Za-z_$][\w$]*|\d+(?:\.\d+)?|===|!==|==|!=|<=|>=|\*\*|\/\/|->|=>|[^\s]/g;

  const matches = source.match(pattern) ?? [];

  return matches.map(token => {
    const first = token[0];
    const last = token[token.length - 1];

    const isQuotedString =
      (first === '"' && last === '"') ||
      (first === "'" && last === "'") ||
      (first === "`" && last === "`");

    return isQuotedString
      ? `STRING:${token.slice(1, -1)}`
      : token;
  });
}

function codeFingerprint(value) {
  return tokenizeCode(value).join("\u241f");
}

function codeSimilarity(a, b) {
  const tokensA = tokenizeCode(a);
  const tokensB = tokenizeCode(b);

  if (!tokensA.length || !tokensB.length) return 0;

  return (
    setJaccard(tokensA, tokensB) * 0.6 +
    ngramSimilarity(tokensA, tokensB, 2) * 0.4
  );
}

// ============================================================
// SUBJECT-SPECIFIC CONFIGURATION
// ============================================================

function getSubjectConfig(config, subjectId) {
  const override = config.subjectOverrides?.[subjectId] ?? {};

  const baseSimilarity = config.similarity ?? {};
  const overrideSimilarity = override.similarity ?? {};

  const basePatterns = config.patterns ?? {};
  const overridePatterns = override.patterns ?? {};

  const stemThreshold = Number(
    overrideSimilarity.stemThreshold ??
    baseSimilarity.stemThreshold ??
    DEFAULT_SIMILARITY.stemThreshold
  );

  const optionThreshold = Number(
    overrideSimilarity.optionThreshold ??
    baseSimilarity.optionThreshold ??
    DEFAULT_SIMILARITY.optionThreshold
  );

  const warningCount = Number(
    overridePatterns.warningCount ??
    basePatterns.warningCount ??
    DEFAULT_PATTERN_WARNING_COUNT
  );

  const difficultyTolerance = Number(
    override.difficultyTolerance ??
    config.difficultyTargets?.tolerancePercentagePoints ??
    DEFAULT_DIFFICULTY_TOLERANCE
  );

  return {
    similarity: {
      stemThreshold: Number.isFinite(stemThreshold)
        ? Math.min(1, Math.max(0, stemThreshold))
        : DEFAULT_SIMILARITY.stemThreshold,

      optionThreshold: Number.isFinite(optionThreshold)
        ? Math.min(1, Math.max(0, optionThreshold))
        : DEFAULT_SIMILARITY.optionThreshold
    },

    patterns: {
      warningCount:
        Number.isInteger(warningCount) && warningCount > 0
          ? warningCount
          : DEFAULT_PATTERN_WARNING_COUNT
    },

    difficultyTolerance:
      Number.isFinite(difficultyTolerance) && difficultyTolerance >= 0
        ? difficultyTolerance
        : DEFAULT_DIFFICULTY_TOLERANCE
  };
}

// ============================================================
// STRUCTURE VALIDATION
// ============================================================

function validateStructure(data) {
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    addError("INVALID_ROOT", "Root must be a JSON object.");

    return false;
  }

  if (!Array.isArray(data.subjects)) {
    addError("INVALID_SUBJECTS", "subjects must be an array.");
  }

  if (!Array.isArray(data.questions)) {
    addError("INVALID_QUESTIONS", "questions must be an array.");
  }

  return (
    Array.isArray(data.subjects) &&
    Array.isArray(data.questions)
  );
}

// ============================================================
// SUBJECT VALIDATION
// ============================================================

function validateSubjects(subjects) {
  const ids = new Set();

  for (const [index, subject] of subjects.entries()) {
    if (
      !subject ||
      typeof subject !== "object" ||
      Array.isArray(subject)
    ) {
      addError(
        "INVALID_SUBJECT",
        `Subject ${index + 1} must be an object.`
      );

      continue;
    }

    if (
      typeof subject.id !== "string" ||
      !subject.id.trim()
    ) {
      addError(
        "MISSING_SUBJECT_ID",
        `Subject ${index + 1} is missing its ID.`
      );

      continue;
    }

    if (ids.has(subject.id)) {
      addError(
        "DUPLICATE_SUBJECT_ID",
        `Duplicate subject ID: ${subject.id}`
      );
    }

    ids.add(subject.id);
  }

  report.summary.subjects = ids.size;

  return ids;
}

// ============================================================
// QUESTION FIELD VALIDATION
// ============================================================

function validateQuestionFields(q, subjectIds, index) {
  const id =
    typeof q?.id === "string" && q.id.trim()
      ? q.id
      : `Question ${index + 1}`;

  if (
    !q ||
    typeof q !== "object" ||
    Array.isArray(q)
  ) {
    addError(
      "INVALID_QUESTION",
      "Question must be an object.",
      id
    );

    return;
  }

  for (const field of REQUIRED_FIELDS) {
    const value = q[field];

    if (
      value === undefined ||
      value === null ||
      (typeof value === "string" && !value.trim())
    ) {
      addError(
        "MISSING_FIELD",
        `Missing required field: ${field}`,
        id
      );
    }
  }

  if (
    typeof q.id !== "string" ||
    !q.id.trim()
  ) {
    addError(
      "MISSING_QUESTION_ID",
      "Question ID is missing or invalid.",
      id
    );
  }

  if (
    typeof q.subjectId !== "string" ||
    !subjectIds.has(q.subjectId)
  ) {
    addError(
      "INVALID_SUBJECT_REFERENCE",
      `Unknown or invalid subjectId: ${q.subjectId ?? "(missing)"}`,
      id
    );
  }

  if (
    typeof q.topic !== "string" ||
    !q.topic.trim()
  ) {
    addError(
      "MISSING_TOPIC",
      "A non-empty topic is required.",
      id
    );
  }

  if (
    typeof q.question !== "string" ||
    !q.question.trim()
  ) {
    addError(
      "EMPTY_STEM",
      "Question text is empty.",
      id
    );
  }

  if (!VALID_DIFFICULTIES.includes(q.difficulty)) {
    addError(
      "INVALID_DIFFICULTY",
      `Invalid difficulty: ${q.difficulty}`,
      id
    );
  }

  if (!VALID_TYPES.includes(q.type)) {
    addError(
      "INVALID_TYPE",
      `Invalid question type: ${q.type}`,
      id
    );
  }

  // Validate answer options.

  if (
    !Array.isArray(q.options) ||
    q.options.length !== 4
  ) {
    addError(
      "INVALID_OPTIONS",
      "Every question must have exactly four options.",
      id
    );
  } else {
    const invalidOption = q.options.some(
      option =>
        typeof option !== "string" ||
        !option.trim()
    );

    if (invalidOption) {
      addError(
        "EMPTY_OPTION",
        "All four options must be non-empty strings.",
        id
      );
    } else {
      // IMPORTANT:
      // Do not use normalizeText() here.
      // It removes mathematical operators and punctuation.

      const normalizedOptions = q.options.map(normalizeOption);

      if (
        new Set(normalizedOptions).size !==
        normalizedOptions.length
      ) {
        addError(
          "DUPLICATE_OPTIONS",
          "Duplicate answer options detected.",
          id
        );
      }
    }
  }

  // Validate correct answer index.

  if (
    !Number.isInteger(q.correctAnswer) ||
    q.correctAnswer < 0 ||
    q.correctAnswer > 3
  ) {
    addError(
      "INVALID_ANSWER_INDEX",
      "correctAnswer must be an integer from 0 to 3.",
      id
    );
  }

  // Validate explanation.

  if (
    typeof q.explanation !== "string" ||
    !q.explanation.trim()
  ) {
    addError(
      "MISSING_EXPLANATION",
      "Explanation is missing.",
      id
    );
  }

  // Validate hint.

  if (
    typeof q.hint !== "string" ||
    !q.hint.trim()
  ) {
    addError(
      "MISSING_HINT",
      "Hint is missing.",
      id
    );
  }

  // Code question validation.

  if (
    q.type === "code" &&
    (
      typeof q.code !== "string" ||
      !q.code.trim()
    )
  ) {
    addError(
      "MISSING_CODE",
      "Code question has no code snippet.",
      id
    );
  }

  if (
    q.type === "mcq" &&
    q.code !== undefined
  ) {
    addWarning(
      "INCONSISTENT_CODE",
      "MCQ question contains a code field. Check its intended type.",
      id
    );
  }
}

// ============================================================
// DUPLICATE QUESTION ID VALIDATION
// ============================================================

function validateDuplicateIds(questions) {
  const ids = new Set();

  for (const q of questions) {
    if (
      !q ||
      typeof q !== "object" ||
      !q.id
    ) {
      continue;
    }

    if (ids.has(q.id)) {
      addError(
        "DUPLICATE_QUESTION_ID",
        `Question ID already exists: ${q.id}`,
        q.id
      );
    }

    ids.add(q.id);
  }
}

// ============================================================
// DUPLICATE CANDIDATE REPORTING
// ============================================================

function addDuplicateCandidate(
  type,
  questionIds,
  similarityScore,
  extra = {}
) {
  const sortedIds = [...questionIds]
    .map(String)
    .sort();

  const key = `${type}:${sortedIds.join("|")}`;

  if (duplicateCandidateKeys.has(key)) {
    return;
  }

  duplicateCandidateKeys.add(key);

  report.duplicateCandidates.push({
    type,
    questionIds: sortedIds,
    similarity: Number(similarityScore.toFixed(4)),
    ...extra
  });
}

// ============================================================
// STEM AND CODE DUPLICATE VALIDATION
// ============================================================

function validateDuplicates(questions, config) {
  const exactStems = new Map();
  const exactCodeFingerprints = new Map();

  // First pass: exact normalized question stems and code.

  for (const q of questions) {
    if (!q || typeof q !== "object") continue;

    // Exact question stem.

    if (
      typeof q.question === "string" &&
      q.question.trim()
    ) {
      const stem = normalizeText(q.question);

      if (stem) {
        if (exactStems.has(stem)) {
          const previous = exactStems.get(stem);

          addDuplicateCandidate(
            "EXACT_STEM",
            [previous.id, q.id],
            1
          );
        } else {
          exactStems.set(stem, q);
        }
      }
    }

    // Exact code fingerprint.

    if (
      q.type === "code" &&
      typeof q.code === "string" &&
      q.code.trim()
    ) {
      const fingerprint = codeFingerprint(q.code);

      if (fingerprint) {
        if (exactCodeFingerprints.has(fingerprint)) {
          const previous = exactCodeFingerprints.get(fingerprint);

          addDuplicateCandidate(
            "EXACT_CODE",
            [previous.id, q.id],
            1
          );
        } else {
          exactCodeFingerprints.set(fingerprint, q);
        }
      }
    }
  }

  // Second pass: near-duplicate question stems and code.

  for (let i = 0; i < questions.length; i++) {
    const a = questions[i];

    if (
      !a ||
      typeof a !== "object" ||
      typeof a.question !== "string"
    ) {
      continue;
    }

    for (let j = i + 1; j < questions.length; j++) {
      const b = questions[j];

      if (
        !b ||
        typeof b !== "object" ||
        typeof b.question !== "string"
      ) {
        continue;
      }

      const stemA = normalizeText(a.question);
      const stemB = normalizeText(b.question);

      if (
        !stemA ||
        !stemB ||
        stemA === stemB
      ) {
        continue;
      }

      const configA = getSubjectConfig(config, a.subjectId);
      const configB = getSubjectConfig(config, b.subjectId);

      // For cross-subject comparisons, use the lower threshold
      // so neither subject's detection setting is bypassed.

      const stemThreshold = Math.min(
        configA.similarity.stemThreshold,
        configB.similarity.stemThreshold
      );

      const stemScore = combinedTextSimilarity(
        a.question,
        b.question
      );

      if (stemScore >= stemThreshold) {
        addDuplicateCandidate(
          "NEAR_DUPLICATE_STEM",
          [a.id, b.id],
          stemScore,
          {
            subjects: [a.subjectId, b.subjectId]
          }
        );
      }

      // Compare code only when both questions are code questions.

      if (
        a.type === "code" &&
        b.type === "code" &&
        typeof a.code === "string" &&
        typeof b.code === "string" &&
        a.code.trim() &&
        b.code.trim()
      ) {
        const codeA = codeFingerprint(a.code);
        const codeB = codeFingerprint(b.code);

        // Exact code pairs were already recorded in the first pass.

        if (
          codeA &&
          codeB &&
          codeA !== codeB
        ) {
          const codeScore = codeSimilarity(
            a.code,
            b.code
          );

          if (codeScore >= stemThreshold) {
            addDuplicateCandidate(
              "SIMILAR_CODE",
              [a.id, b.id],
              codeScore
            );
          }
        }
      }
    }
  }
}

// ============================================================
// ANSWER OPTION SIMILARITY VALIDATION
// ============================================================

function validateOptionSimilarity(questions, config) {
  for (const q of questions) {
    if (!q || typeof q !== "object") continue;

    if (
      !Array.isArray(q.options) ||
      q.options.length !== 4
    ) {
      continue;
    }

    if (
      q.options.some(
        option =>
          typeof option !== "string" ||
          !option.trim()
      )
    ) {
      continue;
    }

    const subjectConfig = getSubjectConfig(
      config,
      q.subjectId
    );

    const threshold = subjectConfig.similarity.optionThreshold;

    for (let i = 0; i < q.options.length; i++) {
      for (let j = i + 1; j < q.options.length; j++) {
        const a = q.options[i];
        const b = q.options[j];

        // Exact duplicates are already reported as errors.

        if (normalizeOption(a) === normalizeOption(b)) {
          continue;
        }

        // Skip numerical, mathematical, symbolic and short options.

        if (
          !isComparableProseOption(a) ||
          !isComparableProseOption(b)
        ) {
          continue;
        }

        const score = optionSimilarity(a, b);

        if (score >= threshold) {
          addWarning(
            "SIMILAR_OPTIONS",
            `Options ${i + 1} and ${j + 1} are suspiciously similar (${score.toFixed(3)}).`,
            q.id
          );
        }
      }
    }
  }
}

// ============================================================
// REPEATED QUESTION OPENING PATTERNS
// ============================================================

function validateRepeatedPatterns(questions, config) {
  const groupedPatterns = new Map();

  for (const q of questions) {
    if (
      !q ||
      typeof q !== "object" ||
      typeof q.question !== "string"
    ) {
      continue;
    }

    const tokens = tokenizeText(q.question);

    if (tokens.length < 4) continue;

    const pattern = tokens.slice(0, 4).join(" ");
    const subjectId = q.subjectId ?? "UNKNOWN";
    const key = `${subjectId}\u0000${pattern}`;

    if (!groupedPatterns.has(key)) {
      groupedPatterns.set(key, {
        subjectId,
        pattern,
        ids: []
      });
    }

    groupedPatterns.get(key).ids.push(
      q.id ?? "UNKNOWN"
    );
  }

  for (const {
    subjectId,
    pattern,
    ids
  } of groupedPatterns.values()) {
    const subjectConfig = getSubjectConfig(
      config,
      subjectId
    );

    if (
      ids.length >=
      subjectConfig.patterns.warningCount
    ) {
      addWarning(
        "REPEATED_STEM_PATTERN",
        `Opening phrase "${pattern}" occurs ${ids.length} times.`,
        ids[0]
      );
    }
  }
}

// ============================================================
// DIFFICULTY DISTRIBUTION VALIDATION
// ============================================================

function validateDifficulty(questions, config) {
  const subjectIds = [
    ...new Set(
      questions
        .filter(
          q => q && typeof q === "object" && q.subjectId
        )
        .map(q => q.subjectId)
    )
  ];

  const minSampleSize =
    Number.isInteger(config.difficultyTargets?.minSampleSize)
      ? config.difficultyTargets.minSampleSize
      : DEFAULT_MIN_SAMPLE_SIZE;

  for (const subjectId of subjectIds) {
    const subjectQuestions = questions.filter(
      q =>
        q &&
        typeof q === "object" &&
        q.subjectId === subjectId
    );

    const total = subjectQuestions.length;

    const targets =
      config.difficultyTargets?.[subjectId] ??
      config.difficultyTargets?.default;

    if (
      !targets ||
      typeof targets !== "object"
    ) {
      continue;
    }

    const counts = Object.fromEntries(
      VALID_DIFFICULTIES.map(difficulty => [
        difficulty,
        subjectQuestions.filter(
          q => q.difficulty === difficulty
        ).length
      ])
    );

    const percentages = Object.fromEntries(
      VALID_DIFFICULTIES.map(difficulty => [
        difficulty,
        total
          ? Number(
              ((counts[difficulty] / total) * 100).toFixed(2)
            )
          : 0
      ])
    );

    report.difficultyDistribution[subjectId] = {
      total,
      counts,
      percentages,
      targets
    };

    if (total < minSampleSize) {
      addWarning(
        "SMALL_DIFFICULTY_SAMPLE",
        `${subjectId} has only ${total} questions; difficulty distribution check skipped.`
      );

      continue;
    }

    const tolerance = getSubjectConfig(
      config,
      subjectId
    ).difficultyTolerance;

    for (const difficulty of VALID_DIFFICULTIES) {
      const target = Number(targets[difficulty]);

      if (!Number.isFinite(target)) continue;

      const actual = percentages[difficulty];

      if (Math.abs(actual - target) > tolerance) {
        addWarning(
          "DIFFICULTY_DISTRIBUTION",
          `${subjectId}: ${difficulty} is ${actual}%, target ${target}%, tolerance ±${tolerance}%.`
        );
      }
    }
  }
}

// ============================================================
// TOPIC COVERAGE VALIDATION
// ============================================================

function validateTopicCoverage(questions, config) {
  const coverageConfig = config.topicCoverage ?? {};

  for (const [subjectId, rules] of Object.entries(
    coverageConfig
  )) {
    const subjectQuestions = questions.filter(
      q =>
        q &&
        typeof q === "object" &&
        q.subjectId === subjectId
    );

    const topics = subjectQuestions.map(
      q => String(q.topic ?? "")
    );

    const requiredPrefixes =
      Array.isArray(rules.requiredTopicPrefixes)
        ? rules.requiredTopicPrefixes
        : [];

    const missingTopics = requiredPrefixes.filter(
      prefix =>
        !topics.some(topic =>
          topic.startsWith(prefix)
        )
    );

    const minimumQuestionCount =
      Number.isFinite(Number(rules.minimumQuestionCount))
        ? Number(rules.minimumQuestionCount)
        : 0;

    const passed =
      subjectQuestions.length >= minimumQuestionCount &&
      missingTopics.length === 0;

    report.topicCoverage[subjectId] = {
      actualCount: subjectQuestions.length,
      minimumQuestionCount,
      missingTopics,
      passed
    };

    if (subjectQuestions.length < minimumQuestionCount) {
      addWarning(
        "INSUFFICIENT_SUBJECT_QUESTIONS",
        `${subjectId} has ${subjectQuestions.length} questions; minimum required is ${minimumQuestionCount}.`
      );
    }

    for (const topic of missingTopics) {
      addWarning(
        "MISSING_REQUIRED_TOPIC",
        `${subjectId}: Missing topic prefix "${topic}".`
      );
    }
  }
}

// ============================================================
// REPORT GENERATION
// ============================================================

function createReports() {
  fs.mkdirSync(REPORT_DIR, {
    recursive: true
  });

  report.summary.errors = report.errors.length;
  report.summary.warnings = report.warnings.length;

  const jsonPath = path.join(
    REPORT_DIR,
    "question-bank-validation.json"
  );

  const markdownPath = path.join(
    REPORT_DIR,
    "question-bank-validation.md"
  );

  fs.writeFileSync(
    jsonPath,
    JSON.stringify(report, null, 2),
    "utf8"
  );

  const lines = [
    "# NEXUS Question Bank Validation",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    "## Summary",
    "",
    `- Subjects: ${report.summary.subjects}`,
    `- Questions: ${report.summary.questions}`,
    `- Errors: ${report.summary.errors}`,
    `- Warnings: ${report.summary.warnings}`,
    `- Duplicate candidates: ${report.duplicateCandidates.length}`,
    "",
    "## Errors",
    ""
  ];

  for (const item of report.errors) {
    lines.push(
      `- **${item.code}** [${item.questionId || "N/A"}]: ${item.message}`
    );
  }

  lines.push("", "## Warnings", "");

  for (const item of report.warnings) {
    lines.push(
      `- **${item.code}** [${item.questionId || "N/A"}]: ${item.message}`
    );
  }

  lines.push("", "## Duplicate Candidates", "");

  for (const item of report.duplicateCandidates) {
    const subjects = item.subjects
      ? ` [${item.subjects.join(", ")}]`
      : "";

    lines.push(
      `- ${item.type}: ${item.questionIds.join(", ")}${subjects} — similarity ${item.similarity}`
    );
  }

  lines.push("", "## Difficulty Distribution", "");

  for (const [
    subjectId,
    data
  ] of Object.entries(report.difficultyDistribution)) {
    lines.push(
      `### ${subjectId}`,
      "",
      `Total: ${data.total}`,
      ""
    );

    for (const difficulty of VALID_DIFFICULTIES) {
      lines.push(
        `- ${difficulty}: ${data.percentages[difficulty]}% (${data.counts[difficulty]})`
      );
    }

    lines.push("");
  }

  lines.push("", "## Topic Coverage", "");

  for (const [
    subjectId,
    data
  ] of Object.entries(report.topicCoverage)) {
    lines.push(
      `### ${subjectId}`,
      "",
      `- Questions: ${data.actualCount}`,
      `- Minimum: ${data.minimumQuestionCount}`,
      `- Passed: ${data.passed ? "Yes" : "No"}`
    );

    for (const topic of data.missingTopics) {
      lines.push(`- Missing: ${topic}`);
    }

    lines.push("");
  }

  lines.push(
    "",
    "> Automated similarity checks cannot prove semantic uniqueness or factual correctness. Manually review duplicate candidates and technically sensitive questions."
  );

  fs.writeFileSync(
    markdownPath,
    lines.join("\n"),
    "utf8"
  );

  console.log("\nReports generated:");
  console.log(jsonPath);
  console.log(markdownPath);
}

// ============================================================
// MAIN
// ============================================================

function main() {
  if (!fs.existsSync(INPUT)) {
    console.error(`Input file not found: ${INPUT}`);
    process.exitCode = 1;
    return;
  }

  if (!fs.existsSync(CONFIG_PATH)) {
    console.error(`Configuration not found: ${CONFIG_PATH}`);
    process.exitCode = 1;
    return;
  }

  let data;
  let config;

  try {
    data = JSON.parse(
      fs.readFileSync(INPUT, "utf8")
    );

    config = JSON.parse(
      fs.readFileSync(CONFIG_PATH, "utf8")
    );
  } catch (error) {
    console.error(
      "Unable to parse input/config JSON:",
      error.message
    );

    process.exitCode = 1;
    return;
  }

  if (
    !config ||
    typeof config !== "object" ||
    Array.isArray(config)
  ) {
    console.error(
      "Validation config must be a JSON object."
    );

    process.exitCode = 1;
    return;
  }

  if (!validateStructure(data)) {
    report.summary.errors = report.errors.length;

    createReports();

    process.exitCode = 1;
    return;
  }

  const subjectIds = validateSubjects(data.subjects);

  const questions = data.questions;

  // Keep invalid entries for structural error reporting,
  // but exclude them from similarity and distribution analysis.

  const validQuestionObjects = questions.filter(
    q =>
      q &&
      typeof q === "object" &&
      !Array.isArray(q)
  );

  report.summary.questions = questions.length;

  validateDuplicateIds(questions);

  for (const [index, q] of questions.entries()) {
    validateQuestionFields(
      q,
      subjectIds,
      index
    );
  }

  validateDuplicates(
    validQuestionObjects,
    config
  );

  validateOptionSimilarity(
    validQuestionObjects,
    config
  );

  validateRepeatedPatterns(
    validQuestionObjects,
    config
  );

  validateDifficulty(
    validQuestionObjects,
    config
  );

  validateTopicCoverage(
    validQuestionObjects,
    config
  );

  // Subject-wise question counts.

  const subjectStats = {};

  for (const q of validQuestionObjects) {
    const subjectId = q.subjectId ?? "UNKNOWN";

    subjectStats[subjectId] =
      (subjectStats[subjectId] ?? 0) + 1;
  }

  report.subjectStats = subjectStats;

  createReports();

  console.log("\n========== NEXUS VALIDATION ==========");

  console.log(
    "Subjects:",
    report.summary.subjects
  );

  console.log(
    "Questions:",
    report.summary.questions
  );

  console.log(
    "Errors:",
    report.errors.length
  );

  console.log(
    "Warnings:",
    report.warnings.length
  );

  console.log(
    "Duplicate candidates:",
    report.duplicateCandidates.length
  );

  console.log("======================================");

  if (report.errors.length > 0) {
    console.error("\nValidation FAILED.");
    process.exitCode = 1;
  } else {
    console.log("\nStructural validation PASSED.");
  }
}

main();
