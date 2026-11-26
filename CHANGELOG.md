# Changelog

## 1.2.0 — Practice reliability

- Made shuffle order stable across UI re-renders and answer checks.
- Added a dedicated Flagged status filter.
- Restores a question's last checked answer when revisiting it.
- Resets the current question safely when status filters remove the answered question.
- Added timer duration settings, reset, pause/resume, absolute-deadline countdown and reload recovery.
- Added keyboard shortcuts: 1–4 select options, arrow keys navigate, F toggles focus mode.
- Replaced decorative dashboard heatmap values with the learner's locally recorded question-attempt dates.
- Moved code examples into a dedicated code panel and strengthened content validation for code questions and hints.
- Preserved owner-only content management: question/subject banks still come only from `src/data/seed.json`.

## 1.1.0 — Owner-managed content

- Removed public content editing and question-bank import controls.
- Limited browser storage to learner progress and preferences.
- Established `src/data/seed.json` as the published content source.
- Corrected `vite.config.js` line endings so it no longer triggers the previous Vite syntax error.
