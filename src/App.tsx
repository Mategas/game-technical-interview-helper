import { useEffect } from 'react';
import { PhaserGame } from '@/game/PhaserGame';
import { providerInfo } from '@/core/ai/catalog';
import { useAiLink } from '@/store/aiLink';
import { SCREENS_WITH_VIEWPORT, useUi, type Screen } from '@/store/ui';
import { MainMenu } from '@/ui/screens/MainMenu';
import { ComingSoon } from '@/ui/screens/ComingSoon';
import { StudyMode } from '@/ui/screens/StudyMode';
import { AiLink, useOpenRouterCallback } from '@/ui/screens/AiLink';
import { CustomRun } from '@/ui/screens/CustomRun';
import { Library } from '@/ui/screens/Library';
import { CharacterCreate } from '@/ui/screens/CharacterCreate';
import { MapScreen } from '@/ui/screens/MapScreen';
import { Battle } from '@/ui/screens/Battle';
import { RunResults } from '@/ui/screens/RunResults';
import { Grimoire } from '@/ui/screens/Grimoire';
import { useProgress } from '@/store/progress';
import { useRun } from '@/store/run';
import { bridge } from '@/game/bridge';
import { VoiceToggle } from '@/ui/question/ReadAloud';

const NAV: { screen: Screen; icon: string; label: string }[] = [
  { screen: 'menu', icon: '⌂', label: 'Main menu' },
  { screen: 'study', icon: '✎', label: 'Study mode' },
  { screen: 'custom', icon: '⚑', label: 'Custom run' },
  { screen: 'library', icon: '▤', label: 'Library' },
  { screen: 'grimoire', icon: '✦', label: 'Grimoire' },
  { screen: 'ai', icon: '◎', label: 'AI Link' },
];

/** Fake "file names" shown in the editor tab, for the IDE theme. */
const TAB_NAMES: Record<Screen, string> = {
  menu: 'main.ts',
  create: 'character.yaml',
  map: 'onsite.map',
  battle: 'encounter.ts',
  results: 'RESULTS.md',
  study: 'study.md',
  custom: 'custom-run.json',
  library: 'library/',
  grimoire: 'grimoire.db',
  ai: '.ai-link',
  mock: 'mock-interview.log',
  settings: 'settings.json',
};

function ScreenView({ screen }: { screen: Screen }) {
  switch (screen) {
    case 'menu':
      return <MainMenu />;
    case 'study':
      return <StudyMode />;
    case 'ai':
      return <AiLink />;
    case 'custom':
      return <CustomRun />;
    case 'library':
      return <Library />;
    case 'create':
      return <CharacterCreate />;
    case 'map':
      return <MapScreen />;
    case 'battle':
      return <Battle />;
    case 'results':
      return <RunResults />;
    case 'grimoire':
      return <Grimoire />;
    default:
      return <ComingSoon title={TAB_NAMES[screen]} />;
  }
}

export function App() {
  const screen = useUi((s) => s.screen);
  const go = useUi((s) => s.go);
  useOpenRouterCallback();
  useEffect(() => {
    void useAiLink.getState().hydrate();
    void useRun.getState().hydrate();
    void useProgress.getState().hydrate();
  }, []);
  // The map and battle screens pick their own scene; everything else shows the title.
  useEffect(() => {
    if (screen !== 'map' && screen !== 'battle') bridge.showScene('Title');
  }, [screen]);

  return (
    <div className="app">
      <header className="titlebar">
        <div className="titlebar__dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="titlebar__title">the-on-site — {TAB_NAMES[screen]}</div>
      </header>

      <nav className="activitybar" aria-label="Main navigation">
        {NAV.map((n) => (
          <button
            key={n.screen}
            className="activitybar__btn"
            title={n.label}
            aria-label={n.label}
            aria-current={screen === n.screen ? 'page' : undefined}
            onClick={() => go(n.screen)}
          >
            {n.icon}
          </button>
        ))}
        <div className="activitybar__spacer" />
        <button
          className="activitybar__btn"
          title="Settings"
          aria-label="Settings"
          aria-current={screen === 'settings' ? 'page' : undefined}
          onClick={() => go('settings')}
        >
          ⚙
        </button>
      </nav>

      <main className="main">
        <div className="tabs" aria-hidden="true">
          <div className="tab tab--active">{TAB_NAMES[screen]}</div>
        </div>
        <PhaserGame visible={SCREENS_WITH_VIEWPORT.has(screen)} />
        <section className="editor" aria-live="polite">
          <ScreenView screen={screen} />
        </section>
      </main>

      <footer className="statusbar">
        <span className="statusbar__item">⎇ main</span>
        <span className="statusbar__item">✓ 0 problems</span>
        <span className="statusbar__spacer" />
        <VoiceToggle />
        <AiStatus onClick={() => go('ai')} />
        <span className="statusbar__item">UTF-8</span>
        <span className="statusbar__item">TypeScript React</span>
      </footer>
    </div>
  );
}

/** Status bar item: which AI (if any) grades and generates. */
function AiStatus({ onClick }: { onClick: () => void }) {
  const config = useAiLink((s) => s.config);
  const label = config
    ? `◎ ${providerInfo(config.kind).name} · ${config.models.grading || 'no model'}`
    : '○ No AI: self-grading';
  return (
    <button
      className="statusbar__item statusbar__btn"
      onClick={onClick}
      title={
        config
          ? 'AI connected. Click to manage.'
          : 'Connect your own AI for grading and custom runs'
      }
    >
      {label}
    </button>
  );
}
