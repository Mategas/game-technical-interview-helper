/** Text helpers shared by fill-blank grading and keyword rubric matching. */

export function normaliseText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // accents
    .replace(/[`'"“”‘’]/g, '')
    .replace(/[^a-z0-9*()+#./_:=<>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Strips everything but letters and digits, for exact-ish answer comparison. */
export function compactText(s: string): string {
  return normaliseText(s).replace(/[^a-z0-9]+/g, '');
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j]! + 1,
        cur[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[b.length]!;
}
