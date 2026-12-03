import type { SpellDef } from '../types';

/** Real interview techniques, available to every class. They cost 1 Focus and are never free. */
export const SOFT_SKILLS: SpellDef[] = [
  {
    id: 'soft:clarify',
    name: 'Clarifying Question',
    effect: 'clarify',
    flavor: '"Before I answer: what volume are we talking about?" Reveals a hidden constraint.',
    soft: true,
  },
  {
    id: 'soft:restate',
    name: 'Restate the Problem',
    effect: 'time',
    flavor: '"So, if I understand correctly…" Buys you 30 seconds.',
    soft: true,
  },
  {
    id: 'soft:think-aloud',
    name: 'Think Aloud',
    effect: 'hint',
    flavor: 'Talk through your reasoning and the interviewer nudges you. Reveals a hint.',
    soft: true,
  },
  {
    id: 'soft:rubber-duck',
    name: 'Rubber Duck',
    effect: 'eliminate',
    flavor: 'Explain each option to the duck. One of them sounds silly out loud.',
    soft: true,
  },
];
