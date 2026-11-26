# NEXUS — Owner-only content authoring guide

This build is learner read-only. Only maintain the question bank in source control and publish a new build when you want learners to see new subjects or questions. Do not add an admin password to frontend JavaScript: users can inspect downloaded frontend files.

## Canonical file

Edit `src/data/seed.json`. It contains two top-level arrays: `subjects` and `questions`. The app imports this file directly; this is the single source of truth.

## Add a subject

Append an object to `subjects`:

```json
{
  "id": "deep-learning",
  "name": "Deep Learning",
  "description": "Neural networks and deep learning systems",
  "accent": "#A28DAF",
  "icon": "DL"
}
```

The `id` must be unique and URL/storage friendly. Use this exact ID in each question's `subjectId`.

## Add a question

Append an object to `questions`. Use `question-template.json` for ordinary MCQs or `code-question-template.json` for code-snippet MCQs:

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

Rules:

- IDs must be globally unique. Never reuse an ID for a different question.
- `subjectId` must match an entry in `subjects`.
- `difficulty` should be `Basic`, `Medium`, `Hard` or `Expert`.
- Current renderer requires exactly four distinct options.
- `correctAnswer` is zero-based: 0 = A, 1 = B, 2 = C, 3 = D.
- `topic` is the topic filter value; reuse consistent topic names within a subject.
- `type` can be `mcq` or `code`. For `code`, put the snippet in a separate `code` field; it renders in a dedicated code panel above the answer options. Both formats currently use four MCQ options. Other formats need a matching renderer and validator before publication.
- Write a useful explanation and hint.

## Validate and publish content

Run the content validator after editing:

```bash
npm run validate
```


1. Edit `src/data/seed.json`.
2. Run `npm run dev` and test the questions in the browser.
3. Run `npm run build` and confirm the build completes.
4. Commit and push the source changes to the owner's repository.
5. Deploy the new build to the hosting provider.

Visitors only receive the published build. They do not get content-authoring controls. A static website cannot reliably prove the identity of an administrator at runtime; for a future web-based admin portal, add server-side login, authorisation and a protected database/API.


## Code-question example

```json
{
  "id": "PY-012",
  "subjectId": "python",
  "topic": "Collections",
  "difficulty": "Medium",
  "type": "code",
  "question": "What is printed by this code?",
  "code": "items = [1, 2]\nitems.append([3, 4])\nprint(len(items))",
  "options": ["2", "3", "4", "5"],
  "correctAnswer": 1,
  "explanation": "append adds its argument as one element, so the outer list has three elements.",
  "hint": "append adds one object to the list."
}
```
