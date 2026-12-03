import { useEffect } from 'react';
import { playSfx } from '@/core/audio/sfx';
import { achievementById } from '@/core/progress/achievements';
import { levelFor, titleFor } from '@/core/progress/levels';
import { RANKS, rankName } from '@/core/progress/mastery';
import { dueCards } from '@/core/progress/progress';
import { PERKS } from '@/core/run/data/perks';
import { useProgressData, useTopicName } from './hooks';
import { LevelBar } from './ProfileStrip';

/**
 * What a run or a study session did for your progress: XP, level-ups and the perks they
 * unlocked, topics that changed rank, achievements, and what is due for review.
 */
export function ProgressReport({ session }: { session: string }) {
  const { progress, today } = useProgressData();
  const topicName = useTopicName();
  const events = progress.events.filter((e) => e.session === session);
  const xp = events.reduce((s, e) => s + (e.kind === 'xp' ? e.amount : 0), 0);
  const levels = events.flatMap((e) => (e.kind === 'level' ? [e.level] : []));
  const achievements = events.flatMap((e) => (e.kind === 'achievement' ? [e.id] : []));
  // A topic that moved twice in one session is shown once, from where it started.
  const ranks = new Map<string, { from: number; to: number }>();
  for (const e of events) {
    if (e.kind !== 'rank') continue;
    const r = ranks.get(e.topic);
    ranks.set(e.topic, { from: r?.from ?? e.from, to: e.rank });
  }
  const changed = [...ranks].filter(([, r]) => r.from !== r.to);
  const perks = PERKS.filter((p) => levels.includes(p.level));
  const due = dueCards(progress, today).length;
  const level = levelFor(progress.xp);
  const leveledUp = levels.length > 0;
  useEffect(() => {
    if (leveledUp) playSfx('levelup');
  }, [leveledUp]);

  return (
    <section className="card stack progress-report" aria-label="Progress">
      <div className="row progress-report__head">
        <h2 className="h2">Progress</h2>
        {xp > 0 && <span className="badge badge--good">+{xp} XP</span>}
        <LevelBar level={level} />
      </div>

      {levels.length > 0 && (
        <div className="callout callout--good level-up">
          <strong>Level up!</strong> You are now level {level.level}:{' '}
          <em>{titleFor(level.level)}</em>.
          {perks.map((p) => (
            <div key={p.id} className="small">
              New résumé perk: {p.icon} <strong>{p.name}</strong>: {p.desc}
            </div>
          ))}
        </div>
      )}

      {changed.length > 0 && (
        <ul className="rank-changes" aria-label="Mastery changes">
          {changed.map(([topic, r]) => (
            <li key={topic} className={r.to > r.from ? 'good' : 'muted'}>
              {topicName(topic)}: {RANKS[r.from]!.icon} {rankName(r.from)}{' '}
              {r.to > r.from ? '→' : '↘'}{' '}
              <strong>
                {RANKS[r.to]!.icon} {rankName(r.to)}
              </strong>
            </li>
          ))}
        </ul>
      )}

      {achievements.length > 0 && (
        <ul className="row achievement-list" aria-label="Achievements unlocked">
          {achievements.map((id) => {
            const a = achievementById(id);
            return a ? (
              <li key={id} className="achievement achievement--new" title={a.desc}>
                <span aria-hidden="true">{a.icon}</span> {a.name}
              </li>
            ) : null;
          })}
        </ul>
      )}

      <p className="small muted">
        {due > 0
          ? `${due} question${due === 1 ? ' is' : 's are'} due for review: missed ones come back today, the rest when it's time to refresh them. See the Grimoire.`
          : 'Nothing due for review right now. Questions you got right come back in a few days, spaced further apart each time.'}
      </p>
    </section>
  );
}
