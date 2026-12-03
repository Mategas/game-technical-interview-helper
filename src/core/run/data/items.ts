/** Passive items: found after elites, bought in the Docs Library, or handed out by events. */
export interface ItemDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  /** A curse is never sold and never offered as a reward. */
  curse?: boolean;
}

export const ITEMS: ItemDef[] = [
  {
    id: 'mechanical-keyboard',
    name: 'Mechanical Keyboard',
    icon: '⌨',
    desc: '+3 damage on written and spoken answers.',
  },
  {
    id: 'headphones',
    name: 'Noise-Cancelling Headphones',
    icon: '🎧',
    desc: '+25% time on every question.',
  },
  {
    id: 'duck-plushie',
    name: 'Rubber Duck Plushie',
    icon: '🦆',
    desc: 'The first wrong answer in each encounter does not hurt.',
  },
  { id: 'cheat-sheet', name: 'Cheat Sheet', icon: '📝', desc: 'One free hint per encounter.' },
  { id: 'thermos', name: 'Coffee Thermos', icon: '☕', desc: '+1 max Focus.' },
  { id: 'standing-desk', name: 'Standing Desk', icon: '🪑', desc: '+10 max Composure.' },
  {
    id: 'pomodoro',
    name: 'Pomodoro Timer',
    icon: '🍅',
    desc: '+3 Composure after each encounter.',
  },
  { id: 'linter', name: 'Linter', icon: '🧹', desc: '+50% damage in Code Review.' },
  {
    id: 'whiteboard-markers',
    name: 'Whiteboard Markers',
    icon: '🖍',
    desc: '+50% damage in Architecture.',
  },
  {
    id: 'imposter-syndrome',
    name: 'Imposter Syndrome',
    icon: '🌧',
    desc: '−5 max Composure, but +25% XP. You know more than you think.',
    curse: true,
  },
];

export const itemById = (id: string) => ITEMS.find((i) => i.id === id);
export const SHOP_ITEMS = ITEMS.filter((i) => !i.curse);
