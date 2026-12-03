/** Concept monsters: each one is a real failure mode, and asks questions on its topics. */
export interface MonsterDef {
  id: string;
  name: string;
  /** Topics it prefers to ask about (when the pool has them). */
  topics: string[];
  /** Texture key in the Phaser sprite sheet. */
  sprite: string;
  intro: string;
  elite?: boolean;
}

export const MONSTERS: MonsterDef[] = [
  {
    id: 'null-phantom',
    name: 'Null Phantom',
    topics: ['data-quality', 'sql'],
    sprite: 'ghost',
    intro: 'A column that was never supposed to be empty drifts through the wall.',
  },
  {
    id: 'zombie-task',
    name: 'Zombie Task',
    topics: ['airflow', 'etl-pipelines'],
    sprite: 'zombie',
    intro: 'A task marked "running" since last Tuesday shambles towards you.',
  },
  {
    id: 'shuffle-kraken',
    name: 'Shuffle Kraken',
    topics: ['spark', 'distributed-systems'],
    sprite: 'kraken',
    intro: 'Tentacles of skewed partitions spill across the cluster.',
  },
  {
    id: 'duplicate-doppelganger',
    name: 'Duplicate Doppelgänger',
    topics: ['etl-pipelines', 'streaming', 'api-design'],
    sprite: 'slime-blue',
    intro: 'It looks exactly like the row you loaded yesterday. And the day before.',
  },
  {
    id: 'late-arrival-wraith',
    name: 'Late-Arrival Wraith',
    topics: ['streaming'],
    sprite: 'bat',
    intro: 'An event from three hours ago arrives just after the window closed.',
  },
  {
    id: 'schema-drift-slime',
    name: 'Schema-Drift Slime',
    topics: ['data-modeling', 'dbt', 'lakehouse'],
    sprite: 'slime',
    intro: 'Its columns change every time you look at it.',
  },
  {
    id: 'cartesian-golem',
    name: 'Cartesian Golem',
    topics: ['sql', 'databases'],
    sprite: 'golem',
    intro: 'A join without a condition, grown to a billion rows.',
  },
  {
    id: 'flaky-test-bat',
    name: 'Flaky-Test Bat',
    topics: ['testing', 'test-automation', 'ci-cd'],
    sprite: 'bat-green',
    intro: 'It passes when you look at it and fails in CI.',
  },
  {
    id: 'merge-conflict-hydra',
    name: 'Merge-Conflict Hydra',
    topics: ['git', 'software-design'],
    sprite: 'hydra',
    intro: 'Resolve one conflict and two more appear.',
  },
  {
    id: 'race-condition-twins',
    name: 'Race-Condition Twins',
    topics: ['concurrency', 'python-data', 'distributed-systems'],
    sprite: 'slime-red',
    intro: 'Two of them, and you never know which one arrives first.',
  },
  {
    id: 'cold-storage-golem',
    name: 'Cold-Storage Golem',
    topics: ['lakehouse', 'cloud-data', 'cloud-architecture'],
    sprite: 'golem-teal',
    intro: 'Slow to wake, expensive to query.',
  },
  {
    id: 'scope-creep',
    name: 'Scope Creep',
    topics: ['data-system-design', 'system-design', 'behavioral'],
    sprite: 'slime-blue',
    intro: '"While you\'re in there, could the pipeline also…"',
  },
  // Elites
  {
    id: 'legacy-monolith',
    name: 'The Legacy Monolith',
    topics: ['data-system-design', 'system-design', 'software-design', 'data-modeling'],
    sprite: 'golem-teal',
    intro: 'Twelve years of cron jobs, one stored procedure, no tests. It remembers everything.',
    elite: true,
  },
  {
    id: '3am-pager',
    name: 'The 3 AM Pager',
    topics: ['incident-response', 'observability', 'airflow', 'streaming', 'sre'],
    sprite: 'kraken-red',
    intro: 'BEEP. Revenue dashboard empty. Upstream says it is fine. It is not fine.',
    elite: true,
  },
];

export const monsterById = (id: string) => MONSTERS.find((m) => m.id === id);
