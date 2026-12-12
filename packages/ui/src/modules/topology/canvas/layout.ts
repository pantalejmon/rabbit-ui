import type { ElkNode } from 'elkjs/lib/elk.bundled.js';
import LayoutWorker from './layout.worker?worker';
import { LatestOnlyQueue } from './layout-queue';

export interface LayoutInput {
  nodes: Array<{ id: string; width: number; height: number }>;
  edges: Array<{ id: string; source: string; target: string }>;
  /** Gap between layers, wide enough for the edge labels (`layerSpacing`). */
  layerSpacingPx: number;
}

export type Positions = Map<string, { x: number; y: number }>;

/*
 * Measured on 1 050 nodes / 1 200 edges (Node 22, small cloud VM):
 *   considerModelOrder=NODES_AND_EDGES  > 120 s  – never use it
 *   NETWORK_SIMPLEX placement           ~ 3.5 s
 *   BRANDES_KOEPF placement             ~ 1.1 s
 * Network simplex gives straighter edges, so it is used for small graphs only.
 */
const LARGE_GRAPH_NODES = 250;

const BASE_OPTIONS: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.spacing.nodeNode': '22',
  'elk.spacing.componentComponent': '48',
  'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
  'elk.separateConnectedComponents': 'true',
  // Dead-letter edges can close cycles (queue → dlx → dlq); GREEDY breaks them
  // without fighting the left-to-right flow.
  'elk.layered.cycleBreaking.strategy': 'GREEDY',
};

let worker: Worker | undefined;
let seq = 0;
const pending = new Map<number, { resolve: (r: ElkNode) => void; reject: (e: Error) => void }>();
const jobs = new LatestOnlyQueue<{ id: number; graph: ElkNode }>(
  (job) => getWorker().postMessage(job),
  (job) => {
    pending.get(job.id)?.reject(new Error('superseded by a newer layout'));
    pending.delete(job.id);
  },
);

function getWorker(): Worker {
  if (!worker) {
    worker = new LayoutWorker();
    worker.onmessage = (e: MessageEvent<{ id: number; result?: ElkNode; error?: string }>) => {
      const p = pending.get(e.data.id);
      pending.delete(e.data.id);
      jobs.done(e.data.id);
      if (!p) {
        return;
      }
      if (e.data.result) {
        p.resolve(e.data.result);
      } else {
        p.reject(new Error(e.data.error ?? 'layout failed'));
      }
    };
  }
  return worker;
}

/** Layered left-to-right layout computed off the main thread. */
export function computeLayout(input: LayoutInput): Promise<Positions> {
  const id = ++seq;
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      ...BASE_OPTIONS,
      'elk.layered.spacing.nodeNodeBetweenLayers': String(input.layerSpacingPx),
      'elk.layered.nodePlacement.strategy':
        input.nodes.length > LARGE_GRAPH_NODES ? 'BRANDES_KOEPF' : 'NETWORK_SIMPLEX',
    },
    children: input.nodes.map((n) => ({ id: n.id, width: n.width, height: n.height })),
    edges: input.edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
  };
  return new Promise<ElkNode>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    jobs.push({ id, graph });
  }).then((result) => {
    const positions: Positions = new Map();
    for (const c of result.children ?? []) {
      positions.set(c.id, { x: c.x ?? 0, y: c.y ?? 0 });
    }
    return positions;
  });
}
