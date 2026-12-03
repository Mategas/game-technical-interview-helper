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

## Connecting an AI (optional)

Open **AI Link** (◎ in the side bar) and pick a provider. You use your own account; the game has
no server and no account of its own.

| Provider              | How you connect                                     | Cost                                      |
| --------------------- | --------------------------------------------------- | ----------------------------------------- |
| OpenRouter            | One-click **Connect** (no key to copy)              | Free models available, others pay-per-use |
| Google Gemini         | Free API key from Google AI Studio                  | Free tier (Google may use the prompts)    |
| Anthropic Claude      | API key                                             | Pay-per-use                               |
| OpenAI and compatible | API key (OpenAI, Groq, Mistral, DeepSeek, xAI)      | Pay-per-use                               |
| Ollama / LM Studio    | Local server URL (allow this page's origin in CORS) | Free and private                          |

With an AI connected:

- **Written and spoken answers are graded like an interviewer would**: key points covered, what
  was missing, a stronger way to say it, and sometimes a follow-up question about your answer.
- **Custom packs are one click**: pick your take-home folder or zip (or paste a job ad, or name a
  topic). The **What will be sent** list shows each file before anything leaves the page.
  Dependencies, binaries, lockfiles and credential files are left out, and anything that looks like
  a password or key is replaced with `[REDACTED]`.

Without an AI, everything still works: written answers are self-graded with keyword hints, and
**Custom pack → With any AI chat** gives you a prompt to paste into ChatGPT, Claude or Gemini.
Paste the answer back and the game checks it question by question, with a fix-up prompt for any
that are broken.

Packs live in the **Library**, where you can study them, export them as `.json` to share, or
import packs from others.

Using a ChatGPT subscription directly is being looked into: see
[docs/research/sign-in-with-chatgpt.md](docs/research/sign-in-with-chatgpt.md).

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
- [x] M1 Question schema and content pipeline
- [x] M2 Question renderers, Study mode, Written mode
- [x] M3 AI Link and custom runs
- [ ] M4 Battle
- [ ] M5 Roguelite run
- [ ] M6 Progression
- [ ] M7 Data Engineer content wave
- [ ] M8 Polish (music, SFX, accessibility, Mock Interview)
