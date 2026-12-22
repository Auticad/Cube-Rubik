/**
 * Lezioni sul metodo di riduzione, pensate per una persona: poche manovre, sempre le stesse.
 * Ogni esempio parte dalla posizione ottenuta eseguendo la manovra al contrario su un cubo risolto: percio' la manovra lo chiude.
 */
import { applyMoves, geometry, isSolved, solved, type Move, type Size, type State } from './cube';
import { centersDone, joined, paletteOf, parts } from './coach';
import { invertAll, parseAll } from './moves';

/** Quali pezzi contano nella lezione: gli altri si mostrano in grigio. */
export type Focus = 'centri' | 'spigoli' | 'tutto';
export interface Step { moves: string; text: string }
export interface Lesson { id: string; title: string; intro: string; focus: Focus; steps: Step[]; end: string }

const FLIP: Step = { moves: "R U R' F R' F' R", text: "Questa sequenza ribalta sul posto lo spigolo davanti a destra. Gli altri spigoli del piano centrale non si muovono." };
const bars = (n: Size): Lesson => ({
  id: 'centri', title: 'Centri: le barrette', focus: 'centri',
  intro: `I centri si costruiscono a barrette di ${n - 2}, una colonna alla volta. Qui manca l'ultimo scambio: una barretta arancione è sopra e una blu è davanti.`,
  steps: [
    { moves: '2R', text: 'Lo strato interno porta sopra la barretta blu che era davanti. Quella blu che era già sopra passa dietro, solo per un attimo.' },
    { moves: 'U2', text: 'Mezzo giro della faccia sopra: la colonna blu si mette al riparo a sinistra e al suo posto arriva la barretta arancione.' },
    { moves: "2R'", text: 'Lo strato torna indietro: la barretta arancione scende davanti e completa la faccia, quella blu parcheggiata dietro torna sopra.' }
  ],
  end: `La regola è sempre questa: porta su, metti al riparo, riporta giù. Conviene fare prima due facce opposte, poi le altre quattro.${n === 4 ? ' Il 4×4 non ha un centro fisso che indichi il colore: ricorda che il blu sta di fronte al verde, il bianco al giallo, il rosso all\'arancione, e controlla l\'ordine su un angolo.' : ' Il centro fisso ti dice sempre di che colore è la faccia.'}`
});
const oneCenter = (id: string, title: string, slice: string, what: string): Lesson => ({
  id, title, focus: 'centri',
  intro: `Quando resta fuori posto ${what}, le barrette non bastano: serve una manovra che ne sposti solo tre. Si chiama commutatore: fai A, fai B, annulla A, annulla B.`,
  steps: [
    { moves: `2R ${slice} 2R'`, text: 'A: sulla faccia sopra cambia una sola casella, sempre la stessa. Le facce laterali si scombinano, ma non importa.' },
    { moves: 'U', text: 'B: girando la faccia sopra, il centro sbagliato arriva proprio in quella casella.' },
    { moves: `2R ${slice}' 2R'`, text: "A al contrario: il centro sbagliato esce, quello giusto entra e le facce laterali tornano a posto." },
    { moves: "U'", text: 'B al contrario: la faccia sopra torna nella posizione di partenza.' }
  ],
  end: 'Un commutatore rompe molte cose e le ripara tutte, tranne tre pezzi. È lo stesso principio che trovi in Studio.'
});
const edges = (n: Size): Lesson => ({
  id: 'spigoli', title: 'Spigoli: apri, scambia, chiudi', focus: 'spigoli',
  intro: n === 4 ? 'Ogni spigolo è fatto di due pezzi da unire. Qui tre spigoli sono divisi: una sola manovra li sistema tutti.' : 'Ogni spigolo è fatto di tre pezzi: quello centrale comanda, i due laterali vanno accostati. Qui tre spigoli hanno un pezzo laterale sbagliato.',
  steps: [
    { moves: "2U'", text: "Apri: lo strato interno scorre finché davanti a destra si completa lo spigolo arancione-blu. I centri laterali si rompono, è previsto." },
    { moves: "R U R'", text: 'Scambia: lo spigolo appena unito sale al sicuro nella faccia sopra. Al suo posto scende uno spigolo ancora diviso.' },
    { moves: '2U', text: 'Chiudi: lo strato torna indietro, i centri si ricompongono e si uniscono anche gli altri due spigoli.' }
  ],
  end: "Se scambi con uno spigolo già unito lo rompi: al posto di quello che metti in salvo deve scendere sempre uno diviso. Con questa manovra, girando il cubo, arrivi fino agli ultimi due."
});
const lastTwo = (n: Size): Lesson => ({
  id: 'ultimi', title: 'Gli ultimi due spigoli', focus: 'spigoli',
  intro: 'Restano divisi solo due spigoli, uno davanti a destra e uno davanti a sinistra. Non ce n\'è un terzo da far scendere: invece di scambiare, si ribalta.',
  steps: [
    { moves: "2U'", text: 'Apri come prima. Davanti a destra i due spigoli incompleti si mescolano.' },
    FLIP,
    { moves: '2U', text: 'Chiudi: grazie al ribaltamento i pezzi si ricompongono nei due spigoli giusti e i centri tornano a posto.' }
  ],
  end: n === 4 ? 'Con dodici spigoli uniti il 4×4 è diventato un 3×3.' : 'Se dopo questa manovra un solo spigolo ha ancora i due laterali invertiti, è la parità: vedi la lezione successiva.'
});
const parity = (n: Size): Lesson => ({
  id: 'parita', title: n === 4 ? 'Prima parità' : 'La parità', focus: 'tutto',
  intro: n === 4 ? 'Stai chiudendo il cubo come un 3×3 e un solo spigolo risulta ribaltato. Sul 3×3 è impossibile, qui capita in media una volta su due.' : 'Tutti gli spigoli sono uniti tranne uno, che ha i due pezzi laterali invertiti rispetto a quello centrale. Capita in media una volta su due.',
  steps: [
    { moves: '2R2 B2 U2', text: 'Preparazione. Da qui la sequenza va imparata a memoria: le singole mosse non hanno un significato evidente.' },
    { moves: "2L U2 2R' U2", text: 'Prima metà. Conta i quarti di giro degli strati interni: qui sono due.' },
    { moves: '2R U2 F2 2R F2', text: 'Seconda metà: altri due quarti.' },
    { moves: "2L' B2 2R2", text: 'Chiusura, con il quinto quarto di giro. Lo spigolo si è raddrizzato e tutto il resto è rimasto com\'era.' }
  ],
  end: 'Perché succede: un quarto di giro di uno strato interno scambia i pezzi di spigolo un numero dispari di volte, un mezzo giro o una faccia un numero pari. Se sei arrivato qui con il conto sbagliato, serve un numero dispari di quarti interni: cinque, in questa sequenza.'
});
const swap: Lesson = {
  id: 'parita2', title: 'Seconda parità', focus: 'tutto',
  intro: 'Alla fine del 3×3 restano scambiati solo due spigoli completi. È l\'altra posizione impossibile sul 3×3, e anche questa capita in media una volta su due.',
  steps: [
    { moves: '2R2 U2 2R2', text: 'Mezzi giri soltanto: lo strato interno esce, la faccia gira, lo strato rientra.' },
    { moves: 'U2 2U2', text: 'I due strati superiori girano insieme, come se fossero uno solo.' },
    { moves: '2R2 2U2', text: 'Gli strati interni si chiudono: i due spigoli si sono scambiati, i centri sono tornati uguali.' }
  ],
  end: 'Il 5×5 non ha questa parità: i suoi centri fissi e i pezzi centrali degli spigoli seguono le regole del 3×3.'
};
const intro = (n: Size): Lesson => ({
  id: 'pezzi', title: "L'idea del metodo", focus: 'tutto',
  intro: `Il ${n}×${n} si riporta a un 3×3 in tre tappe: prima i centri, poi gli spigoli, infine il cubo si chiude come un 3×3. Il numero 2 davanti alla lettera indica lo strato interno.`,
  steps: [
    { moves: 'R', text: 'R gira la faccia destra. Le facce non dividono mai uno spigolo unito e non rompono i centri.' },
    { moves: "R'", text: "L'apostrofo inverte il verso." },
    { moves: '2R', text: 'Lo strato interno accanto: porta con sé una colonna di centri e divide gli spigoli che attraversa.' },
    { moves: "2R'", text: 'Per questo gli strati interni si usano sempre a coppie: uno apre, uno chiude.' }
  ],
  end: n === 4 ? 'Il 4×4 ha 24 centri, 24 pezzi di spigolo e 8 angoli. Gli angoli sono gli stessi del 3×3.' : 'Il 5×5 ha 54 centri, di cui 6 fissi, 36 pezzi di spigolo e 8 angoli. Gli angoli sono gli stessi del 3×3.'
});
const finale = (n: Size): Lesson => ({
  id: 'finale', title: 'Finale: come un 3×3', focus: 'tutto',
  intro: 'Con centri e spigoli completi si girano solo le facce, e il cubo obbedisce alle regole del 3×3. Puoi usare il metodo che già conosci.',
  steps: [
    { moves: "R U R' U'", text: 'Una sequenza classica del 3×3. Guarda gli spigoli: si muovono interi, senza dividersi.' },
    { moves: "R' F R F'", text: 'Un\'altra sequenza classica: insieme alla precedente sistema gli ultimi pezzi. Anche i centri restano compatti.' }
  ],
  end: `Se compare una posizione impossibile sul 3×3, è una parità: ${n === 4 ? 'sono due e hanno ognuna la sua lezione' : 'ha la sua lezione'}.`
});

export const LESSONS: Record<Size, Lesson[]> = {
  3: [],
  4: [intro(4), bars(4), oneCenter('ultimo', 'Centri: gli ultimi rimasti', '2D', 'un centro solo'), edges(4), lastTwo(4), parity(4), swap, finale(4)],
  5: [intro(5), bars(5), oneCenter('ultimo', "Centri: l'ultimo ad angolo", '2D', "un centro d'angolo"), oneCenter('croce', "Centri: l'ultimo a croce", 'E', 'un centro a croce'), edges(5), lastTwo(5), parity(5), finale(5)]
};

export const lessonMoves = (n: Size, l: Lesson): Move[][] => l.steps.map((s) => parseAll(n, s.moves));
export const lessonStart = (n: Size, l: Lesson): State => applyMoves(n, solved(n), invertAll(lessonMoves(n, l).flat()));

/** La casella conta per la lezione? */
export function inFocus(n: Size, focus: Focus, i: number): boolean {
  const free = geometry(n).stickers[i].cell.filter((v) => v > 0 && v < n - 1).length;
  return focus === 'tutto' || free === 2 || (focus === 'spigoli' && free === 1);
}
/** Obiettivo raggiunto, anche per una via diversa da quella insegnata. */
export function reached(n: Size, focus: Focus, s: State): boolean {
  const c = paletteOf(n, s);
  return focus === 'tutto' ? isSolved(n, s) : centersDone(n, c) && (focus === 'centri' || joined(n, c).size === 12);
}
/** I pezzi da seguire: gli adesivi (per identita') che in partenza sono fuori posto. */
export function watched(n: Size, l: Lesson): Set<number> {
  const s = lessonStart(n, l), c = paletteOf(n, s), e = n * n, out = new Set<number>();
  if (l.focus === 'spigoli') { for (const { at } of parts(n).edges) if (!at.every(([a, b]) => c[a] === c[at[0][0]] && c[b] === c[at[0][1]])) at.forEach(([a, b]) => { out.add(s[a]); out.add(s[b]); }); }
  else c.forEach((v, i) => { if (v !== Math.floor(i / e) && inFocus(n, l.focus, i)) out.add(s[i]); });
  return out;
}
