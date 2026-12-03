import type { ContentIndex } from '../schema/content';
import { Pack } from '../schema/pack';
import type { Question } from '../schema/question';

/** Where the built content lives, relative to the page (works under any deploy sub-path). */
const BASE = `${import.meta.env.BASE_URL ?? './'}content`;

async function getJson(url: string, fetcher: typeof fetch): Promise<unknown> {
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`Couldn't load ${url} (HTTP ${res.status})`);
  return res.json();
}

export async function fetchContentIndex(fetcher: typeof fetch = fetch): Promise<ContentIndex> {
  const data = (await getJson(`${BASE}/index.json`, fetcher)) as ContentIndex;
  if (data?.version !== 1) throw new Error('Unsupported content index version');
  return data;
}

/** Loads one built-in topic pack. Built-in content was validated at build time; parse anyway. */
export async function fetchTopicPack(
  topicFile: string,
  fetcher: typeof fetch = fetch,
): Promise<Pack> {
  return Pack.parse(await getJson(`${BASE}/topics/${encodeURIComponent(topicFile)}.json`, fetcher));
}

/** Topic files to load so that every question tagged with one of `topics` is available. */
export function sourcesFor(
  index: Pick<ContentIndex, 'topicSources'>,
  topics: readonly string[],
): string[] {
  return [...new Set(topics.flatMap((t) => index.topicSources[t] ?? []))].sort();
}

/** Questions from `packs` tagged with at least one of `topics`, de-duplicated by id. */
export function questionsFor(packs: readonly Pack[], topics: readonly string[]): Question[] {
  const wanted = new Set(topics);
  const seen = new Set<string>();
  const out: Question[] = [];
  for (const pack of packs) {
    for (const q of pack.questions) {
      if (seen.has(q.id) || !q.topics.some((t) => wanted.has(t))) continue;
      seen.add(q.id);
      out.push(q);
    }
  }
  return out;
}
