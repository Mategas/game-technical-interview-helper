import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { extractJson, parseJsonLenient } from '@/core/ai/json';
import { fixUpPrompt, mergeFixes, parseAiOutput } from '@/core/import/parseAiOutput';
import { EXAMPLE_PACK, buildCopyPrompt, buildGenerationPrompt } from '@/core/import/promptBuilder';
import { Pack, validatePackLenient } from '@/core/schema/pack';
import {
  classifyPath,
  includedTokens,
  packFile,
  packProject,
  redactSecrets,
  renderProject,
  stripNotebook,
} from '@/core/import/projectPacker';
import { estimateCost, estimateTokens, formatUsd } from '@/core/ai/cost';
import { generatePack, generationMaxTokens } from '@/core/import/generatePack';
import type { AiProvider } from '@/core/ai/types';

const PACK = JSON.stringify(EXAMPLE_PACK);

describe('EXAMPLE_PACK', () => {
  it('is a valid pack, so the prompt never teaches an invalid format', () => {
    const r = Pack.safeParse(EXAMPLE_PACK);
    expect(r.success, r.success ? '' : JSON.stringify(r.error.issues)).toBe(true);
  });
});

describe('extractJson / parseJsonLenient', () => {
  it('finds JSON in fences or surrounded by prose', () => {
    expect(extractJson('Here you go:\n```json\n{"a":1}\n```\nEnjoy!')).toBe('{"a":1}');
    expect(extractJson('Sure! {"a": {"b": 2}} Hope it helps')).toBe('{"a": {"b": 2}}');
    expect(extractJson('no json here')).toBeNull();
  });

  it('repairs trailing commas, comments and truncation', () => {
    expect(parseJsonLenient('{"a": [1, 2,], // note\n}').value).toEqual({ a: [1, 2] });
    const cut = parseJsonLenient('{"questions": [{"id": "x", "prompt": "Why');
    expect(cut.repaired).toBe(true);
    expect(cut.value).toEqual({ questions: [{ id: 'x', prompt: 'Why' }] });
  });
});

describe('parseAiOutput', () => {
  it('imports a clean pack', () => {
    const r = parseAiOutput(PACK);
    expect(r.fatal).toEqual([]);
    expect(r.pack?.questions).toHaveLength(3);
    expect(r.repaired).toBe(false);
  });

  it('imports fenced output with prose around it', () => {
    const r = parseAiOutput(`Here is your pack!\n\n\`\`\`json\n${PACK}\n\`\`\`\n\nGood luck.`);
    expect(r.pack?.questions).toHaveLength(3);
  });

  it('accepts a bare array of questions and wrapped packs', () => {
    expect(parseAiOutput(JSON.stringify(EXAMPLE_PACK.questions)).pack?.questions).toHaveLength(3);
    expect(parseAiOutput(JSON.stringify({ pack: EXAMPLE_PACK })).pack?.meta.id).toBe(
      'acme-orders-takehome',
    );
  });

  it('keeps the valid questions of a partly invalid pack and explains the rest', () => {
    const broken = structuredClone(EXAMPLE_PACK) as unknown as {
      questions: Record<string, unknown>[];
    };
    broken.questions[0]!.options = [
      { text: 'a', correct: true },
      { text: 'b', correct: true },
    ];
    const r = parseAiOutput(JSON.stringify(broken));
    expect(r.pack?.questions.map((q) => q.id)).toEqual(['acme-002', 'acme-003']);
    expect(r.rejected[0]?.errors.join()).toMatch(/exactly 1 correct/);

    const prompt = fixUpPrompt(r);
    expect(prompt).toContain('questions[0] (id "acme-001")');
    expect(prompt).toContain('{"questions": [');
  });

  it('fills missing topics from the pack meta', () => {
    const noTopics = structuredClone(EXAMPLE_PACK) as unknown as {
      questions: Record<string, unknown>[];
    };
    delete noTopics.questions[2]!.topics;
    const r = parseAiOutput(JSON.stringify(noTopics));
    expect(r.pack?.questions[2]?.topics).toEqual(['etl-pipelines']);
  });

  it('reports a useful fatal error for garbage', () => {
    const r = parseAiOutput('I cannot help with that.');
    expect(r.pack).toBeNull();
    expect(r.fatal[0]).toMatch(/No JSON/);
  });

  it('merges corrected questions from a fix-up answer', () => {
    const base = validatePackLenient({
      ...EXAMPLE_PACK,
      questions: EXAMPLE_PACK.questions.slice(1),
    }).pack!;
    const fix = JSON.stringify({
      questions: [EXAMPLE_PACK.questions[0], EXAMPLE_PACK.questions[1]],
    });
    const merged = mergeFixes(base, fix);
    expect(merged.added).toBe(1);
    expect(merged.pack.questions.map((q) => q.id)).toEqual(['acme-002', 'acme-003', 'acme-001']);
  });
});

describe('prompt builder', () => {
  const files = packProject([
    { path: 'proj/src/load.py', size: 40, text: 'def load():\n    return 1\n' },
    { path: 'proj/node_modules/x/index.js', size: 10, text: null },
  ]);
  const base = {
    role: 'Data Engineer',
    seniority: 'mid' as const,
    count: 30,
    knownTopics: [{ id: 'sql', name: 'SQL' }],
  };

  it('embeds the project, the format and the rules', () => {
    const { system, prompt } = buildGenerationPrompt({
      ...base,
      source: { kind: 'project', title: 'Orders ELT', files, brief: 'Build a daily ELT.' },
    });
    expect(system).toContain('type Pack = {');
    expect(prompt).toContain('<file path="src/load.py">');
    expect(prompt).not.toContain('node_modules');
    expect(prompt).toContain('Write exactly 30 questions');
    expect(prompt).toContain('sql (SQL)');
    expect(prompt).toContain('<assignment_brief>');
  });

  it('asks the player to attach files when they are not inlined', () => {
    const text = buildCopyPrompt(
      { ...base, source: { kind: 'project', title: 'X', files } },
      false,
    );
    expect(text).toContain('solution is attached');
    expect(text).not.toContain('<file path=');
  });

  it('covers job descriptions and topics', () => {
    expect(
      buildCopyPrompt({ ...base, source: { kind: 'job', text: 'We use Spark.' } }, true),
    ).toContain('<job_description>');
    expect(
      buildGenerationPrompt({ ...base, source: { kind: 'topic', topic: 'Rust async' } }).prompt,
    ).toContain('Rust async');
  });

  it('keeps code questions to subjects that have code, and diagram faults to drawn steps', () => {
    const { system, prompt } = buildGenerationPrompt({
      ...base,
      source: { kind: 'topic', topic: 'Basket weaving' },
    });
    expect(system).not.toContain('technical interviewer');
    expect(prompt).toContain('Never invent pseudo-code');
    expect(prompt).toContain('Never ask what is missing from a diagram');
    expect(prompt).not.toContain('realistic code and scenarios');
  });
});

describe('project packer', () => {
  it('skips dependencies, lockfiles, binaries and credentials files', () => {
    expect(classifyPath('node_modules/a/b.js', 10)).toBe('dependency-or-build');
    expect(classifyPath('app/.venv/lib/x.py', 10)).toBe('dependency-or-build');
    expect(classifyPath('package-lock.json', 10)).toBe('lockfile');
    expect(classifyPath('data/out.parquet', 10)).toBe('binary');
    expect(classifyPath('.env', 10)).toBe('credentials-file');
    expect(classifyPath('.env.example', 10)).toBeNull();
    expect(classifyPath('src/main.py', 10)).toBeNull();
  });

  it('redacts credentials but keeps placeholders', () => {
    const src = [
      'DB_URL = "postgres://etl:Sup3rSecret!@db:5432/orders"',
      'api_key = "abcd1234efgh5678"',
      'password = "changeme"',
      'AWS_ACCESS_KEY_ID=AKIAABCDEFGHIJKLMNOP',
      'SECRET_TOKEN=xyz987654321',
      'DB_PASSWORD = "wh1sky-tang0"',
      "warehouse_api_key: 'qwerty-98765'",
      'max_tokens = "4000"',
      'API_TOKEN = os.environ["PARTNER_API_TOKEN"]',
      'DSN = f"postgresql://etl:{DB_PASSWORD}@localhost/db"',
    ].join('\n');
    const { text, found } = redactSecrets(src);
    expect(text).not.toContain('Sup3rSecret');
    expect(text).not.toContain('abcd1234efgh5678');
    expect(text).not.toContain('AKIAABCDEFGHIJKLMNOP');
    expect(text).not.toContain('xyz987654321');
    expect(text).not.toContain('wh1sky-tang0');
    expect(text).not.toContain('qwerty-98765');
    expect(text).toContain('max_tokens = "4000"');
    expect(text).toContain('API_TOKEN = os.environ["PARTNER_API_TOKEN"]');
    expect(text).toContain('etl:{DB_PASSWORD}@');
    expect(text).toContain('password = "changeme"');
    expect(found).toEqual(
      expect.arrayContaining(['password in URL', 'AWS key', 'password or key']),
    );
  });

  it('strips notebook outputs and samples large data files', () => {
    const nb = JSON.stringify({
      cells: [
        { cell_type: 'markdown', source: ['# EDA'] },
        { cell_type: 'code', source: 'df.head()', outputs: [{ data: 'x'.repeat(5000) }] },
      ],
    });
    expect(stripNotebook(nb)).toBe('# %% [markdown 1]\n# EDA\n\n# %% [code 2]\ndf.head()');

    const csv = Array.from({ length: 5000 }, (_, i) => `${i},row`).join('\n');
    const packed = packFile({ path: 'data/orders.csv', size: csv.length, text: csv });
    expect(packed.sampled).toBe(true);
    expect(packed.content.split('\n').length).toBeLessThan(30);
  });

  it('turns files off by default when skipped, strips a single top folder, and renders', () => {
    const files = packProject([
      { path: 'repo/src/a.py', size: 5, text: 'x = 1' },
      { path: 'repo/.env', size: 20, text: 'PASSWORD=hunter2hunter2' },
      { path: 'repo/logo.png', size: 100, text: null },
    ]);
    expect(files.map((f) => [f.path, f.include])).toEqual([
      ['.env', false],
      ['logo.png', false],
      ['src/a.py', true],
    ]);
    expect(files[0]!.content).toContain('[REDACTED]');
    expect(includedTokens(files)).toBeGreaterThan(0);
    const out = renderProject(files);
    expect(out).toContain('(not sent) .env');
    expect(out).toContain('<file path="src/a.py">');
    expect(out).not.toContain('hunter2');
  });
});

describe('cost', () => {
  it('estimates tokens and prices', () => {
    expect(estimateTokens('a'.repeat(400))).toBe(100);
    const c = estimateCost(100_000, 10_000, { price: { input: 4, output: 20 } });
    expect(c.usd).toBeCloseTo(0.6);
    expect(formatUsd(c.usd)).toBe('≈ $0.60');
    expect(formatUsd(estimateCost(1, 1, { free: true }).usd)).toBe('free');
    expect(formatUsd(estimateCost(1, 1, undefined).usd)).toBe('price unknown');
  });
});

describe('generatePack', () => {
  const opts = {
    source: { kind: 'topic' as const, topic: 'Airflow' },
    seniority: 'mid' as const,
    count: 3,
    knownTopics: [{ id: 'airflow', name: 'Airflow' }],
  };

  function fakeProvider(answers: string[]) {
    const calls: { prompt: string; system: string }[] = [];
    const provider: AiProvider = {
      kind: 'openrouter',
      async complete(_model, req) {
        calls.push({ prompt: req.prompt, system: req.system });
        const text = answers[calls.length - 1] ?? '';
        req.onText?.(text);
        return { text, truncated: false, usage: { inputTokens: 100, outputTokens: 50 } };
      },
    };
    return { provider, calls };
  }

  it('returns a valid pack in one call', async () => {
    const { provider, calls } = fakeProvider([JSON.stringify(EXAMPLE_PACK)]);
    const g = await generatePack(provider, 'm', opts);
    expect(calls).toHaveLength(1);
    expect(g.result.pack?.questions).toHaveLength(EXAMPLE_PACK.questions.length);
    expect(g.fixed).toBe(0);
    expect(g.usage).toEqual({ inputTokens: 100, outputTokens: 50 });
  });

  it('re-sends only the rejected questions and merges the fixes', async () => {
    const good = EXAMPLE_PACK.questions[0];
    const broken = { ...EXAMPLE_PACK.questions[2], id: 'broken-one', modelAnswer: undefined };
    const first = JSON.stringify({ ...EXAMPLE_PACK, questions: [good, broken] });
    const fix = JSON.stringify({ questions: [{ ...EXAMPLE_PACK.questions[2], id: 'broken-one' }] });
    const { provider, calls } = fakeProvider([first, fix]);
    const g = await generatePack(provider, 'm', opts);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.prompt).toContain('broken-one');
    expect(calls[1]!.prompt).not.toContain(good.id);
    expect(g.fixed).toBe(1);
    expect(g.result.pack?.questions.map((q) => q.id)).toEqual([good.id, 'broken-one']);
    expect(g.result.rejected).toHaveLength(0);
    expect(g.usage.inputTokens).toBe(200);
  });

  it('keeps the valid questions when the fix-up call fails', async () => {
    const broken = { ...EXAMPLE_PACK.questions[2], id: 'broken-one', rubric: [] };
    const first = JSON.stringify({
      ...EXAMPLE_PACK,
      questions: [EXAMPLE_PACK.questions[0], broken],
    });
    let n = 0;
    const provider: AiProvider = {
      kind: 'anthropic',
      async complete() {
        if (n++ === 0) return { text: first, truncated: true };
        throw new Error('network down');
      },
    };
    const g = await generatePack(provider, 'm', opts);
    expect(g.truncated).toBe(true);
    expect(g.result.pack?.questions).toHaveLength(1);
    expect(g.result.rejected).toHaveLength(1);
  });

  it('sizes the output budget by question count', () => {
    expect(generationMaxTokens(20, 'openrouter')).toBe(32_000);
    expect(generationMaxTokens(5, 'ollama')).toBe(11_000);
    expect(generationMaxTokens(5, 'anthropic')).toBe(64_000);
  });
});

describe('AI round-trip: answer to the sample take-home prompt', () => {
  // tests/fixtures/sample-takehome-pack.json is an answer written to the copy prompt for
  // tests/fixtures/sample-takehome, the way an AI tool would reply. It must import cleanly.
  const text = readFileSync(
    fileURLToPath(new URL('../fixtures/sample-takehome-pack.json', import.meta.url)),
    'utf8',
  );

  it('imports with no rejected questions and follows the prompt rules', () => {
    const r = parseAiOutput(text);
    expect(r.fatal).toEqual([]);
    expect(r.rejected).toEqual([]);
    const pack = r.pack!;
    expect(pack.questions).toHaveLength(10);
    expect(new Set(pack.questions.map((q) => q.type)).size).toBeGreaterThanOrEqual(8);
    expect(pack.meta.glossary!.length).toBeGreaterThanOrEqual(6);
    const used = new Set(pack.questions.flatMap((q) => q.topics));
    for (const t of used) expect(pack.meta.topics.map((x) => x.id)).toContain(t);
    for (const q of pack.questions) {
      if (q.type === 'spot_the_bug') {
        const lines = q.code!.source.split('\n').length;
        for (const l of q.bugLines) expect(l).toBeLessThanOrEqual(lines);
      }
    }
  });

  it('also imports when wrapped in chat prose and a code fence', () => {
    const r = parseAiOutput(`Sure! Here's your pack:\n\n\`\`\`json\n${text}\n\`\`\`\n\nGood luck!`);
    expect(r.rejected).toEqual([]);
    expect(r.repaired).toBe(false);
  });
});
