# Cube-Rubik

Cubo 3×3, 4×4 e 5×5 in 3D affiancato dal diagramma a cerchi che ne mostra la struttura: ogni cerchio è uno strato, ogni pallino un adesivo. Si gioca su entrambe le viste.
React + TypeScript + Vite + Three.js, installabile come PWA, utilizzabile con mouse, tastiera e dito.

![L'app su PC, con uno strato a metà giro](docs/img/pc-3x3.png)

## Avvio

Serve Node.js 22.

```
npm install
npm run dev        # sviluppo, http://localhost:5175
npm run build      # build di produzione in dist/
npm run preview    # prova della build, http://localhost:4175
npm test           # test del motore, del diagramma e del risolutore
```

Su Windows basta un doppio clic su `Cube-Rubik.bat`.

## Comandi

| Azione | Mouse o dito | Tastiera |
| --- | --- | --- |
| Girare uno strato | trascinare una casella del cubo, un cerchio o un pallino | U D L R F B; Maiusc per il verso opposto |
| Strati interni | come sopra | M E S (cubi dispari); 2 poi la lettera (4×4 e 5×5) |
| Girare la vista | trascinare lo sfondo accanto al cubo; doppio clic per ripristinare | frecce; Home |
| Annulla, ripeti | pulsanti | Ctrl+Z, Ctrl+Y |
| Passo della strada | Avanti | Spazio |

## Strada verso la soluzione

- 3×3: risolutore a due fasi (metodo di Kociemba), eseguito in un worker. Soluzioni corte, non garantite come minime.
- 4×4 e 5×5: si ripercorrono a ritroso le mosse fatte, semplificate.

## Colora: un cubo reale

Si inseriscono i colori di un cubo 3×3 vero, sullo sviluppo o direttamente sul cubo 3D, e l'app lo risolve. Il cubo va tenuto con il centro blu sopra, l'arancione davanti e il bianco a destra (schema di colori occidentale). Pezzi inesistenti, doppi o posizioni impossibili vengono segnalati.

![Inserimento dei colori](docs/img/colora.png)

## Studio: le sequenze e il loro ordine

Quindici sequenze classiche del 3×3, più un campo per scriverne una propria. Per ognuna l'app mostra i cicli di pezzi e l'ordine, cioè il loro minimo comune multiplo: `R U` torna al punto di partenza dopo 105 ripetizioni.

![Studio delle sequenze](docs/img/studio.png)

## Struttura

```
src/engine/   motore puro: cubo, mosse, geometria del diagramma, risolutore 3×3,
              controllo dei colori inseriti (paint.ts), sequenze e ordini (sequences.ts)
src/game/     regista della partita: stato e angolo unici per le due viste
src/render/   vista 3D (Three.js) e diagramma (canvas 2D)
src/ui/       pannelli Colora e Studio, finestra di aiuto
tests/        test del motore; foto.json contiene i 54 colori letti dalla foto di partenza
e2e/          prove nel browser (Python + Playwright)
public/       manifest, service worker, icone
docs/         guida HTML
```

## Pubblicazione su GitHub Pages

I flussi sono in `.github/workflows/`: ogni push su `main` esegue i test e pubblica.
A ogni nuova versione va aumentato il numero di `CACHE` in `public/sw.js`, così anche i file usati di rado si riscaricano subito per l'uso offline.
Il flusso `pages.yml` compila con base `/Cube-Rubik/` (vedi `vite.config.ts`). Se il repository ha un altro nome, va cambiato quel percorso. In Settings → Pages scegliere "GitHub Actions".

## Licenza

MIT. Caratteri Barlow e Barlow Condensed con licenza OFL 1.1. Three.js con licenza MIT.
Progetto personale senza legami con i titolari del marchio Rubik's.
