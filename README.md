# Claude Architect Study (CCAR-P and CCAR-F)

An unofficial study and practice site for Anthropic's two architect certifications. Pick an exam on the home page or
switch from the header. Progress is kept separately for each exam.

- **CCAR-P: Claude Certified Architect – Professional**, aligned to **exam guide v1.1** (effective 7 Dec 2026): 7 domains,
  39 skills, 70 items, 120 minutes, pass at 720/1000. The format, fee and policies are confirmed on the official
  Partner Academy FAQ. The domain weights and skill list come from third-party summaries of the guide, so check them
  against the official exam guide.
- **CCAR-F: Claude Certified Architect – Foundations**, aligned to the official **exam guide v1.0** (effective July 2026):
  5 domains, 30 task statements, 6 scenarios (4 drawn per exam), 60 multiple-choice and multiple-response items,
  120 minutes, pass at 720/1000.

> Not affiliated with or endorsed by Anthropic. All questions, lessons, flashcards and labs are original practice
> material, not exam content.

## Features

- **Study guide**: one lesson per skill or task statement, with key concepts, decision rules, exam traps, a worked scenario, self-checks and official links. CCAR-F lessons add "How it shows up in the scenarios".
- **Practice**: drill by skill, by domain, by scenario (CCAR-F) or mixed (weighted like the exam). Every option has an explanation. Before checking an answer you mark it *sure* or *not sure*.
- **Mock exam**, in each exam's real format:
  - **CCAR-P**: 70, 35 or 15 single-answer items drawn by blueprint weight.
  - **CCAR-F**: 4, 2 or 1 random scenarios with 15 items each, multiple-response included and grouped by scenario with the scenario brief shown.
  - Both prefer questions you haven't answered yet and include a timer, flagging, a navigator and a review screen. You get an estimated scaled score and a report by domain (and by scenario for CCAR-F). An exam in progress survives a reload.
- **Spaced review**: a 5-box Leitner queue for missed or unsure questions and for flashcards.
- **Trap Radar**: every distractor in both banks is tagged with the reasoning trap it sets (18 traps, see
  `src/content/traps.ts`). The site tracks which traps you fall for, first exposures against recent ones. It offers a
  drill per trap, a dashboard panel and a shareable PNG progress card.
- **Optional Claude features (bring your own key)**:
  - **Ask Claude why a wrong pick looked right.** Claude diagnoses the belief behind your pick.
  - **Trap gauntlet.** Claude writes five new items aimed at your worst trap. Each item has to pass the bank's structural checks, and a second, blind Claude call has to reach the same answer; anything else is dropped.
  - **Where generated items go.** They're labelled AI-generated and stay out of mocks and the readiness score.
  - **API key handling.** The key is kept in its own browser storage entry and is never included in exports. It is sent only to `api.anthropic.com`.
- **Hands-on labs**: guided exercises with the Claude API, Claude Code, MCP and the Agent SDK, each with a saved checklist.
- **Exam strategy**: a page for each exam on reading items, distractor patterns, pacing, and a 4-week plan.
- Progress lives in `localStorage` under a separate key for each exam. You can export and import it on the About page.
- Links from before CCAR-F was added (`#/study/d3.1`) redirect to CCAR-P (`#/p/study/d3.1`).

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit, content-validation and UI flow tests
npm run build      # type-check + production build into dist/
```

Stack: Vite, React 18, TypeScript, Tailwind CSS v4, react-router (HashRouter), react-markdown, Vitest + Testing Library.

## Deploy to GitHub Pages

1. Push to `main` on GitHub.
2. In the repo, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. The workflow `.github/workflows/deploy.yml` tests, builds and publishes `dist/`. The site will be at
   `https://<user>.github.io/<repo>/`. `base: './'` and hash routing make it work under any repo name.

## Content

Content lives in `src/content/ccarp/` and `src/content/ccarf/`. Each exam's `index.ts` builds its `ExamConfig`, and
`src/content/exams.ts` registers both. See [`docs/CONTENT_GUIDE.md`](docs/CONTENT_GUIDE.md) for the format and quality
rules. `src/content/content.test.ts` enforces coverage of every skill and the structure of every question. For CCAR-F it also
checks scenario fit, coverage of every exam-guide objective and the item count for each scenario.
