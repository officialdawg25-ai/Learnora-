# Explanations in other languages

The laboratory is in English. The tutor can show its explanations in another language as soon as a reviewed pack exists. There are none yet, so learners see no language choice.

1. Copy `strings.csv` and fill in the `translation` column. Leave a science term in English when the language has no settled term, and say so in the note.
2. A second speaker of the language who teaches the science reviews every line.
3. Add the pack to `ALL` in `src/science/languages/index.ts` with the reviewer's name and the date. A pack without both is ignored.
4. A sentence that is missing from a pack stays in English.

`node scripts/science/strings.mjs` writes `strings.csv` again after the practicals change. The build fails when it is out of date.
