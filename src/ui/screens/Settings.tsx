import { useMemo } from 'react';
import { isAudioSupported } from '@/core/audio/engine';
import { playSfx } from '@/core/audio/sfx';
import { isTtsSupported, speak } from '@/core/speech/tts';
import { TEXT_SCALES, useSettings, type MotionPref } from '@/store/settings';
import { useVoice } from '@/store/voice';
import { useUi } from '@/store/ui';

const MOTION: { id: MotionPref; name: string; desc: string }[] = [
  { id: 'system', name: 'Like my system', desc: "Follows your device's reduce-motion setting." },
  { id: 'reduce', name: 'Reduced', desc: 'No screen shake, flashes, bobbing or sliding.' },
  { id: 'full', name: 'Full', desc: 'All the animations.' },
];

/** Audio, voice and accessibility settings. */
export function Settings() {
  const s = useSettings();
  const voice = useVoice();
  const go = useUi((x) => x.go);
  const audioOk = useMemo(() => isAudioSupported(), []);
  const ttsOk = useMemo(() => isTtsSupported(), []);

  return (
    <div className="screen stack settings">
      <div>
        <h1 className="screen__title">Settings</h1>
        <p className="muted">Saved in this browser.</p>
      </div>

      <section className="card stack" aria-labelledby="settings-audio">
        <h2 id="settings-audio" className="h2">
          Sound
        </h2>
        {!audioOk && <p className="small warn">This browser can&apos;t play game audio.</p>}
        <Slider
          id="music-volume"
          label="Music"
          value={s.musicVolume}
          onChange={(musicVolume) => s.set({ musicVolume })}
        />
        <Slider
          id="sfx-volume"
          label="Sound effects"
          value={s.sfxVolume}
          onChange={(sfxVolume) => s.set({ sfxVolume })}
          onCommit={() => playSfx('coin')}
        />
        <p className="small dim">
          Music plays on the map, in battles and in menus. Study mode and mock interviews stay quiet
          so you can think.
        </p>
      </section>

      <section className="card stack" aria-labelledby="settings-voice">
        <h2 id="settings-voice" className="h2">
          Interviewer voice
        </h2>
        {ttsOk ? (
          <>
            <label className="row">
              <input
                type="checkbox"
                checked={voice.autoRead}
                onChange={(e) => voice.setAutoRead(e.target.checked)}
              />
              Read each question aloud when it appears
            </label>
            <div className="field">
              <label htmlFor="voice-rate">Speed: {voice.rate.toFixed(1)}×</label>
              <input
                id="voice-rate"
                type="range"
                min={0.7}
                max={1.5}
                step={0.1}
                value={voice.rate}
                onChange={(e) => voice.setRate(Number(e.target.value))}
              />
            </div>
            <div>
              <button
                className="btn btn--small"
                onClick={() =>
                  speak('Tell me about a pipeline you built, and what you would do differently.', {
                    rate: voice.rate,
                  })
                }
              >
                🔊 Try it
              </button>
            </div>
            <p className="small dim">
              Uses your browser&apos;s built-in voices. Edge and Chrome have the most natural ones.
            </p>
          </>
        ) : (
          <p className="small warn">This browser has no text-to-speech.</p>
        )}
      </section>

      <section className="card stack" aria-labelledby="settings-a11y">
        <h2 id="settings-a11y" className="h2">
          Accessibility
        </h2>
        <fieldset className="field">
          <legend>Motion</legend>
          <div className="mode-cards" role="radiogroup" aria-label="Motion">
            {MOTION.map((m) => (
              <button
                key={m.id}
                role="radio"
                aria-checked={s.motion === m.id}
                className="mode-card"
                onClick={() => s.set({ motion: m.id })}
              >
                <span className="mode-card__name">{m.name}</span>
                <span className="small muted">{m.desc}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="field">
          <legend>Text size</legend>
          <div className="chips" role="radiogroup" aria-label="Text size">
            {TEXT_SCALES.map((t) => (
              <button
                key={t.value}
                role="radio"
                aria-checked={s.textScale === t.value}
                className="chip"
                onClick={() => s.set({ textScale: t.value })}
              >
                {t.label}
              </button>
            ))}
          </div>
        </fieldset>
        <p className="small dim">
          Everything can be played with the keyboard: number keys pick options, Alt+number casts a
          spell, Enter submits, Ctrl+Enter checks a written answer.
        </p>
      </section>

      <div className="row">
        <button className="btn btn--ghost" onClick={() => s.reset()}>
          Reset to defaults
        </button>
        <button className="btn btn--ghost" onClick={() => go('grimoire')}>
          Your progress and data are in the Grimoire →
        </button>
      </div>
    </div>
  );
}

function Slider({
  id,
  label,
  value,
  onChange,
  onCommit,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (v: number) => void;
  onCommit?: () => void;
}) {
  return (
    <div className="field settings__slider">
      <label htmlFor={id}>
        {label}: {value === 0 ? 'off' : `${Math.round(value * 100)}%`}
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
      />
    </div>
  );
}
