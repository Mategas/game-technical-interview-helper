/**
 * Résumé perks: small, permanent run bonuses unlocked by your profile level. Every line on
 * your résumé makes the next on-site a little easier. They can be turned off per run.
 */
export interface PerkDef {
  id: string;
  name: string;
  icon: string;
  /** Profile level that unlocks it. */
  level: number;
  desc: string;
}

export const PERKS: PerkDef[] = [
  {
    id: 'side-project',
    name: 'Side Project',
    icon: '🛠',
    level: 2,
    desc: 'Start each run with +15 kudos.',
  },
  { id: 'morning-run', name: 'Morning Run', icon: '🏃', level: 3, desc: '+5 max Composure.' },
  {
    id: 'good-sleep',
    name: "A Good Night's Sleep",
    icon: '🌙',
    level: 5,
    desc: '+1 max Focus.',
  },
  {
    id: 'barista',
    name: 'Barista Friend',
    icon: '☕',
    level: 7,
    desc: 'Resting at a Coffee Break restores 45% Composure instead of 30%.',
  },
  {
    id: 'referral',
    name: 'Referral',
    icon: '🤝',
    level: 10,
    desc: 'Start each run with a random item.',
  },
  {
    id: 'conference-talk',
    name: 'Conference Talk',
    icon: '🎤',
    level: 13,
    desc: '+5 max Composure.',
  },
  {
    id: 'mentor',
    name: 'Mentor',
    icon: '🧭',
    level: 16,
    desc: '+1 more Focus after each encounter you win.',
  },
];

export const perkById = (id: string) => PERKS.find((p) => p.id === id);

/** Perk ids unlocked at this profile level. */
export function perksForLevel(level: number): string[] {
  return PERKS.filter((p) => p.level <= level).map((p) => p.id);
}
