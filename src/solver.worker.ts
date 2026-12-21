/** Il risolutore gira in un processo separato: le animazioni non si bloccano mentre cerca. */
import { solve3 } from './engine/solver3';

self.onmessage = (e: MessageEvent<{ id: number; state: number[] }>) => {
  self.postMessage({ id: e.data.id, path: solve3(Uint8Array.from(e.data.state)) });
};
