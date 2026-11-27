#!/usr/bin/env node
/**
 * NEXUS Question Bank Validator
 * - Read-only: never edits or deletes source questions.
 * - Validates schema/references, IDs, options, answer indices, code metadata,
 *   duplicate stems/code, lexical near-duplicates, option similarity, topic and
 *   difficulty coverage, and per-subject counts.
 * - Lexical similarity is a warning signal, not proof of semantic duplication.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, '..');
const DEFAULT_CONFIG = path.join(SCRIPT_DIR, 'validation-config.json');

function parseArgs(argv) {
  const args = {
    input: path.join(PROJECT_ROOT, 'src', 'data', 'seed.json'),
    outputDir: path.join(PROJECT_ROOT, 'reports'),
    config: DEFAULT_CONFIG,
    similarityThreshold: null,
    optionSimilarityThreshold: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    const [key, inlineValue] = token.split('=', 2);
    const next = inlineValue ?? argv[i + 1];
    if (key === '--input') {
      args.input = next;
      if (inlineValue === undefined) i += 1;
    } else if (key === '--output-dir') {
      args.outputDir = next;
      if (inlineValue === undefined) i += 1;
    } else if (key === '--config') {
      args.config = next;
      if (inlineValue === undefined) i += 1;
    } else if (key === '--similarity-threshold') {
      args.similarityThreshold = Number(next);
      if (inlineValue === undefined) i += 1;
    } else if (key === '--option-similarity-threshold') {
      args.optionSimilarityThreshold = Number(next);
      if (inlineValue === undefined) i += 1;
    } else if (token === '--help' || token === '-h') {
      args.help = true;
    } else {
      throw new Error(`Unknown argument: ${token}`);
    }
  }
  return args;
}

function printHelp() {
  console.log(`Usage: node scripts/validate-question-bank.mjs [options]

Options:
  --input PATH                       Seed JSON path (default: src/data/seed.json)
  --output-dir PATH                  Report directory (default: reports)
  --config PATH                      Validation config (default: scripts/validation-config.json)
  --similarity-threshold NUMBER      Override near-duplicate threshold (0..1)
  --option-similarity-threshold N    Override suspicious-option threshold (0..1)
  --help                             Show this help
`);
}

function readJson(filePath, description) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Could not read ${description} at ${filePath}: ${error.message}`);
  }
}

function normalize(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`“”‘’]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STEM_STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'by', 'can', 'could',
  'did', 'do', 'does', 'for', 'from', 'given', 'has', 'have', 'how', 'in', 'into',
  'is', 'it', 'its', 'of', 'on', 'or', 'that', 'the', 'their', 'then', 'this', 'to',
  'under', 'using', 'was', 'what', 'when', 'which', 'while', 'with', 'would', 'you',
  'following', 'below', 'code', 'snippet', 'printed', 'print', 'output', 'result',
  'shown', 'statement', 'statements', 'correct', 'best', 'most', 'likely', 'expected',
]);

function tokens(value) {
  return normalize(value).split(' ').filter(Boolean);
}

// Preserve mathematical operators when comparing answer choices. The former
// punctuation-stripping normalizer made -1 identical to 1 and collapsed formulas.
function normalizeOption(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[−–—]/g, ' minus ')
    .replace(/[+]/g, ' plus ')
    .replace(/[×*]/g, ' times ')
    .replace(/[÷/]/g, ' divided ')
    .replace(/[=]/g, ' equals ')
    .replace(/[<>]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCode(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => {
      const withoutComment = line.replace(/\s+#.*$/, '').trimEnd();
      if (!withoutComment.trim()) return '';
      const indent = (withoutComment.match(/^[ \t]*/) ?? [''])[0].length;
      const body = withoutComment.trim().replace(/\s+/g, ' ');
      return `${indent}:${body}`;
    })
    .filter(Boolean)
    .join('\n');
}

function informativeStemTokens(value) {
  return new Set(tokens(value).filter(token => !STEM_STOP_WORDS.has(token)));
}

function jaccard(left, right) {
  if (!left.size && !right.size) return 1;
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const item of left) if (right.has(item)) intersection += 1;
  return intersection / (left.size + right.size - intersection);
}

function similarity(a, b) {
  // Compare informative stem terms instead of generic question templates.
  // This is intentionally a candidate generator, not a semantic classifier.
  const left = informativeStemTokens(a);
  const right = informativeStemTokens(b);
  if (left.size < 2 || right.size < 2) return 0;
  return jaccard(left, right);
}

function optionSimilarity(a, b) {
  // Symbolic/mathematical alternatives and clear antonym pairs should not be
  // flagged merely because their sentence structure is almost identical.
  if (/[=<>+\-×*÷/()[\]{}]/u.test(`${a} ${b}`)) return 0;
  const leftTokens = new Set(normalizeOption(a).split(' ').filter(Boolean));
  const rightTokens = new Set(normalizeOption(b).split(' ').filter(Boolean));
  if (leftTokens.size < 4 || rightTokens.size < 4) return 0;
  const opposites = [
    ['positive', 'negative'], ['increase', 'decrease'], ['increases', 'decreases'],
    ['higher', 'lower'], ['greater', 'lesser'], ['true', 'false'],
    ['before', 'after'], ['enable', 'disable'], ['enabled', 'disabled'],
    ['present', 'absent'], ['include', 'exclude'], ['included', 'excluded'],
    ['future', 'past'], ['left', 'right'], ['above', 'below'],
    ['from', 'to'],
  ];
  for (const [leftWord, rightWord] of opposites) {
    if ((leftTokens.has(leftWord) && rightTokens.has(rightWord)) ||
        (leftTokens.has(rightWord) && rightTokens.has(leftWord))) return 0;
  }
  return jaccard(leftTokens, rightTokens);
}

function patternKey(question) {
  return normalize(question)
    .replace(/\b\d+(?:\.\d+)?\b/g, '<num>')
    .replace(/\b[a-z]{1,2}\b/g, '<short>')
    .replace(/\s+/g, ' ')
    .trim();
}

function addIssue(collection, code, message, details = {}) {
  collection.push({ code, message, ...details });
}

function formatPct(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function validate(data, config, overrides = {}) {
  const errors = [];
  const warnings = [];
  const duplicateCandidates = [];
  const subjectStats = {};
  const validDifficulties = new Set(['Basic', 'Medium', 'Hard', 'Expert']);
  const validTypes = new Set(['mcq', 'code']);
  const requiredQuestionFields = [
    'id', 'subjectId', 'topic', 'difficulty', 'type',
    'question', 'options', 'correctAnswer', 'explanation', 'hint',
  ];

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    addIssue(errors, 'INVALID_ROOT', 'Root JSON value must be an object.');
    return { errors, warnings, duplicateCandidates, subjectStats };
  }
  if (data.schemaVersion !== 1) {
    addIssue(errors, 'INVALID_SCHEMA_VERSION', 'schemaVersion must be 1.', { actual: data.schemaVersion });
  }
  if (!Array.isArray(data.subjects)) addIssue(errors, 'SUBJECTS_NOT_ARRAY', 'subjects must be an array.');
  if (!Array.isArray(data.questions)) addIssue(errors, 'QUESTIONS_NOT_ARRAY', 'questions must be an array.');
  if (!Array.isArray(data.subjects) || !Array.isArray(data.questions)) {
    return { errors, warnings, duplicateCandidates, subjectStats };
  }

  const subjectIds = new Set();
  const subjectById = new Map();
  for (let index = 0; index < data.subjects.length; index += 1) {
    const subject = data.subjects[index];
    if (!subject || typeof subject !== 'object' || Array.isArray(subject)) {
      addIssue(errors, 'INVALID_SUBJECT', `subjects[${index}] must be an object.`);
      continue;
    }
    if (typeof subject.id !== 'string' || !subject.id.trim()) {
      addIssue(errors, 'MISSING_SUBJECT_ID', `subjects[${index}] is missing a non-empty id.`);
      continue;
    }
    if (subjectIds.has(subject.id)) {
      addIssue(errors, 'DUPLICATE_SUBJECT_ID', `Duplicate subject ID: ${subject.id}.`, { subjectId: subject.id });
    }
    subjectIds.add(subject.id);
    subjectById.set(subject.id, subject);
    if (typeof subject.name !== 'string' || !subject.name.trim()) {
      addIssue(errors, 'MISSING_SUBJECT_NAME', `Subject ${subject.id} is missing a non-empty name.`, { subjectId: subject.id });
    }
    for (const field of ['description', 'accent', 'icon']) {
      if (typeof subject[field] !== 'string' || !subject[field].trim()) {
        addIssue(warnings, 'INCOMPLETE_SUBJECT_METADATA', `Subject ${subject.id} has missing or empty ${field}.`, { subjectId: subject.id, field });
      }
    }
    subjectStats[subject.id] = {
      name: subject.name ?? subject.id,
      questionCount: 0,
      difficultyCounts: { Basic: 0, Medium: 0, Hard: 0, Expert: 0 },
      typeCounts: { mcq: 0, code: 0 },
      topicCounts: {},
    };
  }

  const ids = new Map();
  const stemFirstSeen = new Map();
  const codeFirstSeen = new Map();
  const patternGroups = new Map();
  const validQuestions = [];

  for (let index = 0; index < data.questions.length; index += 1) {
    const q = data.questions[index];
    if (!q || typeof q !== 'object' || Array.isArray(q)) {
      addIssue(errors, 'INVALID_QUESTION', `questions[${index}] must be an object.`);
      continue;
    }
    const qid = typeof q.id === 'string' && q.id.trim() ? q.id : `questions[${index}]`;
    for (const field of requiredQuestionFields) {
      if (!(field in q)) addIssue(errors, 'MISSING_REQUIRED_FIELD', `${qid} is missing required field ${field}.`, { questionId: qid, field });
    }

    if (typeof q.id !== 'string' || !q.id.trim()) {
      addIssue(errors, 'EMPTY_QUESTION_ID', `${qid} has an empty or invalid ID.`, { questionId: qid });
    } else if (ids.has(q.id)) {
      addIssue(errors, 'DUPLICATE_QUESTION_ID', `Question ID ${q.id} is duplicated.`, { questionId: q.id, firstIndex: ids.get(q.id), duplicateIndex: index });
    } else {
      ids.set(q.id, index);
    }

    if (typeof q.subjectId !== 'string' || !subjectIds.has(q.subjectId)) {
      addIssue(errors, 'INVALID_SUBJECT_REFERENCE', `${qid} references unknown subjectId ${String(q.subjectId)}.`, { questionId: qid, subjectId: q.subjectId });
    } else if (subjectStats[q.subjectId]) {
      subjectStats[q.subjectId].questionCount += 1;
    }

    if (typeof q.topic !== 'string' || !q.topic.trim()) {
      addIssue(errors, 'EMPTY_TOPIC', `${qid} has an empty topic.`, { questionId: qid });
    } else if (subjectStats[q.subjectId]) {
      subjectStats[q.subjectId].topicCounts[q.topic] = (subjectStats[q.subjectId].topicCounts[q.topic] ?? 0) + 1;
    }
    if (typeof q.question !== 'string' || !q.question.trim()) {
      addIssue(errors, 'EMPTY_QUESTION_TEXT', `${qid} has empty question text.`, { questionId: qid });
    }
    if (!validDifficulties.has(q.difficulty)) {
      addIssue(errors, 'INVALID_DIFFICULTY', `${qid} has invalid difficulty ${String(q.difficulty)}.`, { questionId: qid, difficulty: q.difficulty });
    } else if (subjectStats[q.subjectId]) {
      subjectStats[q.subjectId].difficultyCounts[q.difficulty] += 1;
    }
    if (!validTypes.has(q.type)) {
      addIssue(errors, 'INVALID_QUESTION_TYPE', `${qid} has invalid type ${String(q.type)}.`, { questionId: qid, type: q.type });
    } else if (subjectStats[q.subjectId]) {
      subjectStats[q.subjectId].typeCounts[q.type] += 1;
    }

    if (!Array.isArray(q.options)) {
      addIssue(errors, 'OPTIONS_NOT_ARRAY', `${qid} options must be an array.`, { questionId: qid });
    } else {
      if (q.options.length !== 4) addIssue(errors, 'OPTION_COUNT', `${qid} has ${q.options.length} options; exactly 4 are required.`, { questionId: qid, actual: q.options.length });
      const seenOptions = new Map();
      for (let optionIndex = 0; optionIndex < q.options.length; optionIndex += 1) {
        const option = q.options[optionIndex];
        if (typeof option !== 'string' || !option.trim()) {
          addIssue(errors, 'EMPTY_OPTION', `${qid} option ${optionIndex} is empty or not a string.`, { questionId: qid, optionIndex });
          continue;
        }
        const key = normalizeOption(option);
        if (seenOptions.has(key)) {
          addIssue(errors, 'DUPLICATE_OPTION', `${qid} has duplicate options ${seenOptions.get(key)} and ${optionIndex}.`, { questionId: qid, optionIndices: [seenOptions.get(key), optionIndex] });
        } else seenOptions.set(key, optionIndex);
      }
      const optionThreshold = overrides.optionSimilarityThreshold ?? config.similarity?.optionThreshold ?? 0.78;
      for (let a = 0; a < q.options.length; a += 1) {
        for (let b = a + 1; b < q.options.length; b += 1) {
          if (typeof q.options[a] !== 'string' || typeof q.options[b] !== 'string') continue;
          const score = optionSimilarity(q.options[a], q.options[b]);
          if (score >= optionThreshold) {
            addIssue(warnings, 'SIMILAR_OPTIONS', `${qid} has suspiciously similar options ${a} and ${b} (similarity ${score.toFixed(3)}).`, { questionId: qid, optionIndices: [a, b], similarity: Number(score.toFixed(3)) });
          }
        }
      }
    }

    if (!Number.isInteger(q.correctAnswer) || q.correctAnswer < 0 || q.correctAnswer > 3) {
      addIssue(errors, 'INVALID_CORRECT_ANSWER', `${qid} correctAnswer must be an integer from 0 to 3.`, { questionId: qid, correctAnswer: q.correctAnswer });
    }
    if (typeof q.explanation !== 'string' || !q.explanation.trim()) {
      addIssue(errors, 'MISSING_EXPLANATION', `${qid} has no meaningful explanation.`, { questionId: qid });
    } else if (q.explanation.trim().length < 25) {
      addIssue(warnings, 'SHORT_EXPLANATION', `${qid} explanation is very short; review whether it teaches the concept.`, { questionId: qid });
    }
    if (typeof q.hint !== 'string' || !q.hint.trim()) {
      addIssue(errors, 'MISSING_HINT', `${qid} has no hint.`, { questionId: qid });
    } else if (q.hint.trim().length < 10) {
      addIssue(warnings, 'SHORT_HINT', `${qid} hint may be too short to guide reasoning.`, { questionId: qid });
    }

    const codePresent = typeof q.code === 'string' && q.code.trim().length > 0;
    if (q.type === 'code' && !codePresent) {
      addIssue(errors, 'CODE_TYPE_WITHOUT_CODE', `${qid} has type=code but no non-empty code field.`, { questionId: qid });
    }
    if (q.type === 'mcq' && codePresent) {
      addIssue(errors, 'MCQ_WITH_CODE_FIELD', `${qid} has a code field but type=mcq. Set type=code or remove the code field.`, { questionId: qid });
    }
    if (q.code !== undefined && typeof q.code !== 'string') {
      addIssue(errors, 'INVALID_CODE_FIELD', `${qid} code must be a string when supplied.`, { questionId: qid });
    }
    if (codePresent) {
      const codeKey = normalizeCode(q.code);
      if (codeFirstSeen.has(codeKey)) {
        const prior = codeFirstSeen.get(codeKey);
        addIssue(warnings, 'DUPLICATE_CODE_SNIPPET', `${qid} has the same normalized code snippet as ${prior}.`, { questionId: qid, similarQuestionId: prior });
      } else codeFirstSeen.set(codeKey, qid);
    }

    if (typeof q.question === 'string' && q.question.trim()) {
      const stemKey = normalize(q.question);
      if (stemFirstSeen.has(stemKey)) {
        const prior = stemFirstSeen.get(stemKey);
        addIssue(warnings, 'EXACT_DUPLICATE_STEM', `${qid} has the same normalized question stem as ${prior}.`, { questionId: qid, similarQuestionId: prior });
        duplicateCandidates.push({ questionId: qid, similarQuestionId: prior, type: 'exact-normalized-stem', similarity: 1 });
      } else stemFirstSeen.set(stemKey, qid);
      const pKey = patternKey(q.question);
      if (!patternGroups.has(pKey)) patternGroups.set(pKey, []);
      patternGroups.get(pKey).push(qid);
      validQuestions.push(q);
    }
  }

  // Lexical duplicate and near-duplicate checks across every subject.
  const threshold = overrides.similarityThreshold ?? config.similarity?.stemThreshold ?? 0.84;
  for (let i = 0; i < validQuestions.length; i += 1) {
    for (let j = i + 1; j < validQuestions.length; j += 1) {
      const a = validQuestions[i];
      const b = validQuestions[j];
      if (normalize(a.question) === normalize(b.question)) continue;
      const score = similarity(a.question, b.question);
      if (score >= threshold) {
        const candidate = {
          questionId: a.id,
          similarQuestionId: b.id,
          subjectIds: [a.subjectId, b.subjectId],
          similarity: Number(score.toFixed(3)),
          type: 'lexical-near-duplicate',
        };
        duplicateCandidates.push(candidate);
        addIssue(warnings, 'NEAR_DUPLICATE_STEM', `${a.id} and ${b.id} have high lexical similarity (${score.toFixed(3)}); perform semantic review.`, candidate);
      }
    }
  }

  for (const [key, questionIds] of patternGroups.entries()) {
    if (questionIds.length >= (config.patterns?.warningCount ?? 5)) {
      addIssue(warnings, 'REPEATED_QUESTION_PATTERN', `${questionIds.length} questions share a normalized wording pattern. Review for template-driven repetition.`, { questionIds, pattern: key });
    }
  }

  // Per-subject difficulty distributions and topic counts.
  for (const [subjectId, stats] of Object.entries(subjectStats)) {
    const total = stats.questionCount;
    stats.difficultyPercentages = {};
    for (const difficulty of ['Basic', 'Medium', 'Hard', 'Expert']) {
      const count = stats.difficultyCounts[difficulty] ?? 0;
      stats.difficultyPercentages[difficulty] = total ? Number((count / total * 100).toFixed(2)) : 0;
    }
    stats.topicCount = Object.keys(stats.topicCounts).length;
    stats.codeQuestionCount = stats.typeCounts.code;
    const target = config.difficultyTargets?.[subjectId]
      ?? config.difficultyTargets?.default;
    const minSample = config.difficultyTargets?.minSampleSize ?? 50;
    if (target && total >= minSample) {
      for (const difficulty of ['Basic', 'Medium', 'Hard', 'Expert']) {
        const expected = Number(target[difficulty]);
        const actual = stats.difficultyPercentages[difficulty];
        const tolerance = Number(config.difficultyTargets?.tolerancePercentagePoints ?? 5);
        if (Number.isFinite(expected) && Math.abs(actual - expected) > tolerance) {
          addIssue(warnings, 'DIFFICULTY_DISTRIBUTION_DRIFT', `${subjectId} ${difficulty} is ${formatPct(actual / 100)} versus configured ${expected.toFixed(1)}%.`, { subjectId, difficulty, actualPercentage: actual, targetPercentage: expected });
        }
      }
    }
  }

  // Optional syllabus/topic coverage checks. Prefixes are deliberately
  // configurable because subject owners define their own syllabus taxonomy.
  const topicCoverageConfig = config.topicCoverage ?? {};
  for (const [subjectId, requirements] of Object.entries(topicCoverageConfig)) {
    const stats = subjectStats[subjectId];
    if (!stats) {
      addIssue(warnings, 'TOPIC_COVERAGE_SUBJECT_MISSING', `Topic coverage is configured for missing subject ${subjectId}.`, { subjectId });
      continue;
    }
    const minimumQuestionCount = Number(requirements.minimumQuestionCount ?? 0);
    if (minimumQuestionCount > 0 && stats.questionCount < minimumQuestionCount) {
      addIssue(warnings, 'SUBJECT_QUESTION_COUNT_BELOW_TARGET', `${subjectId} has ${stats.questionCount} questions; configured minimum is ${minimumQuestionCount}.`, { subjectId, actual: stats.questionCount, minimum: minimumQuestionCount });
    }
    for (const prefix of requirements.requiredTopicPrefixes ?? []) {
      const matches = Object.entries(stats.topicCounts).filter(([topic]) => topic.toLowerCase().startsWith(String(prefix).toLowerCase()));
      if (!matches.length) {
        addIssue(warnings, 'MISSING_TOPIC_COVERAGE', `${subjectId} has no question topic beginning with "${prefix}".`, { subjectId, topicPrefix: prefix });
      }
    }
  }

  const totalByDifficulty = { Basic: 0, Medium: 0, Hard: 0, Expert: 0 };
  for (const q of data.questions) if (q && totalByDifficulty[q.difficulty] !== undefined) totalByDifficulty[q.difficulty] += 1;

  return {
    errors,
    warnings,
    duplicateCandidates,
    subjectStats,
    summary: {
      schemaVersion: data.schemaVersion,
      subjectCount: data.subjects.length,
      questionCount: data.questions.length,
      totalByDifficulty,
      validQuestionObjects: validQuestions.length,
      duplicateCandidateCount: duplicateCandidates.length,
    },
    thresholds: {
      stemSimilarity: threshold,
      optionSimilarity: overrides.optionSimilarityThreshold ?? config.similarity?.optionThreshold ?? 0.78,
    },
  };
}

function toMarkdown(report, inputPath) {
  const lines = [];
  lines.push('# NEXUS Question Bank Validation Report', '');
  lines.push(`- **Input:** \`${inputPath}\``);
  lines.push(`- **Generated:** ${report.generatedAt}`);
  lines.push(`- **Questions:** ${report.summary?.questionCount ?? 'N/A'}`);
  lines.push(`- **Subjects:** ${report.summary?.subjectCount ?? 'N/A'}`);
  lines.push(`- **Errors:** ${report.summary?.errorCount ?? 0}`);
  lines.push(`- **Warnings:** ${report.summary?.warningCount ?? 0}`);
  lines.push(`- **Lexical duplicate candidates:** ${report.summary?.duplicateCandidateCount ?? 0}`, '');
  lines.push('## Structural validation', '');
  if (!report.errors.length) lines.push('No critical structural errors were found.');
  else for (const issue of report.errors) lines.push(`- **${issue.code}** — ${issue.message}`);
  lines.push('', '## Warnings', '');
  if (!report.warnings.length) lines.push('No warnings were emitted by the configured checks.');
  else for (const issue of report.warnings) lines.push(`- **${issue.code}** — ${issue.message}`);
  lines.push('', '## Subject-wise counts', '', '| Subject ID | Questions | Topics | Code questions | Basic | Medium | Hard | Expert |', '|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const [id, stats] of Object.entries(report.subjectStats ?? {})) {
    const d = stats.difficultyCounts;
    lines.push(`| ${id} | ${stats.questionCount} | ${stats.topicCount} | ${stats.codeQuestionCount} | ${d.Basic} | ${d.Medium} | ${d.Hard} | ${d.Expert} |`);
  }
  lines.push('', '## Topic coverage', '');
  for (const [id, stats] of Object.entries(report.subjectStats ?? {})) {
    lines.push(`### ${id} — ${stats.name}`, '');
    if (!Object.keys(stats.topicCounts).length) lines.push('No topics recorded.');
    else {
      lines.push('| Topic | Questions |', '|---|---:|');
      for (const [topic, count] of Object.entries(stats.topicCounts).sort((a, b) => a[0].localeCompare(b[0]))) lines.push(`| ${topic.replaceAll('|', '\\|')} | ${count} |`);
    }
    lines.push('');
  }
  lines.push('## Difficulty distribution', '');
  for (const [id, stats] of Object.entries(report.subjectStats ?? {})) {
    lines.push(`**${id}:** ${Object.entries(stats.difficultyPercentages).map(([k, v]) => `${k} ${v.toFixed(1)}%`).join(' · ')}`);
  }
  lines.push('', '## Duplicate review limits', '');
  lines.push('This validator checks normalized stems, duplicate code, repeated wording patterns, option similarity and lexical near-duplicates. Lexical similarity cannot reliably detect paraphrases that use different vocabulary or determine whether two questions assess the same learning objective. An AI-assisted/manual semantic review against the complete bank remains necessary. A passing report is not proof of factual correctness or semantic uniqueness.', '');
  lines.push('## Outcome', '');
  lines.push(report.exitCode === 0 ? '**PASS:** no critical structural errors.' : '**FAIL:** critical structural errors were found; fix them and rerun validation.');
  return `${lines.join('\n')}\n`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) return printHelp();
  const config = fs.existsSync(args.config) ? readJson(args.config, 'validation config') : {};
  if (args.similarityThreshold !== null && (args.similarityThreshold < 0 || args.similarityThreshold > 1)) throw new Error('--similarity-threshold must be between 0 and 1.');
  if (args.optionSimilarityThreshold !== null && (args.optionSimilarityThreshold < 0 || args.optionSimilarityThreshold > 1)) throw new Error('--option-similarity-threshold must be between 0 and 1.');
  const data = readJson(args.input, 'question bank');
  const result = validate(data, config, args);
  const report = {
    reportVersion: 1,
    generatedAt: new Date().toISOString(),
    input: path.resolve(args.input),
    readOnly: true,
    summary: {
      ...(result.summary ?? {}),
      errorCount: result.errors.length,
      warningCount: result.warnings.length,
      duplicateCandidateCount: result.duplicateCandidates.length,
    },
    thresholds: result.thresholds ?? {},
    subjectStats: result.subjectStats,
    errors: result.errors,
    warnings: result.warnings,
    duplicateCandidates: result.duplicateCandidates,
    limitation: 'Automated lexical similarity does not prove semantic uniqueness or factual correctness. Use a separate semantic review.',
    exitCode: result.errors.length ? 1 : 0,
  };
  fs.mkdirSync(args.outputDir, { recursive: true });
  const jsonPath = path.join(args.outputDir, 'question-bank-validation.json');
  const mdPath = path.join(args.outputDir, 'question-bank-validation.md');
  fs.writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  fs.writeFileSync(mdPath, toMarkdown(report, path.resolve(args.input)), 'utf8');

  console.log(`NEXUS question bank validation: ${report.exitCode === 0 ? 'PASS' : 'FAIL'}`);
  console.log(`Questions: ${report.summary.questionCount ?? 0} | Subjects: ${report.summary.subjectCount ?? 0}`);
  console.log(`Errors: ${report.summary.errorCount} | Warnings: ${report.summary.warningCount} | Duplicate candidates: ${report.summary.duplicateCandidateCount}`);
  for (const issue of result.errors) console.error(`[ERROR] ${issue.code}: ${issue.message}`);
  for (const issue of result.warnings) console.warn(`[WARN] ${issue.code}: ${issue.message}`);
  console.log(`JSON report: ${jsonPath}`);
  console.log(`Markdown report: ${mdPath}`);
  if (report.exitCode !== 0) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  console.error(`[FATAL] ${error.message}`);
  process.exitCode = 1;
}
