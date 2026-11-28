# Semantic Duplicate Review — NEXUS NLP & Computer Vision

## Automated comparison results

- New questions reviewed: **600**
- Exact normalized stem duplicates inside the new bank: **0**
- Exact normalized stem duplicates against the existing 640-question baseline: **0**
- Duplicate normalized code snippets: **0**
- Intentional high-similarity contrast pairs manually reviewed: **3**

## Reviewed contrast pairs

### NCV-C-232 / NCV-C-233
- A morphological opening consists of:
- A morphological closing consists of:
- Review: Morphological opening and closing are complementary but distinct operations (erosion followed by dilation versus dilation followed by erosion).

### NCV-C-021 / NCV-C-022
- A syntagmatic relationship concerns:
- A paradigmatic relationship concerns:
- Review: Syntagmatic relations concern combination/linear co-occurrence; paradigmatic relations concern substitution/choice. The similar stems are a deliberate contrast check.

### NCV-P-073 / NCV-P-074
- Two word vectors are u=(1,0) and v=(0,1). What is their cosine similarity?
- Two vectors are u=(1,1) and v=(2,2). What is their cosine similarity?
- Review: The first vector pair is orthogonal (cosine 0); the second is collinear (cosine 1). The repeated calculation format tests different outcomes and interpretation.

## Cross-subject review

The existing Deep Learning bank already contains general LSTM, Transformer, attention, BERT, embeddings, CNN and ViT material. New questions were compared against that complete 600-question Deep Learning set. Exact stem matches were not found after excluding two draft items; some broad architectural concepts are necessarily common to both subjects, but the new bank emphasizes NLP/CV course-specific objectives and applications.

## Limitation

Lexical comparison cannot prove semantic uniqueness. This review includes manual inspection of the closest wording pairs and cross-subject concept families. A human instructor should still review domain-specific answer keys before a high-stakes examination.
