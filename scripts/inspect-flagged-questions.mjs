import fs from 'node:fs';

const file = new URL('../src/data/seed.json', import.meta.url);
const data = JSON.parse(fs.readFileSync(file, 'utf8'));

const flaggedIds = [
  'DA-004',
  'DL-C-003',
  'DL-C-020',
  'DL-C-022',
  'DL-C-026',
  'DL-P-024',
  'DL-P-083',
  'DL-P-084',
  'DL-P-086',
  'DL-P-087',
  'DL-P-090',
  'DL-P-105',
  'NCV-P-001',
  'NCV-P-063',
  'NCV-P-073',
  'NCV-P-074',
  'DL-P-012',
  'DL-P-110'
];

console.log('\n========== FLAGGED QUESTIONS ==========\n');

const flaggedQuestions = data.questions.filter(q =>
  flaggedIds.includes(q.id)
);

for (const q of flaggedQuestions) {
  console.log(JSON.stringify({
    id: q.id,
    subjectId: q.subjectId,
    topic: q.topic,
    question: q.question,
    code: q.code,
    options: q.options,
    correctAnswer: q.correctAnswer,
    explanation: q.explanation,
    hint: q.hint
  }, null, 2));

  console.log('\n---------------------------------------\n');
}

console.log(`Found ${flaggedQuestions.length} of ${flaggedIds.length} requested questions.`);

console.log('\n========== REPEATED PYTHON STEMS ==========\n');

for (const q of data.questions) {
  if (
    q.id.startsWith('PY-') &&
    /^what is the main\b/i.test(q.question.trim())
  ) {
    console.log(`${q.id}: ${q.question}`);
  }
}