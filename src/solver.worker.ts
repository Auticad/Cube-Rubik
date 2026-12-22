/** I risolutori girano in un processo separato: le animazioni non si bloccano mentre cercano. */
import { solveAny } from './engine/solve';

self.onmessage = (e: MessageEvent<{ id: number; n: number; state: number[] }>) => {
  self.postMessage({ id: e.data.id, path: solveAny(e.data.n, Uint8Array.from(e.data.state)) });
};
