# NEXUS — Learning Studio

A modular, local-first multi-subject question practice application.

## Included in this starter

- Python, Java, Data Analytics and Machine Learning: 10 starter MCQs each (40 total).
- Add subjects from the My Subjects page.
- Add questions by pasting one JSON question or an array of questions.
- Import/export the complete subject and question bank as JSON.
- Filters: topic, difficulty, question status and text/ID search.
- Shuffle, question navigator, answer checking, explanations and flag for review.
- Timer setup for timed practice, focus mode and dark/light theme.
- Progress is saved in this browser using localStorage.
- Responsive layout with a collapsible mobile sidebar.

## Run

Requires Node.js 18+.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (normally http://localhost:5173).

To create a production build:

```bash
npm run build
npm run preview
```

## Add a question in the app

Open **Practice → Add questions** (or use the plus button in the header) and paste a JSON object or array.

Example:

```json
{
  "id": "PY-011",
  "subjectId": "python",
  "topic": "Functions",
  "difficulty": "Medium",
  "type": "mcq",
  "question": "Which keyword defines a function in Python?",
  "options": ["func", "def", "function", "lambda"],
  "correctAnswer": 1,
  "explanation": "The def keyword starts a function definition.",
  "hint": "It is a three-letter keyword."
}
```

`correctAnswer` is zero-based: 0=A, 1=B, 2=C, 3=D. IDs must be unique. The `subjectId` must match an existing subject. You can add multiple questions by pasting an array.

Supported initial question format is single-answer MCQ. The `type` field is stored so additional question renderers (multi-select, true/false, numerical, short answer, code response) can be added without changing the subject architecture.

## Add a subject

Open **My Subjects → Add subject**. The subject is added to the app and becomes available for question imports. Subject IDs are generated from the name.

## Backup and portability

Use **Quick actions → Export data** to download a JSON backup containing subjects, questions, attempts, flags, theme and timer preferences. Import a compatible backup using **Import question bank**. Import replaces the current local workspace, so export a backup first.

## Data and customisation

- Starter question data: `src/data/seed.json`
- UI and application logic: `src/main.js`
- Central design tokens and responsive styles: `src/styles.css`
- Persistent state key: `nexus-studio-v1`

This release is local-first: progress stays in the current browser profile and does not sync between devices. Keep regular JSON backups. The starter bank is a 10-question-per-subject sample, not a complete syllabus bank.
