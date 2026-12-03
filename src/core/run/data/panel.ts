import type { QuestionType } from '../../schema/question';

/** The three interviewers of the final panel. */
export interface PersonaDef {
  id: string;
  name: string;
  role: string;
  sprite: string;
  /** How they interview: given to the AI so it speaks as them. */
  style: string;
  intro: string;
  /** Topics they like to ask about; the class's own topics are added for the Staff Engineer. */
  topics: string[];
  typeWeights: Partial<Record<QuestionType, number>>;
  /** Difficulty tiers above the run's mix. */
  difficultyShift: number;
  convinced: string;
  notConvinced: string;
}

export const PERSONAS: PersonaDef[] = [
  {
    id: 'hiring-manager',
    name: 'The Hiring Manager',
    role: 'Hiring Manager',
    sprite: 'interviewer',
    style:
      'Warm and practical. Cares about ownership, communication, trade-offs explained in plain language and why decisions were made. Asks about impact and what the candidate would do differently.',
    intro: 'Friendly smile, a notebook full of questions about how you work.',
    topics: ['behavioral', 'system-design', 'data-system-design'],
    typeWeights: { open_explain: 3, scenario: 2 },
    difficultyShift: 0,
    convinced: '"I can see you on this team."',
    notConvinced: '"I\'m not sure I got a clear picture of how you work."',
  },
  {
    id: 'staff-engineer',
    name: 'The Staff Engineer',
    role: 'Staff Engineer',
    sprite: 'interviewer-staff',
    style:
      'Precise and deep. Probes edge cases, failure modes and how things work under the hood. Asks "why" until the candidate reaches first principles.',
    intro: 'Laptop open, already reading your code.',
    topics: [],
    typeWeights: { spot_the_bug: 2, multi_choice: 1.5, open_explain: 1.5 },
    difficultyShift: 1,
    convinced: '"You know how this stuff actually works."',
    notConvinced: '"I wanted more depth on the internals."',
  },
  {
    id: 'bar-raiser',
    name: 'The Bar Raiser',
    role: 'Bar Raiser',
    sprite: 'interviewer-raiser',
    style:
      'Skeptical and big-picture. Pushes on scale, cost, trade-offs, failure handling and what the candidate would change at 100x the load.',
    intro: 'From another team. Here to make sure the bar stays high.',
    topics: ['system-design', 'data-system-design'],
    typeWeights: { scenario: 3, diagram_review: 2, ordering: 1.5 },
    difficultyShift: 1,
    convinced: '"That raises the bar."',
    notConvinced: '"I\'d want to see stronger trade-off thinking."',
  },
];

export const personaById = (id: string) => PERSONAS.find((p) => p.id === id);
