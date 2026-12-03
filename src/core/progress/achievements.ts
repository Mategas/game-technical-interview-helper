import type { Progress, RunSummary } from './types';

export interface AchievementCheck {
  progress: Progress;
  /** The run that just ended, if any. */
  run?: RunSummary;
  /** Highest mastery rank over all topics. */
  bestRank: number;
}

export interface AchievementDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  test: (c: AchievementCheck) => boolean;
}

const offer = (c: AchievementCheck) => c.run?.outcome === 'offer';

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first-answer',
    name: 'Hello, World',
    icon: '👋',
    desc: 'Answer your first question.',
    test: (c) => c.progress.totals.answered >= 1,
  },
  {
    id: 'centurion',
    name: 'Centurion',
    icon: '💯',
    desc: 'Answer 100 questions.',
    test: (c) => c.progress.totals.answered >= 100,
  },
  {
    id: 'polyglot',
    name: 'Polyglot',
    icon: '🗺',
    desc: 'Answer questions on 10 different topics.',
    test: (c) => new Set(Object.values(c.progress.cards).flatMap((x) => x.topics)).size >= 10,
  },
  {
    id: 'spaced-out',
    name: 'Spaced Out',
    icon: '📅',
    desc: 'Answer 10 questions right when they were due for review.',
    test: (c) => c.progress.totals.reviews >= 10,
  },
  {
    id: 'total-recall',
    name: 'Total Recall',
    icon: '🧠',
    desc: 'Answer 50 questions right in your own words.',
    test: (c) => c.progress.totals.recalled >= 50,
  },
  {
    id: 'seven-days',
    name: 'Seven Days',
    icon: '🔥',
    desc: 'Practise 7 days in a row.',
    test: (c) => c.progress.days.best >= 7,
  },
  {
    id: 'apprentice',
    name: 'Apprentice',
    icon: '◔',
    desc: 'Reach Apprentice in any topic.',
    test: (c) => c.bestRank >= 1,
  },
  {
    id: 'expert',
    name: 'Expert',
    icon: '◕',
    desc: 'Reach Expert in any topic (it takes answers in your own words).',
    test: (c) => c.bestRank >= 3,
  },
  {
    id: 'master',
    name: 'Master',
    icon: '●',
    desc: 'Master a topic.',
    test: (c) => c.bestRank >= 4,
  },
  {
    id: 'first-offer',
    name: 'Offer Letter',
    icon: '📜',
    desc: 'Get an offer at the end of a run.',
    test: offer,
  },
  {
    id: 'senior-offer',
    name: 'Senior Material',
    icon: '🎖',
    desc: 'Get an offer at Senior or Staff seniority.',
    test: (c) => offer(c) && (c.run!.seniority === 'senior' || c.run!.seniority === 'staff'),
  },
  {
    id: 'staff-offer',
    name: 'Staff Engineer',
    icon: '👑',
    desc: 'Get an offer at Staff seniority.',
    test: (c) => offer(c) && c.run!.seniority === 'staff',
  },
  {
    id: 'own-words',
    name: 'In Your Own Words',
    icon: '✍',
    desc: 'Get an offer answering in Written or Spoken mode.',
    test: (c) => offer(c) && c.run!.mode !== 'choice',
  },
  {
    id: 'out-loud',
    name: 'Out Loud',
    icon: '🎙',
    desc: 'Get an offer answering in Spoken mode.',
    test: (c) => offer(c) && c.run!.mode === 'spoken',
  },
  {
    id: 'long-loop',
    name: 'The Long Loop',
    icon: '🏁',
    desc: 'Get an offer on a Standard run.',
    test: (c) => offer(c) && c.run!.length === 'standard',
  },
  {
    id: 'defended',
    name: 'Take-Home Defended',
    icon: '🛡',
    desc: 'Get an offer on a run with one of your own packs.',
    test: (c) => offer(c) && Boolean(c.run!.packId),
  },
  {
    id: 'read-the-room',
    name: 'Read the Room',
    icon: '◎',
    desc: 'Convince all three panelists in a live AI interview.',
    test: (c) =>
      offer(c) && Boolean(c.run!.panel?.ai) && c.run!.panel!.convinced === c.run!.panel!.of,
  },
  {
    id: 'close-call',
    name: 'Close Call',
    icon: '😅',
    desc: 'Get an offer with 10 Composure or less left.',
    test: (c) => offer(c) && c.run!.composure <= 10,
  },
  {
    id: 'on-fire',
    name: 'On Fire',
    icon: '☄',
    desc: 'Answer 10 in a row right in one run.',
    test: (c) => (c.run?.bestStreak ?? 0) >= 10,
  },
];

export const achievementById = (id: string) => ACHIEVEMENTS.find((a) => a.id === id);

/** Achievements this check unlocks that weren't unlocked before. */
export function newAchievements(c: AchievementCheck): AchievementDef[] {
  return ACHIEVEMENTS.filter((a) => !c.progress.achievements[a.id] && a.test(c));
}
