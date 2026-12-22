/** Sceglie il risolutore in base al formato. */
import { colorAt, type Move, type State } from './cube';
import { solveBig } from './reduce';
import { solve3 } from './solver3';

export const solveAny = (n: number, state: State): Move[] | null => (n === 3 ? solve3(state) : solveBig(n, Array.from(state, (_, i) => colorAt(n, state, i))));
