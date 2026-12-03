import { useUi, type Screen } from '@/store/ui';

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
    desc: 'Pick a class and seniority, then fight your way through the on-site.',
    primary: true,
  },
  { screen: 'study', name: '✎ Study Mode', desc: 'Quick quiz by topic. No timer, no pressure.' },
  {
    screen: 'custom',
    name: '⚑ Custom Run',
    desc: 'Defend your take-home or prep a job description.',
  },
  { screen: 'library', name: '▤ Library', desc: 'Your saved and imported question packs.' },
  { screen: 'grimoire', name: '✦ Grimoire', desc: 'Mastery per topic and questions to review.' },
  { screen: 'ai', name: '◎ AI Link', desc: 'Connect your own AI to grade written answers.' },
];

export function MainMenu() {
  const go = useUi((s) => s.go);
  return (
    <div className="menu">
      <h1 className="menu__title">
        The <span>On-Site</span>
      </h1>
      <p className="menu__comment">
        {'// a roguelite for technical interviews: answer, write or say your way to the offer'}
      </p>
      <div className="menu__actions">
        {ACTIONS.map((a) => (
          <button
            key={a.screen}
            className={`menu-action ${a.primary ? 'menu-action--primary' : ''}`}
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
