/**
 * Profile level from lifetime XP. Each level takes 50 XP more than the last: level 2 at 100 XP,
 * level 5 at 700, level 10 at 2 700 (a Short run earns roughly 250–450).
 */

/** Total XP needed to reach `level`. */
export function xpToReach(level: number): number {
  const l = Math.max(1, Math.floor(level)) - 1;
  return 100 * l + 25 * l * (l - 1);
}

const TITLES: [number, string][] = [
  [1, 'Hello, World'],
  [3, 'Rubber Duck Whisperer'],
  [5, 'Stack Overflow Regular'],
  [8, 'Code Reviewer'],
  [12, 'On-Call Survivor'],
  [16, 'Pull Request Paladin'],
  [20, 'Architecture Astronaut'],
  [30, 'Distinguished Debugger'],
];

export function titleFor(level: number): string {
  let title = TITLES[0]![1];
  for (const [at, t] of TITLES) if (level >= at) title = t;
  return title;
}

export interface LevelInfo {
  level: number;
  title: string;
  /** XP earned since this level started, and needed to reach the next. */
  into: number;
  span: number;
}

export function levelFor(xp: number): LevelInfo {
  let level = 1;
  while (xpToReach(level + 1) <= xp) level++;
  const start = xpToReach(level);
  return {
    level,
    title: titleFor(level),
    into: xp - start,
    span: xpToReach(level + 1) - start,
  };
}
