import { useEffect, useRef } from 'react';

export function Help({ n, onClose }: { n: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) { d.showModal(); d.querySelector('h2')?.focus(); d.scrollTop = 0; } }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} aria-labelledby="aiuto">
      <div className="sheet">
        <h2 id="aiuto" tabIndex={-1}>Come funziona</h2>
        <h3>Cubo e cerchi</h3>
        <p>Ogni cerchio è uno strato del cubo e ogni pallino è un adesivo. Un pallino sta all'incrocio di due cerchi: i due strati che lo possono portare in giro. I tre gruppi interni sono le facce che vedi, i tre esterni quelle nascoste.</p>
        <h3>Con mouse o dito</h3>
        <ul>
          <li>Trascina una casella del cubo per girare lo strato.</li>
          <li>Trascina un cerchio o un pallino: lo strato gira anche sul cubo.</li>
          <li>Trascina lo sfondo accanto al cubo per guardarlo da un altro lato. Un doppio clic lo rimette a posto.</li>
        </ul>
        <h3>Con la tastiera</h3>
        <ul>
          <li><kbd>U</kbd> <kbd>D</kbd> <kbd>L</kbd> <kbd>R</kbd> <kbd>F</kbd> <kbd>B</kbd> girano le facce: sopra, sotto, sinistra, destra, davanti, dietro. Davanti è la faccia a sinistra nella vista iniziale.</li>
          <li><kbd>Maiusc</kbd> insieme alla lettera gira nel verso opposto.</li>
          {n % 2 === 1 && <li><kbd>M</kbd> <kbd>E</kbd> <kbd>S</kbd> girano gli strati centrali.</li>}
          {n > 3 && <li><kbd>2</kbd> prima della lettera gira il secondo strato: <kbd>2</kbd> poi <kbd>R</kbd>.</li>}
          <li><kbd>Ctrl</kbd> <kbd>Z</kbd> annulla, <kbd>Ctrl</kbd> <kbd>Y</kbd> ripete. Le frecce spostano la vista, <kbd>Spazio</kbd> esegue il passo della strada.</li>
        </ul>
        <h3>Strada</h3>
        <p>Sul 3×3 calcola una soluzione corta, di solito entro 21 mosse. Sul 4×4 e sul 5×5 usa il metodo di riduzione: prima i centri, poi gli spigoli, infine il cubo si chiude come un 3×3. Con A ritroso ripercorri invece le mosse fatte. Se sbagli un passo, la strada si adegua.</p>
        <h3>Colora</h3>
        <p>Inserisci i colori di un cubo reale 3×3, 4×4 o 5×5 e fallo risolvere, a mano o con la fotocamera. Tieni il cubo sempre nello stesso verso: blu sopra, arancione davanti, bianco a destra. Il 4×4 non ha centri fissi: va bene qualunque verso, purché sempre lo stesso. A mano puoi colorare lo sviluppo, anche strisciando, oppure il cubo in 3D. Gli errori vengono segnalati mentre inserisci. I tasti da <kbd>1</kbd> a <kbd>6</kbd> scelgono il colore, <kbd>0</kbd> la gomma.</p>
        <h3>Studio</h3>
        <p>Raccoglie le sequenze classiche di ogni formato, comprese le parità dei cubi grandi, con il loro ordine: quante ripetizioni servono perché il cubo torni com'era. È il minimo comune multiplo delle durate dei cicli dei pezzi. Nei cubi grandi i centri dello stesso colore contano come uguali. Puoi provare anche una sequenza tua. La partita in corso resta in sospeso e la ritrovi uscendo.</p>
        <h3>Impara</h3>
        <p>Sui formati 4×4 e 5×5 trovi le lezioni sul metodo di riduzione: ogni passo è spiegato prima di essere eseguito, poi con Prova tu lo rifai da solo. Anche Strada spiega che cosa sta facendo sul tuo cubo e cerchia i pezzi da seguire. Le sue mosse sono pensate per essere poche, quelle delle lezioni per essere ricordate.</p>
        <h3>Tempo</h3>
        <p>Parte alla prima mossa dopo aver mescolato e non impone limiti: puoi metterlo in pausa toccandolo o nasconderlo. Le partite concluse con la strada non entrano nei record.</p>
        <button className="btn main" onClick={onClose}>Ho capito</button>
      </div>
    </dialog>
  );
}
