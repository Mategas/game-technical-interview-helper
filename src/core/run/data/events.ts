import type { Rng } from '../../rng';
import type { RunState } from '../types';

export interface EventEnv {
  rng: Rng;
  /** Topic ids that questions in this run can be about. */
  poolTopics: string[];
  topicName: (id: string) => string;
}

export interface EventChoice {
  label: string;
  /** Shows a quick bonus question first; `apply` gets whether it was answered right. */
  bonusQuestion?: boolean;
  /** Mutates the (already copied) state and returns what happened. */
  apply: (s: RunState, env: EventEnv, bonusCorrect?: boolean) => string;
}

export interface EventDef {
  id: string;
  title: string;
  text: string;
  choices: EventChoice[];
}

const heal = (s: RunState, n: number) => {
  s.composure = Math.min(s.maxComposure, s.composure + n);
};
const hurt = (s: RunState, n: number) => {
  // Events never knock you out.
  s.composure = Math.max(1, s.composure - n);
};
const addItem = (s: RunState, id: string) => {
  if (s.items.includes(id)) return false;
  s.items.push(id);
  if (id === 'standing-desk') {
    s.maxComposure += 10;
    s.composure += 10;
  }
  if (id === 'thermos') s.maxFocus += 1;
  if (id === 'imposter-syndrome') {
    s.maxComposure -= 5;
    s.composure = Math.min(s.composure, s.maxComposure);
  }
  return true;
};
export { addItem as giveItem };

export const EVENTS: EventDef[] = [
  {
    id: 'recruiter-call',
    title: 'The recruiter calls',
    text: '"Quick one before your next round: what are your salary expectations?"',
    choices: [
      {
        label: 'Give a researched range',
        apply: (s) => {
          s.kudos += 15;
          return 'They note it down. A range anchored on market data sounds prepared, not greedy. +15 kudos.';
        },
      },
      {
        label: 'Ask what the budget is for the role',
        apply: (s) => {
          s.focus = Math.min(s.maxFocus, s.focus + 1);
          return 'They tell you the band. Letting them go first is a fair move. +1 Focus.';
        },
      },
      {
        label: 'Name a number far too low, to be safe',
        apply: (s) => {
          hurt(s, 5);
          return 'They sound relieved. You feel worse. Underselling yourself rarely helps. −5 Composure.';
        },
      },
    ],
  },
  {
    id: 'coffee-machine',
    title: 'The coffee machine is broken',
    text: 'It shows "E42". A queue of tired engineers stares at it.',
    choices: [
      {
        label: 'Read the error code and fix it',
        apply: (s) => {
          hurt(s, 4);
          s.focus = Math.min(s.maxFocus, s.focus + 2);
          s.kudos += 20;
          return 'Descaling cycle. Everyone gets coffee and remembers your name. −4 Composure, +2 Focus, +20 kudos.';
        },
      },
      {
        label: 'Go without',
        apply: (s) => {
          s.focus = Math.max(0, s.focus - 1);
          return 'The next round feels longer already. −1 Focus.';
        },
      },
    ],
  },
  {
    id: 'friendly-engineer',
    title: 'A friendly engineer',
    text: 'Someone from the team walks you to the next room. "Want a tip about the panel?"',
    choices: [
      {
        label: 'Yes please',
        apply: (s, env) => {
          const topics = env.rng.shuffle(env.poolTopics).slice(0, 2);
          s.panelIntel = [...new Set([...s.panelIntel, ...topics])];
          return topics.length
            ? `"They always end up on ${topics.map(env.topicName).join(' and ')}." The panel will ask about it more often.`
            : '"Just be yourself." Not very useful, but kind.';
        },
      },
      {
        label: 'Ask what they enjoy about working here',
        apply: (s) => {
          heal(s, 8);
          return 'A genuine conversation calms you down. Good question to ask in the panel too. +8 Composure.';
        },
      },
    ],
  },
  {
    id: 'slack-ping',
    title: 'A Slack ping',
    text: '#data-help: "Quick sanity check, is this right?" You have two minutes.',
    choices: [
      {
        label: 'Answer it',
        bonusQuestion: true,
        apply: (s, _env, correct) => {
          if (correct) {
            s.kudos += 20;
            s.xp += 15;
            return 'Thread resolved. Someone reacts with 🙏. +20 kudos, +15 XP.';
          }
          hurt(s, 3);
          return 'Someone politely corrects you in the thread. Ouch. −3 Composure.';
        },
      },
      { label: 'Mute Slack', apply: () => 'Focus protected. Nothing happens.' },
    ],
  },
  {
    id: 'marker-box',
    title: 'An unattended meeting room',
    text: 'A fresh box of whiteboard markers sits on the table.',
    choices: [
      {
        label: 'Borrow them',
        apply: (s) =>
          addItem(s, 'whiteboard-markers')
            ? 'You got the Whiteboard Markers: +50% damage in Architecture rooms.'
            : 'You already have some. You leave them for the next candidate.',
      },
      {
        label: 'Sketch your architecture on the board instead',
        apply: (s) => {
          s.xp += 20;
          return 'Drawing it out helps it stick. +20 XP.';
        },
      },
    ],
  },
  {
    id: 'brilliant-candidate',
    title: 'Overheard in the corridor',
    text: '"The last candidate was brilliant, honestly."',
    choices: [
      {
        label: 'Breathe and refocus',
        apply: (s) => {
          s.focus = Math.min(s.maxFocus, s.focus + 1);
          return 'Their interview is not yours. +1 Focus.';
        },
      },
      {
        label: 'Let it get to you (and use it as fuel)',
        apply: (s) =>
          addItem(s, 'imposter-syndrome')
            ? 'You now carry Imposter Syndrome: −5 max Composure, +25% XP.'
            : 'It already lives with you.',
      },
    ],
  },
  {
    id: 'team-lunch',
    title: 'Lunch with the team',
    text: 'They invite you to lunch between rounds.',
    choices: [
      {
        label: 'Join them',
        apply: (s) => {
          heal(s, Math.round(s.maxComposure * 0.25));
          return 'You learn how the team works and relax a bit. +25% Composure.';
        },
      },
      {
        label: 'Skip lunch and review your notes',
        apply: (s) => {
          s.xp += 30;
          hurt(s, 3);
          return 'Hungry but sharp. +30 XP, −3 Composure.';
        },
      },
    ],
  },
  {
    id: 'standing-desk',
    title: 'Hot desk',
    text: 'You are told to wait at a free desk. It is a standing desk, and nobody is using it.',
    choices: [
      {
        label: 'Use it while you wait',
        apply: (s) =>
          addItem(s, 'standing-desk')
            ? 'You feel taller already. Standing Desk: +10 max Composure.'
            : 'You stretch. Nice.',
      },
      {
        label: 'Sit in the lobby and people-watch',
        apply: (s) => {
          heal(s, 5);
          return '+5 Composure.';
        },
      },
    ],
  },
];

export const eventById = (id: string) => EVENTS.find((e) => e.id === id);
