import fs from 'node:fs';

const file = new URL('../src/data/seed.json', import.meta.url);
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const errors = [];
const subjectIds = new Set();
const questionIds = new Set();
const difficulties = new Set(['Basic', 'Medium', 'Hard', 'Expert']);

if (!Array.isArray(data.subjects) || !Array.isArray(data.questions)) {
  console.error('seed.json must contain subjects and questions arrays.');
  process.exit(1);
}
for (const [index, subject] of data.subjects.entries()) {
  if (!subject.id || !subject.name) errors.push(`Subject ${index + 1}: id and name are required.`);
  if (subjectIds.has(subject.id)) errors.push(`Duplicate subject id: ${subject.id}`);
  subjectIds.add(subject.id);
}
for (const [index, q] of data.questions.entries()) {
  const label = `Question ${index + 1}${q.id ? ` (${q.id})` : ''}`;
  if (!q.id) errors.push(`${label}: id is required.`);
  if (questionIds.has(q.id)) errors.push(`${label}: duplicate question id.`);
  questionIds.add(q.id);
  if (!subjectIds.has(q.subjectId)) errors.push(`${label}: unknown subjectId '${q.subjectId}'.`);
  if (!q.topic || typeof q.topic !== 'string') errors.push(`${label}: topic is required.`);
  if (!difficulties.has(q.difficulty)) errors.push(`${label}: difficulty must be Basic, Medium, Hard or Expert.`);
  if (!new Set(['mcq', 'code']).has(q.type)) errors.push(`${label}: supported types are 'mcq' and 'code' (code questions still use four MCQ options).`);
  if (typeof q.question !== 'string' || !q.question.trim()) errors.push(`${label}: question text is required.`);
  if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some(x => typeof x !== 'string' || !x.trim())) errors.push(`${label}: exactly four non-empty options are required.`);
  else if (new Set(q.options).size !== 4) errors.push(`${label}: options must be unique.`);
  if (!Number.isInteger(q.correctAnswer) || q.correctAnswer < 0 || q.correctAnswer > 3) errors.push(`${label}: correctAnswer must be an integer from 0 to 3.`);
  if (typeof q.explanation !== 'string' || !q.explanation.trim()) errors.push(`${label}: explanation is required.`);
  if (typeof q.hint !== 'string' || !q.hint.trim()) errors.push(`${label}: hint is required.`);
  if (q.type === 'code' && (typeof q.code !== 'string' || !q.code.trim())) errors.push(`${label}: code questions need a separate non-empty code field.`);
}
if (errors.length) {
  console.error(`Question-bank validation failed with ${errors.length} issue(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log(`Question bank valid: ${data.subjects.length} subjects, ${data.questions.length} questions.`);
