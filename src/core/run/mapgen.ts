import type { Rng } from '../rng';
import { STAGES } from './balance';
import type { MapNode, NodeType, RunLength, RunMap } from './types';

/** Node types and their weights on a regular floor, by stage index. */
function floorWeights(stage: number): [NodeType, number][] {
  return [
    ['encounter', 40],
    ['code-review', 12],
    ['event', 14],
    ['coffee', stage >= 1 ? 6 : 0],
    ['shop', stage >= 1 ? 6 : 0],
    ['architecture', stage >= 1 ? 12 : 4],
    ['incident', stage >= 1 ? 8 : 0],
    ['elite', stage >= 1 ? 10 : 0],
  ];
}

/**
 * Connects two floors with non-crossing edges: a monotone walk from the top pair to the bottom
 * pair. Every node gets at least one edge in and one edge out.
 */
function connect(a: MapNode[], b: MapNode[], rng: Rng) {
  let i = 0;
  let j = 0;
  const link = () => {
    if (!a[i]!.next.includes(b[j]!.id)) a[i]!.next.push(b[j]!.id);
  };
  link();
  while (i < a.length - 1 || j < b.length - 1) {
    const canI = i < a.length - 1;
    const canJ = j < b.length - 1;
    const r = rng.next();
    if (canI && canJ) {
      if (r < 0.4) i++;
      else if (r < 0.8) j++;
      else {
        i++;
        j++;
      }
    } else if (canI) i++;
    else j++;
    link();
  }
}

/**
 * A seeded branching map, drawn left to right: regular floors grouped in stages, then a floor of
 * Coffee Break and Docs Library, then the final panel.
 */
export function generateMap(length: RunLength, rng: Rng): RunMap {
  const stages = STAGES[length];
  const floors: MapNode[][] = [];
  const node = (floor: number, col: number, type: NodeType, stage: number): MapNode => ({
    id: `f${floor}n${col}`,
    floor,
    col,
    type,
    stage,
    next: [],
  });

  if (length === 'practice') {
    floors.push([node(0, 0, 'encounter', 1)]);
    return { floors, stages: [{ name: 'Practice', floors: 1 }] };
  }

  let f = 0;
  stages.forEach((stage, s) => {
    for (let k = 0; k < stage.floors; k++, f++) {
      const width = f === 0 ? rng.int(2, 3) : rng.int(2, 4);
      const row: MapNode[] = [];
      for (let c = 0; c < width; c++) {
        const type = f === 0 ? 'encounter' : rng.weighted(floorWeights(s), (w) => w[1])[0];
        row.push(node(f, c, type, s));
      }
      floors.push(row);
    }
  });

  // At least one elite after the first stage, and never a floor without a fight.
  const later = floors.flat().filter((n) => n.stage >= 1);
  if (!later.some((n) => n.type === 'elite') && later.length) {
    const plain = later.filter((n) => n.type === 'encounter');
    rng.pick(plain.length ? plain : later).type = 'elite';
  }
  const combat = new Set<NodeType>([
    'encounter',
    'elite',
    'code-review',
    'architecture',
    'incident',
  ]);
  for (const row of floors.slice(1)) {
    if (!row.some((n) => combat.has(n.type))) rng.pick(row).type = 'encounter';
  }

  const lastStage = stages.length - 1;
  floors.push([node(f, 0, 'coffee', lastStage), node(f, 1, 'shop', lastStage)]);
  f++;
  floors.push([node(f, 0, 'panel', stages.length)]);

  for (let k = 0; k < floors.length - 1; k++) connect(floors[k]!, floors[k + 1]!, rng);
  return {
    floors,
    stages: [...stages, { name: 'Final Panel', floors: 1 }].map((st, i) =>
      i === lastStage ? { ...st, floors: st.floors + 1 } : st,
    ),
  };
}

export function findNode(map: RunMap, id: string | null): MapNode | undefined {
  if (!id) return undefined;
  for (const row of map.floors) {
    const n = row.find((x) => x.id === id);
    if (n) return n;
  }
  return undefined;
}

/** Nodes the player can move to next. */
export function reachable(map: RunMap, current: string | null): MapNode[] {
  if (!current) return map.floors[0] ?? [];
  const node = findNode(map, current);
  if (!node) return [];
  const next = map.floors[node.floor + 1] ?? [];
  return next.filter((n) => node.next.includes(n.id));
}
