import type { HighlighterCore, ThemedToken } from 'shiki/core';

/**
 * Lazily created Shiki highlighter with a fixed set of languages and the JavaScript regex
 * engine (no WASM, so it works under our strict CSP).
 */
let highlighterPromise: Promise<HighlighterCore> | null = null;

const LANGS: Record<string, () => Promise<unknown>> = {
  sql: () => import('@shikijs/langs/sql'),
  python: () => import('@shikijs/langs/python'),
  yaml: () => import('@shikijs/langs/yaml'),
  json: () => import('@shikijs/langs/json'),
  bash: () => import('@shikijs/langs/bash'),
  shellscript: () => import('@shikijs/langs/shellscript'),
  typescript: () => import('@shikijs/langs/typescript'),
  javascript: () => import('@shikijs/langs/javascript'),
  tsx: () => import('@shikijs/langs/tsx'),
  scala: () => import('@shikijs/langs/scala'),
  java: () => import('@shikijs/langs/java'),
  kotlin: () => import('@shikijs/langs/kotlin'),
  swift: () => import('@shikijs/langs/swift'),
  go: () => import('@shikijs/langs/go'),
  rust: () => import('@shikijs/langs/rust'),
  c: () => import('@shikijs/langs/c'),
  cpp: () => import('@shikijs/langs/cpp'),
  csharp: () => import('@shikijs/langs/csharp'),
  html: () => import('@shikijs/langs/html'),
  css: () => import('@shikijs/langs/css'),
  dockerfile: () => import('@shikijs/langs/dockerfile'),
  hcl: () => import('@shikijs/langs/hcl'),
};

const ALIASES: Record<string, string> = {
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  ts: 'typescript',
  js: 'javascript',
  jsx: 'tsx',
  yml: 'yaml',
  'c++': 'cpp',
  cs: 'csharp',
  terraform: 'hcl',
  tf: 'hcl',
  docker: 'dockerfile',
  postgres: 'sql',
  postgresql: 'sql',
  mysql: 'sql',
  jinja: 'sql',
  'sql+jinja': 'sql',
  pyspark: 'python',
};

export const THEME = 'github-dark-default';

export function resolveLang(lang: string | undefined): string | null {
  const l = (lang ?? '').toLowerCase().trim();
  const id = ALIASES[l] ?? l;
  return id in LANGS ? id : null;
}

async function getHighlighter(): Promise<HighlighterCore> {
  if (!highlighterPromise) {
    highlighterPromise = (async () => {
      const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
        import('shiki/core'),
        import('shiki/engine/javascript'),
      ]);
      return createHighlighterCore({
        themes: [import('@shikijs/themes/github-dark-default')],
        langs: [],
        engine: createJavaScriptRegexEngine({ forgiving: true }),
      });
    })();
  }
  return highlighterPromise;
}

export async function tokenize(code: string, lang: string | undefined): Promise<ThemedToken[][]> {
  const id = resolveLang(lang);
  const h = await getHighlighter();
  if (id && !h.getLoadedLanguages().includes(id)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await h.loadLanguage((await LANGS[id]!()) as any);
  }
  return h.codeToTokensBase(code, { lang: id ?? 'text', theme: THEME });
}
