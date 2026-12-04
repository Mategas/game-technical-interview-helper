# The On-Site

A roguelite for practising technical interviews. You pick a hero class (Data Engineer, Backend,
DevOps…) and a difficulty, then fight your way through an "on-site" made of interview rounds. Every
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

## Playing a run

**New Run** opens character select: pick a hero (each guild has its own sprite: builders, data
wizards, infrastructure knights and quality inspectors), optionally a **companion** class for a
multiclass build, a **difficulty** from Casual to Nightmare that sets how hard the questions are,
and 4 to 6 **spells**. Each spell
is a topic: the topics you equip come up most, and the spell helps you when you are stuck (a hint,
a removed wrong option, more time, a shield…). Four soft-skill spells, such as _Clarifying
Question_ and _Rubber Duck_, are always available.

The run is a branching map of interview rounds (Phone Screen, Technical, System Design) that ends
with a **final panel** of three interviewers.

- **Battles**: a correct answer damages the monster; a wrong one costs **Composure** (your
  health). Writing the answer deals ×1.5 damage and saying it out loud ×2. In _Interview_ pacing
  a soft timer runs: when it runs out the monster gets a free hit, but you can still answer.
- **Rooms**: elites drop items, the Docs Library sells them for kudos, a Coffee Break lets you
  rest or re-answer a question you missed, and events offer choices.
- **The panel**: each interviewer has to be convinced within three answers. With an AI connected
  it is a live interview: each one asks follow-ups about what you actually said.
- **Interviewer voice**: 🔊 next to a question reads it aloud with your browser's built-in voice,
  and **Voice on** in the status bar reads every new question as it appears. Each panel
  interviewer gets a voice of their own.
- **Results**: an Offer Letter, or "We'll keep your résumé on file", with your accuracy by topic
  and the missed questions to copy as a study list or practise in Study mode.

Runs are saved in the browser after every step, so **Continue run** picks up where you left off.
Any pack in the Library can be played as a run (**▶ Play as a run**), which is how you rehearse
defending your own take-home. A run's seed is shown at the end: type it in to replay the same map.

## Mock interview

**Mock Interview** (☏ in the side bar) is the real thing without the game: no monsters, no spells,
no second tries. Pick a role (or a pack from your Library), a round (**Phone screen**, 4 questions
in about 20 minutes; **Technical round**, 6 in 45; **Design deep dive**, 3 big questions with
follow-ups), a level and an interviewer (Hiring Manager, Staff Engineer or Bar Raiser). Every
question is answered in your own words, typed or out loud, against an interview clock.

With an AI connected the interviewer grades each answer in their own style, asks follow-ups about
what you actually said, and by default **holds the feedback until the end**, like a real
interview. The **debrief** gives a hire signal (Strong hire, Hire, Lean no hire, No hire), your
score by topic, the full transcript with the interviewer's notes and a strong answer for each
question, and a **Copy the transcript** button that gives you the whole interview as Markdown.
Missed questions go to Study mode in one click. Without an AI you grade yourself after each answer.

## Settings, sound and accessibility

- **Sound**: chiptune music on the map, in battles and in menus (none in Study mode or mock
  interviews), and sound effects for hits, spells, wins and level-ups. All of it is synthesised
  in the browser; there are no audio files. Music and effects have their own volume.
- **Interviewer voice**: read questions aloud automatically, and at what speed.
- **Accessibility**: reduced motion (follows your system by default; turns off screen shake,
  flashes and bobbing in the game view too), larger text, and full keyboard play (number keys pick
  options, Alt+number casts a spell, Enter submits, Ctrl+Enter checks a written answer). Battle
  events are announced to screen readers, focus moves to each new screen's heading, and the main
  screens are checked against WCAG 2.1 AA with axe in the browser tests.

## Progression

Everything you answer, in Study mode or in a run, is remembered in the browser. The **Grimoire**
(from the main menu) shows it all.

- **Spaced review**: each question sits in a box from 0 to 5. A right answer moves it up a box,
  and it comes back in 1, 3, 7, 14 then 30 days; a wrong one drops it two boxes and it comes back
  today. Picking options can only take a question to box 3: the top boxes need Written or Out
  loud answers. **Review N due** starts a Study session with just those questions, and due
  questions are drawn more often in runs too.
- **Topic mastery**: each topic has a rank, from Novice through Apprentice, Adept and Expert to
  Master, from how well you know its best-known questions (up to ten). Your rank powers up that
  topic's spell in runs: more healing, more time, harder crits, and at Expert an extra effect.
  Ranks are fixed when a run starts.
- **Level and résumé perks**: XP comes from study answers (more for harder questions, recall and
  due reviews) and from runs, at the end. Levels unlock résumé perks, such as extra kudos,
  Composure or Focus at the start of a run. You can turn them off in character creation for a
  plain run. Nothing in the game is locked behind a level.
- **Achievements, run history and a daily streak.**
- **Your data**: export your progress to a file, import it in another browser, or reset it.

## The question bank

The built-in questions live in `content/questions/<topic>.yaml`, one file per topic, and every
question can be answered by picking, writing or speaking. All 835 questions over 76 topics run
from difficulty 1 to 5, and every one of the 20 classes is fully stocked (no class is in early
access any more). Questions cover tools and the ideas behind them, so you can map what you know
onto whatever stack the interviewer uses.

**Core topics** are shared by every class, at a lower weight than the class's own topics:
CS Fundamentals, Git, Testing, Networking, System Design, Behavioural, and four that come up in
almost every engineering interview today: **Coding Best Practices** (reviews, refactoring,
naming, dependencies), **Debugging** (bisecting, profilers, flaky failures), **CI/CD**
(pipelines, deployment strategies, migrations, supply chain) and **Agentic Workflows** (tool use,
MCP, context engineering, prompt injection, evals, working with coding agents).

Each guild has its own topics:

| Guild                | Topics                                                                                                                                                                                                                                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Builders             | API Design, Databases, Caching, Concurrency, Distributed Systems, Software Design, Auth, Messaging, JavaScript, TypeScript, React, CSS & Layout, Web Performance, Accessibility, Web Security, Browser, iOS, Android, Mobile Architecture, Game Engines, Game Math, Graphics, C/C++, Operating Systems, Embedded |
| Data & AI            | The Data Engineer topics below, plus Statistics, Experimentation, Analytics, Machine Learning, Deep Learning, MLOps, LLM Engineering                                                                                                                                                                             |
| Infrastructure       | Linux, Containers, Kubernetes, Infrastructure as Code, Observability, Incident Response, SRE, Cloud Architecture, Security Engineering, Database Administration                                                                                                                                                  |
| Quality & Leadership | Test Automation, QA Strategy, Solutions Architecture, People Management, Delivery, Tech Leadership                                                                                                                                                                                                               |

The Data Engineer class has the deepest bank, with 18 topics of its own:

| Topic                         | What it covers                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------- |
| SQL                           | Joins, NULLs, window functions, gaps and islands, MERGE, query plans            |
| Data Modeling                 | Grain, SCDs, fact types, Kimball, Inmon, Data Vault, One Big Table, bridges     |
| ETL/ELT & Pipelines           | Load patterns, idempotency, watermarks, late data, backfills, schema changes    |
| Orchestration                 | Airflow, Dagster, Prefect, Composer, Cloud Scheduler, Workflows, Step Functions |
| Spark                         | Execution model, joins, AQE, skew, small files, memory, Structured Streaming    |
| Kafka & Streaming             | Kafka, Kinesis, Pub/Sub, Pulsar, Flink, delivery semantics, windows, state      |
| dbt & SQL Transformation      | Materialisations, incremental models, tests, contracts, slim CI, SQLMesh        |
| Lakehouse & Table Formats     | Parquet, Avro, Iceberg, Delta, Hudi, partitioning, compaction, catalogs         |
| Cloud Warehouses              | Snowflake, BigQuery, Redshift, ClickHouse: pruning, concurrency, cost           |
| Ingestion & CDC               | Debezium, Fivetran, Airbyte, APIs, webhooks, files, reverse ETL                 |
| Query & Processing Engines    | Trino, Beam/Dataflow, DuckDB, Polars, Dask, Ray, MapReduce                      |
| Data Quality & Observability  | Tests, contracts, anomaly detection, SLAs, circuit breakers, reconciliation     |
| Data Governance & Privacy     | Catalogs, lineage, access control, PII, GDPR erasure, retention                 |
| Data Architecture & Paradigms | OLTP/OLAP, lake vs lakehouse, medallion, Lambda/Kappa, data mesh, outbox        |
| DataOps & Platform            | Environments, write-audit-publish, CI/CD, IaC, secrets, on-call, data branching |
| Python for Data               | Generators, pandas, Polars, PyArrow, testing, concurrency, time zones           |
| Cloud Data Platforms          | AWS/GCP/Azure services, IAM, storage tiers, egress, spot, disaster recovery     |
| Data System Design            | End-to-end designs, estimation, CDC replication, telemetry, tenant analytics    |

For a specific job, a **custom pack** built from the job description or your take-home narrows
the run to what that role actually uses.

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
  was missing, a stronger way to say it, and sometimes a follow-up that pushes deeper on what you
  said (never one you could answer by copying back the feedback).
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

TypeScript, React (all text UI), Phaser 4 (map and battle viewport), Web Audio (synthesised music and
sound effects), Web Speech (dictation and read-aloud), Vite, Zod, Vitest, Playwright and axe.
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
- [x] M4 Battle
- [x] M5 Roguelite run
- [x] M6 Progression
- [x] M7 Data Engineer content wave
- [x] M8 Polish: deeper AI follow-ups, character select with class sprites, questions read
      aloud, sharp viewport text, music and sound effects, Settings, an accessibility pass and
      Mock Interview
- [x] M9 Content wave for every class, new core topics (Coding Best Practices, Debugging, CI/CD,
      Agentic Workflows) and monsters for every guild
