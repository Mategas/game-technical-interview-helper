# The On-Site

A roguelite for practising technical interviews. You pick a class (Data Engineer, Backend, DevOps…)
and a seniority level, then fight your way through an "on-site" made of interview rounds. Every
encounter is a question. You can pick the answer, **write** it, or **say it out loud**, which is
closer to a real interview.

It also has **custom runs**: give it your take-home exercise or a job description and it builds a
run of questions about _your_ project, so you can practise defending it.

> Status: early development. See the milestone list below.

## Running it

```bash
npm install
npm run dev
```

Other scripts:

| Script                 | What it does                                                           |
| ---------------------- | ---------------------------------------------------------------------- |
| `npm run build`        | Builds the question content, type-checks and bundles to `dist/`        |
| `npm test`             | Unit tests (Vitest)                                                    |
| `npm run test:e2e`     | Browser tests (Playwright) against a production build                  |
| `npm run content:lint` | Checks the question bank for duplicates, missing rubrics, answer bias… |
| `npm run lint`         | ESLint                                                                 |

## Privacy

There is no backend. Your progress, your packs and (if you choose to remember it) your AI key stay
in your browser. AI features call the provider you pick **directly from your browser**; nothing goes
through a server of ours.

## Tech

TypeScript, React (all text UI), Phaser 4 (map and battle viewport), Vite, Zod, Vitest, Playwright.
The production build ships a strict Content-Security-Policy that only allows connections to the
supported AI providers.

## Deploying

Pushing to `main` builds and deploys to GitHub Pages through `.github/workflows/deploy.yml`.
Enable it once in the repository settings: **Settings → Pages → Source: GitHub Actions**.
The build uses relative paths, so the `dist/` folder can also be zipped and uploaded to itch.io.

## Milestones

- [x] M0 Project setup
- [ ] M1 Question schema and content pipeline
- [ ] M2 Question renderers, Study mode, Written mode
- [ ] M3 AI Link and custom runs
- [ ] M4 Battle
- [ ] M5 Roguelite run
- [ ] M6 Progression
- [ ] M7 Data Engineer content wave
- [ ] M8 Polish (music, SFX, accessibility, Mock Interview)
