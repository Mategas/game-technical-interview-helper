import { NODE_INFO } from '@/core/run/balance';
import { mapPosition } from '@/core/run/run';
import { isRunOver, screenForRun, useRun } from '@/store/run';
import { useUi, type Screen } from '@/store/ui';
import { ProfileStrip } from '../progress/ProfileStrip';

interface Action {
  screen: Screen;
  name: string;
  desc: string;
  primary?: boolean;
}

const ACTIONS: Action[] = [
  {
    screen: 'create',
    name: '▶ New Run',
    desc: 'Pick a hero and a difficulty, then fight your way through the on-site.',
    primary: true,
  },
  { screen: 'study', name: '✎ Study Mode', desc: 'Quick quiz by topic. No timer, no pressure.' },
  {
    screen: 'mock',
    name: '☏ Mock Interview',
    desc: 'The real thing, no game: an interviewer, a clock and a debrief.',
  },
  {
    screen: 'custom',
    name: '⚑ Custom Run',
    desc: 'Defend your take-home or prep a job description.',
  },
  { screen: 'library', name: '▤ Library', desc: 'Your saved and imported question packs.' },
  {
    screen: 'grimoire',
    name: '✦ Grimoire',
    desc: 'Your level, mastery per topic, questions to review and achievements.',
  },
  { screen: 'ai', name: '◎ AI Link', desc: 'Connect your own AI to grade written answers.' },
];

export function MainMenu() {
  const go = useUi((s) => s.go);
  const run = useRun((s) => s.run);
  const resumable = run && !isRunOver(run) ? run : null;
  return (
    <div className="menu">
      <h1 className="menu__title">
        The <span>On-Site</span>
      </h1>
      <p className="menu__comment">
        {'// a roguelite for technical interviews: answer, write or say your way to the offer'}
      </p>
      <ProfileStrip />
      <div className="menu__actions">
        {resumable && (
          <button
            className="menu-action menu-action--primary"
            autoFocus
            onClick={() => go(screenForRun(resumable))}
          >
            <span className="menu-action__name">↻ Continue run</span>
            <span className="menu-action__desc">
              {mapPosition(resumable).stage}
              {resumable.encounter
                ? ` · ${NODE_INFO[resumable.encounter.nodeType].icon} ${resumable.encounter.name}`
                : ''}{' '}
              · Composure {resumable.composure}/{resumable.maxComposure}
            </span>
          </button>
        )}
        {ACTIONS.map((a) => (
          <button
            key={a.screen}
            className={`menu-action ${a.primary && !resumable ? 'menu-action--primary' : ''}`}
            onClick={() => go(a.screen)}
          >
            <span className="menu-action__name">{a.name}</span>
            <span className="menu-action__desc">{a.desc}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
