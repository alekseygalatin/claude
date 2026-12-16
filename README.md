# CCAR-P Study

An unofficial study and practice site for **Anthropic's Claude Certified Architect – Professional (CCAR-P)** exam,
aligned to **exam guide v1.1** (effective 7 Dec 2026): 7 domains, 39 skills, 70 items, 120 minutes, pass at 720/1000.
The exam format, fee and policies are confirmed on the official Partner Academy FAQ; the domain weights and skill list come from
third-party summaries of the guide, so check them against the official exam guide.

> Not affiliated with or endorsed by Anthropic. All questions, lessons, flashcards and labs are original practice
> material, not exam content.

## Features

- **Study guide**: one lesson per skill (39), with key concepts, decision rules, exam traps, a worked scenario, self-checks and official links.
- **Practice**: drill by skill, by domain, or mixed (weighted like the exam). Every option has an explanation. Before checking an answer you mark it *sure* or *not sure*.
- **Mock exam**: 70 / 35 / 15 single-answer items drawn by blueprint weight (the real exam is scenario-based multiple choice only), preferring questions you haven't answered yet. Timer, flagging, a navigator and a review screen. You get an estimated scaled score and a per-domain report. An exam in progress survives a reload. "Choose TWO" items stay in practice drills only.
- **Spaced review**: a 5-box Leitner queue for missed or unsure questions and for flashcards.
- **Hands-on labs**: 10 guided exercises with the Claude API, Claude Code, MCP and the Agent SDK, each with a saved checklist.
- **Exam strategy**: binding-constraint reading, distractor patterns, pacing, and a 4-week plan.
- Progress lives in `localStorage`. You can export and import it on the About page.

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

All content is in `src/content/`. See [`docs/CONTENT_GUIDE.md`](docs/CONTENT_GUIDE.md) for the format and quality
rules. `src/content/content.test.ts` enforces coverage of every skill and the structure of every question.
