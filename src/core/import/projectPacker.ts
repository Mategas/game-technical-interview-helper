import { estimateTokens } from '../ai/cost';

/**
 * Turns a take-home project (folder or zip) into text for a prompt: skips what an interviewer
 * wouldn't read (dependencies, build output, binaries, lockfiles), samples large data files,
 * and redacts anything that looks like a credential. Nothing is cut silently: every file is
 * listed with the reason it was skipped, and the player can toggle each one.
 */

export interface RawFile {
  /** Path relative to the project root, with forward slashes. */
  path: string;
  size: number;
  /** Text content, or null for binary files. */
  text: string | null;
}

export type SkipReason =
  | 'dependency-or-build'
  | 'binary'
  | 'lockfile'
  | 'credentials-file'
  | 'too-large'
  | 'minified'
  | 'os-junk';

export const SKIP_LABELS: Record<SkipReason, string> = {
  'dependency-or-build': 'dependencies or build output',
  binary: 'binary file',
  lockfile: 'lockfile',
  'credentials-file': 'credentials file',
  'too-large': 'too large',
  minified: 'minified / generated',
  'os-junk': 'system file',
};

export interface PackedFile {
  path: string;
  size: number;
  /** Text to send (redacted, possibly sampled). Empty for skipped binaries. */
  content: string;
  tokens: number;
  /** Selected for sending. */
  include: boolean;
  /** Why it is off by default. */
  skip?: SkipReason;
  /** Kinds of credentials found and redacted. */
  secrets: string[];
  /** Large data file: only the first lines are included. */
  sampled: boolean;
  /** Jupyter notebook: outputs stripped. */
  notebook: boolean;
}

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  'dist',
  'build',
  'out',
  'target',
  '.venv',
  'venv',
  'env',
  '__pycache__',
  '.idea',
  '.vscode',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'coverage',
  '.pytest_cache',
  '.mypy_cache',
  '.ruff_cache',
  '.tox',
  '.gradle',
  '.terraform',
  'vendor',
  'bower_components',
  '.cache',
  '.parcel-cache',
  '.turbo',
  '.dbt',
  'dbt_packages',
  'logs',
  '.ipynb_checkpoints',
  'site-packages',
  '.eggs',
  '.angular',
  'Pods',
  'DerivedData',
]);
const LOCKFILES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'poetry.lock',
  'pipfile.lock',
  'cargo.lock',
  'go.sum',
  'composer.lock',
  'gemfile.lock',
  'uv.lock',
  'bun.lockb',
  'packages.lock.json',
]);
const BINARY_EXT = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'ico',
  'bmp',
  'tiff',
  'psd',
  'pdf',
  'zip',
  'gz',
  'tgz',
  'tar',
  'rar',
  '7z',
  'jar',
  'war',
  'class',
  'exe',
  'dll',
  'so',
  'dylib',
  'o',
  'a',
  'woff',
  'woff2',
  'ttf',
  'otf',
  'eot',
  'mp3',
  'mp4',
  'wav',
  'ogg',
  'mov',
  'avi',
  'webm',
  'parquet',
  'avro',
  'orc',
  'db',
  'sqlite',
  'sqlite3',
  'duckdb',
  'pkl',
  'pickle',
  'h5',
  'hdf5',
  'npy',
  'npz',
  'onnx',
  'pt',
  'pth',
  'ckpt',
  'bin',
  'xlsx',
  'xls',
  'docx',
  'pptx',
  'pyc',
  'wasm',
  'feather',
  'arrow',
]);
const DATA_EXT = new Set(['csv', 'tsv', 'jsonl', 'ndjson', 'txt', 'log', 'json', 'xml', 'sql']);
const CREDENTIAL_NAMES = [
  /^\.env(\..+)?$/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /\.jks$/i,
  /\.keystore$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)$/i,
  /^\.netrc$/i,
  /^credentials(\.json)?$/i,
  /service[-_]?account.*\.json$/i,
  /^\.pgpass$/i,
  /^secrets?\.(ya?ml|json|toml)$/i,
];
/** Folders never worth reading (dependencies, build output, VCS, caches). */
export function isIgnoredDir(name: string): boolean {
  return IGNORED_DIRS.has(name);
}

const ENV_TEMPLATES = /^\.env\.(example|sample|template|dist)$/i;

/** Text files bigger than this are off by default. */
export const MAX_TEXT_BYTES = 200_000;
/** Data files bigger than this are sampled. */
export const SAMPLE_ABOVE_BYTES = 30_000;
const SAMPLE_LINES = 25;

export function classifyPath(path: string, size: number): SkipReason | null {
  const parts = path.split('/');
  const name = parts[parts.length - 1]!;
  const lower = name.toLowerCase();
  if (parts.slice(0, -1).some((d) => IGNORED_DIRS.has(d) || d.endsWith('.egg-info'))) {
    return 'dependency-or-build';
  }
  if (lower === '.ds_store' || lower === 'thumbs.db' || lower === 'desktop.ini') return 'os-junk';
  if (LOCKFILES.has(lower)) return 'lockfile';
  if (!ENV_TEMPLATES.test(name) && CREDENTIAL_NAMES.some((re) => re.test(name))) {
    return 'credentials-file';
  }
  const ext = lower.includes('.') ? lower.split('.').pop()! : '';
  if (BINARY_EXT.has(ext)) return 'binary';
  if (/\.min\.(js|css)$/.test(lower) || ext === 'map') return 'minified';
  if (size > MAX_TEXT_BYTES && !DATA_EXT.has(ext) && ext !== 'ipynb') return 'too-large';
  return null;
}

/** True when the text looks binary (NUL bytes near the start). */
export function looksBinary(text: string): boolean {
  return text.slice(0, 8000).includes('\u0000');
}

interface SecretRule {
  kind: string;
  re: RegExp;
  /** Index of the capture group holding the secret (0 = whole match). */
  group?: number;
}

const SECRET_RULES: SecretRule[] = [
  {
    kind: 'private key',
    re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  },
  { kind: 'AWS key', re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { kind: 'GitHub token', re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g },
  { kind: 'GitHub token', re: /\bgithub_pat_[A-Za-z0-9_]{30,}\b/g },
  { kind: 'Slack token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g },
  { kind: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { kind: 'Anthropic key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { kind: 'OpenAI-style key', re: /\bsk-(?:proj-|or-v1-|or-)?[A-Za-z0-9_-]{20,}/g },
  { kind: 'Stripe key', re: /\b(?:sk|rk)_live_[0-9a-zA-Z]{20,}\b/g },
  { kind: 'JWT', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
  // postgres://user:password@host
  {
    kind: 'password in URL',
    re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@'"]+:([^\s@'"]{3,})@/gi,
    group: 1,
  },
  // password = "hunter22", api_key: 'abc…'
  {
    kind: 'password or key',
    // Also with a prefix: DB_PASSWORD = "…", stripe_api_key: '…'
    re: /\b[A-Za-z0-9_]*(?:password|passwd|pwd|secret|api[_-]?key|apikey|access[_-]?key|auth[_-]?token|token|client[_-]?secret)["']?\s*[:=]\s*["']([^"'\s]{6,})["']/gi,
    group: 1,
  },
  // .env style: SECRET_KEY=abc123 (unquoted)
  {
    kind: 'password or key',
    // The value must be the whole rest of the line, so code such as os.environ["X"] isn't touched.
    re: /^[ \t]*(?:export\s+)?[A-Z0-9_]*(?:PASSWORD|SECRET|TOKEN|API_KEY|APIKEY|ACCESS_KEY)[A-Z0-9_]*[ \t]*=[ \t]*([^\s#"'()[\]{}]{6,})[ \t]*(?:#.*)?$/gm,
    group: 1,
  },
];

const PLACEHOLDER =
  /^(x+|\*+|\.+|<.*>|\$?\{.*\}|%\(.*\)s|changeme|your[-_].*|example.*|placeholder|dummy|test|password|secret|null|none|true|false)$/i;

/** Replaces credential-looking values with [REDACTED]; returns the kinds found. */
export function redactSecrets(text: string): { text: string; found: string[] } {
  const found = new Set<string>();
  let out = text;
  for (const rule of SECRET_RULES) {
    out = out.replace(rule.re, (match: string, ...groups: unknown[]) => {
      const secret = rule.group ? (groups[rule.group - 1] as string | undefined) : match;
      if (!secret || PLACEHOLDER.test(secret) || secret.includes('[REDACTED]')) return match;
      found.add(rule.kind);
      return rule.group ? match.replace(secret, '[REDACTED]') : '[REDACTED]';
    });
  }
  return { text: out, found: [...found] };
}

/** Keeps notebook cell sources (code and markdown), drops outputs and metadata. */
export function stripNotebook(json: string): string | null {
  try {
    const nb = JSON.parse(json) as { cells?: { cell_type?: string; source?: string | string[] }[] };
    if (!Array.isArray(nb.cells)) return null;
    return nb.cells
      .map((c, i) => {
        const src = Array.isArray(c.source) ? c.source.join('') : (c.source ?? '');
        return `# %% [${c.cell_type ?? 'cell'} ${i + 1}]\n${src}`;
      })
      .join('\n\n');
  } catch {
    return null;
  }
}

function sample(text: string): string {
  const lines = text.split('\n');
  if (lines.length <= SAMPLE_LINES) return text;
  return `${lines.slice(0, SAMPLE_LINES).join('\n')}\n… (${lines.length - SAMPLE_LINES} more lines not shown)`;
}

export function packFile(file: RawFile): PackedFile {
  const ext = file.path.toLowerCase().split('.').pop() ?? '';
  let skip = classifyPath(file.path, file.size) ?? undefined;
  if (!skip && (file.text === null || looksBinary(file.text))) skip = 'binary';

  let content = file.text ?? '';
  let notebook = false;
  let sampled = false;
  if (skip === 'binary') content = '';
  else if (ext === 'ipynb') {
    const stripped = stripNotebook(content);
    if (stripped !== null) {
      content = stripped;
      notebook = true;
    }
  } else if (DATA_EXT.has(ext) && file.size > SAMPLE_ABOVE_BYTES && ext !== 'sql') {
    content = sample(content);
    sampled = true;
  }
  if (!notebook && content.length > MAX_TEXT_BYTES) skip ??= 'too-large';

  const { text, found } = redactSecrets(content);
  return {
    path: file.path,
    size: file.size,
    content: text,
    tokens: skip === 'binary' ? 0 : estimateTokens(text) + 20,
    include: !skip,
    skip,
    secrets: found,
    sampled,
    notebook,
  };
}

/** Sorts by path and removes the common top-level folder of a zipped project. */
export function packProject(files: RawFile[]): PackedFile[] {
  const tops = new Set(files.map((f) => f.path.split('/')[0]));
  const strip = tops.size === 1 && files.every((f) => f.path.includes('/'));
  return files
    .map((f) => (strip ? { ...f, path: f.path.split('/').slice(1).join('/') } : f))
    .filter((f) => f.path && !f.path.endsWith('/'))
    .map(packFile)
    .sort((a, b) => a.path.localeCompare(b.path));
}

export function includedTokens(files: readonly PackedFile[]): number {
  return files.filter((f) => f.include).reduce((s, f) => s + f.tokens, 0);
}

/** The project as prompt text: a file tree, then each selected file in its own tag. */
export function renderProject(files: readonly PackedFile[]): string {
  const included = files.filter((f) => f.include && f.content);
  const tree = files
    .filter((f) => f.skip !== 'dependency-or-build' && f.skip !== 'os-junk')
    .map((f) => `${f.include ? '' : '(not sent) '}${f.path}`)
    .join('\n');
  const bodies = included.map((f) => {
    const notes = [
      f.sampled && 'first lines only',
      f.notebook && 'notebook outputs removed',
      f.secrets.length && 'credentials redacted',
    ]
      .filter(Boolean)
      .join(', ');
    return `<file path="${f.path}"${notes ? ` note="${notes}"` : ''}>\n${f.content}\n</file>`;
  });
  return `<project_tree>\n${tree}\n</project_tree>\n\n${bodies.join('\n\n')}`;
}
