# NEXUS Deep Learning — Rebased 600-Question Semantic Review

## Corrected allocation

The prior delivery incorrectly divided the bank into 200 syllabus and 100 beyond-syllabus questions. It has been replaced by three separate collections: 300 core syllabus concepts, 200 practical syllabus MCQs, and 100 beyond-syllabus expert MCQs.

## Preserved material and reclassification

- `DL-001` is preserved exactly from the user-uploaded seed and counted as core question 1.
- 117 suitable earlier syllabus MCQs were carried into the core collection with category-scoped IDs; 182 new conceptual MCQs complete the other 299 core items.
- 82 earlier code-focused items were carried into practical; 118 additional practical MCQs were authored to reach 200.
- The 100 advanced items were retained in the beyond-syllabus section and assigned `DL-X-*` IDs.
- Sixteen conceptual drafts were excluded because the learning objective was already covered (examples: basic learning-rate definition, dropout purpose, RNN definition, Inception overview, GAN generator objective, and BatchNorm batch statistics).
- Practical questions were checked for overlap with core questions by expected learner action: explaining a concept and calculating/debugging/applying it are treated as distinct only when they assess genuinely different objectives.
- A repeated PyTorch inference/code pattern was replaced with a TensorFlow data-prefetch practical item. A repeated L1-norm practical was replaced with a Frobenius-norm matrix calculation.

## Section totals and styles

| Section | Count | Types |
|---|---:|---|
| Core syllabus | 300 | 300 `mcq` |
| Practical syllabus | 200 | 114 `code`, 86 `mcq` |
| Beyond syllabus | 100 | 100 `mcq` |

`code` is a presentation marker for a question carrying a code snippet; it is still a four-option MCQ, not a free-response assessment.

## Automated comparison

The integrated 640-question file was checked across all five subjects. At the configured lexical thresholds, the latest Node validator found no exact normalized stem duplicates, no duplicate code snippets, no near-duplicate lexical candidates, no repeated wording-pattern warnings, and no structural warnings/errors.

## Important limitations

- Similarity algorithms cannot reliably recognize every paraphrase or determine whether two questions share the same learning objective. Zero lexical candidates is not a guarantee of semantic uniqueness.
- Python AST parsing of 114 practical snippets found no syntax failures; this does not execute TensorFlow/PyTorch operations or verify package-version/runtime assumptions.
- An educator should review calculations, framework-version-specific details, and question difficulty before using the bank in a high-stakes assessment.
