# NEXUS — Learning Studio

A local-first, multi-subject question-practice application. Current release: **v1.2 — Practice Reliability**. This release is **learner read-only**: visitors can practise and save personal progress, but cannot add, edit, delete, import or publish subjects/questions through the UI.

## Starter content

- Python: 10 questions
- Java: 10 questions
- Data Analytics: 10 questions
- Machine Learning: 10 questions

The starter set is intentionally small. It is a foundation for adding reviewed questions over time.

## Run locally

Requires Node.js 18+.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`).

Validate content and create a production build:

```bash
npm run validate
npm run build
npm run preview
```

## Learner features

- Switch between available subjects.
- Filter by topic, difficulty and question status.
- Search question text, code snippets, answer options, topic and question ID.
- Stable shuffle order: questions do not jump around after every answer or re-render.
- Question navigator with unanswered, correct, incorrect and flagged states; the Status filter includes all four.
- Answer checking, explanations and retry.
- Flag questions for review.
- Focus mode, keyboard shortcuts (1–4 to choose; arrow keys to navigate; F to toggle focus) and dark/light theme.
- Configurable timer with start, pause and reset; the countdown uses an absolute end time and resumes accurately after refresh.
- Personal progress stored in the current browser profile.
- Export personal progress only (does not export or replace the question bank).
- Dashboard activity heatmap is computed from saved question attempts, not placeholder activity.

## Content permissions: platform owner only

There are deliberately no public Add Subject, Add Questions, Import Question Bank or content-editing controls. Learner progress is stored separately from the shipped content. On every load, the application takes subjects and questions from `src/data/seed.json`; browser storage cannot replace the shared question bank.

To publish content changes, the platform owner edits the source file and builds/deploys a new release. See `ADMIN_CONTENT_GUIDE.md`. This code-managed release does not include a web admin login. A secure web admin panel would require server-side authentication and a protected database/API; a password stored in frontend code would not be secure.

## Personal progress and privacy

Attempts, flags, theme and timer preference are stored in `localStorage` in the learner's browser. This does not sync between devices. Export progress from Quick actions to back it up. Progress export contains personal attempt data and preferences only; it cannot be imported as a question bank.

## Main project files

- `src/data/seed.json` — **canonical content source**: subjects and questions.
- `src/main.js` — application logic and learner experience.
- `src/styles.css` — design tokens, themes, layout and responsive styling.
- `question-template.json` — starter format for a new MCQ.
- `code-question-template.json` — starter format for a code-snippet MCQ.

## Add more question formats

The current renderer supports single-answer MCQs and code-snippet MCQs (the code is shown in a dedicated code panel). The question `type` field is retained so new renderers can be introduced later (for example multiple-select, true/false, numerical, short answer and code response). Do not add a new `type` until its answer UI and validation logic have been implemented.
