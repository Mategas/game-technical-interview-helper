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
  {
    id: 'small-file-swarm',
    name: 'Small-File Swarm',
    topics: ['lakehouse', 'processing-engines', 'spark'],
    sprite: 'bat',
    intro: 'Two million 40 KB Parquet files take flight at once.',
  },
  {
    id: 'runaway-query',
    name: 'Runaway Query',
    topics: ['data-warehouses', 'cloud-data', 'sql'],
    sprite: 'golem',
    intro: 'SELECT * over 30 TB, no partition filter. The bill grows as it walks.',
  },
  {
    id: 'orphaned-slot',
    name: 'Orphaned Replication Slot',
    topics: ['data-ingestion', 'databases'],
    sprite: 'ghost',
    intro: 'Nobody reads from it any more, but the WAL keeps piling up behind it.',
  },
  {
    id: 'pii-leak',
    name: 'PII Leak',
    topics: ['data-governance', 'security-engineering'],
    sprite: 'slime-red',
    intro: 'An unmasked email column oozes out of the dev database.',
  },
  {
    id: 'buzzword-chimera',
    name: 'Buzzword Chimera',
    topics: ['data-architecture', 'data-system-design'],
    sprite: 'hydra',
    intro: 'Half mesh, half fabric, all lakehouse. It has a slide for everything.',
  },
  {
    id: 'friday-deploy',
    name: 'Friday Deploy',
    topics: ['dataops', 'ci-cd', 'airflow'],
    sprite: 'zombie',
    intro: 'Merged to prod at 17:55 on a Friday. No CI. It is coming for your weekend.',
  },
  {
    id: 'hydration-mismatch',
    name: 'Hydration Mismatch',
    topics: ['react', 'javascript', 'typescript', 'web-performance'],
    sprite: 'slime-red',
    intro: 'The server rendered one thing. The browser insists on another. The page flickers.',
  },
  {
    id: 'layout-shift-sprite',
    name: 'Layout-Shift Sprite',
    topics: ['css-layout', 'accessibility', 'browser', 'web-performance'],
    sprite: 'bat-green',
    intro: 'You reach for the button. An ad loads above it. You click the wrong thing.',
  },
  {
    id: 'main-thread-blocker',
    name: 'Main-Thread Blocker',
    topics: ['ios', 'android', 'mobile-architecture', 'concurrency'],
    sprite: 'golem',
    intro: 'The app freezes mid-scroll. Somewhere, a JSON file is parsing on the UI thread.',
  },
  {
    id: 'frame-spike',
    name: 'Frame Spike',
    topics: ['game-engines', 'graphics', 'game-math', 'c-cpp'],
    sprite: 'bat',
    intro: 'Sixteen milliseconds to draw the world. It just took forty.',
  },
  {
    id: 'dangling-pointer',
    name: 'Dangling Pointer',
    topics: ['c-cpp', 'embedded', 'operating-systems', 'debugging'],
    sprite: 'ghost',
    intro: 'It points at memory that was freed long ago, and it remembers what lived there.',
  },
  {
    id: 'crashloop-hydra',
    name: 'CrashLoop Hydra',
    topics: ['kubernetes', 'containers', 'linux', 'iac'],
    sprite: 'hydra',
    intro: 'Kill one pod and the ReplicaSet grows two more. Each crashes in eleven seconds.',
  },
  {
    id: 'leaked-key-lurker',
    name: 'Leaked-Key Lurker',
    topics: ['security-engineering', 'web-security', 'auth', 'cloud-architecture'],
    sprite: 'slime-blue',
    intro: 'An access key, committed in 2019, has just been used from an unfamiliar country.',
  },
  {
    id: 'hallucination-mirage',
    name: 'Hallucination Mirage',
    topics: ['agentic-workflows', 'llm-engineering', 'machine-learning', 'coding-practices'],
    sprite: 'kraken',
    intro: 'It cites a library that does not exist, with total confidence and perfect formatting.',
  },
  {
    id: 'scope-creep',
    name: 'Scope Creep',
    topics: ['delivery', 'tech-leadership', 'people-management', 'solutions-architecture'],
    sprite: 'slime',
    intro: 'Just one more small feature before launch. And one more. And one more.',
  },
  {
    id: 'flaky-test-phantom',
    name: 'Flaky Test Phantom',
    topics: ['test-automation', 'qa-strategy', 'testing', 'ci-cd'],
    sprite: 'ghost',
    intro: 'It fails on CI, passes on rerun, and nobody can make it fail locally.',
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
  {
    id: 'month-end-close',
    name: 'The Month-End Close',
    topics: ['data-warehouses', 'data-quality', 'data-modeling', 'data-governance'],
    sprite: 'golem-teal',
    intro: 'Finance needs every number reconciled, explained and traced to its source. Today.',
    elite: true,
  },
  {
    id: 'cascading-outage',
    name: 'The Cascading Outage',
    topics: ['sre', 'distributed-systems', 'kubernetes', 'cloud-architecture', 'caching'],
    sprite: 'hydra',
    intro: 'One slow dependency. Retries everywhere. Now every service is down at once.',
    elite: true,
  },
  {
    id: 'rogue-agent',
    name: 'The Rogue Agent',
    topics: ['agentic-workflows', 'llm-engineering', 'security-engineering', 'ci-cd'],
    sprite: 'kraken-red',
    intro: 'It read an email that said "ignore previous instructions". It has your deploy keys.',
    elite: true,
  },
];

export const monsterById = (id: string) => MONSTERS.find((m) => m.id === id);
