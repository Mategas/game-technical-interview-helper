import { useEffect } from 'react';
import { installAudioUnlock, setVolumes } from '@/core/audio/engine';
import { playMusic, type TrackId } from '@/core/audio/music';
import { useSettings } from '@/store/settings';
import { useRun } from '@/store/run';
import type { Screen } from '@/store/ui';

/** Music for a screen: none where you need to think quietly (study, mock interview). */
export function trackFor(screen: Screen, panel: boolean): TrackId | null {
  switch (screen) {
    case 'battle':
      return panel ? 'panel' : 'battle';
    case 'map':
      return 'map';
    case 'study':
    case 'mock':
    case 'results':
      return null;
    default:
      return 'title';
  }
}

/** Keeps the audio engine in step with the settings and the screen. */
export function useGameAudio(screen: Screen) {
  const music = useSettings((s) => s.musicVolume);
  const sfx = useSettings((s) => s.sfxVolume);
  const panel = useRun((s) => s.run?.encounter?.kind === 'panel');

  useEffect(() => installAudioUnlock(), []);
  useEffect(() => setVolumes(music, sfx), [music, sfx]);
  useEffect(() => {
    playMusic(music > 0 ? trackFor(screen, panel) : null);
  }, [screen, panel, music]);
}
