import { useCallback, useEffect, useMemo } from 'react';
import { dayOf } from '@/core/progress/srs';
import { masteryByTopic } from '@/core/progress/mastery';
import { useContent } from '@/store/content';
import { useLibrary } from '@/store/library';
import { availabilityFrom, useProgress } from '@/store/progress';

/** Reads the saved progress, the question bank index and the library once. */
export function useProgressData() {
  const progress = useProgress((s) => s.progress);
  const hydrated = useProgress((s) => s.hydrated);
  const index = useContent((s) => s.index);
  const entries = useLibrary((s) => s.entries);
  useEffect(() => {
    void useProgress.getState().hydrate();
    void useContent.getState().loadIndex();
    void useLibrary.getState().load();
  }, []);
  const available = useMemo(() => availabilityFrom(index, entries), [index, entries]);
  const today = dayOf(new Date());
  const topics = useMemo(
    () => masteryByTopic(progress.cards, available, today),
    [progress.cards, available, today],
  );
  return { progress, hydrated, index, entries, available, topics, today };
}

/** Topic id → display name, from the bank or a library pack. */
export function useTopicName() {
  const index = useContent((s) => s.index);
  const entries = useLibrary((s) => s.entries);
  return useCallback(
    (id: string) =>
      index?.topics.find((t) => t.id === id)?.name ??
      entries.flatMap((e) => e.pack.meta.topics).find((t) => t.id === id)?.name ??
      id,
    [index, entries],
  );
}
