# FITDAY · Avatar parametrico vestito con le foto dei capi

**Data:** 11 dicembre 2026 · **Commit:** nessuno (come richiesto) · **Database:** nessuna modifica allo schema
**Backup dei file sostituiti:** `backup-prima-avatar-2026-12-11.zip` nella cartella del progetto

---

## 1. In breve

L'avatar non è più il modello Avaturn fisso, a cui si cambiava solo il colore. Adesso è un **corpo umano parametrico** che ognuno costruisce sul proprio:

| Parametro | Come si regola |
|---|---|
| Corpo (uomo / donna) | scelta a due pulsanti, con i valori tipici di partenza |
| Altezza | 145–210 cm, scala reale (un avatar di 160 cm è davvero più basso di uno di 190) |
| Peso | 40–160 kg, con l'IMC calcolato accanto; cambia davvero la forma (pancia, fianchi, viso) |
| Tono muscolare | 0–100 % |
| Seno | solo per il corpo femminile |
| Pelle | 8 tonalità |
| Capelli | 7 tagli (rasato, cortissimi, corti, medi, lunghi, chignon, ricci) e 12 colori |
| Barba | nessuna, corta, folta (solo per il corpo maschile) |
| Viso | 6 forme (ovale, tondo, squadrato, a cuore, allungato, a diamante) e 6 regolazioni: mascella, mento, zigomi, naso, labbra, occhi |
| Occhi | 6 colori |

I capi del guardaroba si indossano **con la loro foto**. La foto viene scontornata e messa sul capo 3D: il davanti mostra la foto, fianchi e retro usano il colore medio del capo, con la trama del tessuto (maglia, felpa, denim, cotone, pelle). Le scarpe sono costruite attorno al piede, con la suola e la foto vista di lato.

C'è anche un pulsante facoltativo **"Crea foto realistica"**. Manda all'AI la vista 3D e le foto dei capi e riceve un'immagine fotografica del look. Il risultato è il più realistico possibile, ma serve la chiave dell'AI Gateway (vedi §6).

Esempi (render dell'app vera, catturati durante il test da utente):

| Uomo vestito | Donna vestita | Viso e capelli | Mobile |
|---|---|---|---|
| ![](docs/avatar-report/01-uomo-vestito.jpg) | ![](docs/avatar-report/02-donna-vestita.jpg) | ![](docs/avatar-report/03-viso-capelli.jpg) | ![](docs/avatar-report/05-mobile.jpg) |

> Le foto di prova di Test1 sono sagome disegnate (tinta unita con un contorno). Con le foto vere dei capi, cioè tessuto, stampe e loghi, la resa è molto più ricca, perché il sistema usa tutti i dettagli della foto.

---

## 2. Come funziona (tecnica)

### Corpo
- **Base:** la mesh e i "target" di **MakeHuman**, con **licenza CC0** (pubblico dominio, uso commerciale libero). Lo script `scripts/avatar/build_human.py` li converte in un unico file compresso, `public/avatar/fitday-human.dat` (2,7 MB, 17.108 vertici, 65 morph).
- **Morph:** sesso, peso, muscoli e altezza usano la stessa logica dei "macro-modificatori" di MakeHuman. A questi si aggiungono la forma del viso e i tratti. Il calcolo avviene nel browser, in circa 30 ms su un portatile modesto. Durante il trascinamento degli slider si applica al massimo una volta per fotogramma.
- **Statura vera:** dopo i morph il corpo viene scalato all'altezza esatta in cm.
- **Posa naturale:** le braccia scendono dalla A-pose del modello e l'avambraccio viene raddrizzato. Con più peso o più muscoli le braccia restano un po' più larghe, così non attraversano i fianchi.
- **Viso:** occhi a sfera con l'iride disegnata nel colore scelto. Sopracciglia, labbra e barba corta sono dipinte sulla pelle; la barba folta è un guscio a parte.

### Capelli
- **Corti, rasati, chignon, ricci:** una calotta ricavata dal cuoio capelluto. L'attaccatura è disegnata su una curva (alta sulla fronte, sopra le orecchie, bassa sulla nuca) e le orecchie restano scoperte.
- **Medi e lunghi:** un "telo" che scende dalla nuca e si appoggia su collo, spalle e schiena. La sua forma è calcolata sulla superficie del corpo.

### Capi
- Ogni capo è un **guscio ricavato dalla pelle stessa**. Per questo segue qualunque corpo: alto, basso, magro, robusto, uomo o donna.
- Il guscio viene levigato (via capezzoli, ombelico e dita dei piedi) e poi "gonfiato" secondo il tipo di capo e la vestibilità: `slim`, `regular`, `oversized`/`wide`/`relaxed`. Orli, colletti e maniche sono allineati su linee dritte.
- **Vestibilità per categoria:**
  - t-shirt: manica corta, girocollo;
  - felpa e crewneck: manica lunga, più spessore;
  - jeans e pantaloni: dalla vita alla caviglia, oppure al ginocchio se il nome contiene "short" o "bermuda"; i modelli larghi si allargano verso il fondo;
  - scarpe: costruite attorno al piede, con suola e punta arrotondata; i nomi con "boot" o "stivale" diventano stivali alla caviglia, e i pantaloni scendono sopra al gambale;
  - calze: visibili tra pantalone e scarpa.
- La **pelle sotto ai capi non viene disegnata**, quindi niente braccia o pancia che bucano il tessuto.
- Senza un capo selezionato restano dei pantaloncini neutri, più una canotta per il corpo femminile.

### Foto dei capi
`src/lib/avatar/garment-photo.ts` lavora così:
1. stima il colore dello sfondo dai bordi;
2. scontorna il capo con un flood-fill che regge sfumature e ombre leggere;
3. elimina i buchi interni (per esempio dentro la gruccia) e i granelli;
4. ritaglia sul capo;
5. ricostruisce i bordi senza aloni.

Ogni foto viene elaborata una volta sola: la cache è basata sul percorso, perché gli URL firmati cambiano.

### Visualizzatore
`src/app/components/fitday-avatar.tsx` usa React Three Fiber.
- **Luce:** da studio, generata in locale, senza file HDR da scaricare. Tone mapping "Neutral", così i colori dei capi restano fedeli.
- **Ombre:** ombra portata dalla luce principale e ombra di contatto a terra.
- **Comandi:** figura intera, primo piano del viso, rotazione automatica, foto (scarica un JPG). Funzionano con mouse, touch e tastiera.
- **Caricamento:** three.js e i dati del corpo arrivano solo quando l'avatar serve (caricamento differito). Senza WebGL resta uno spazio vuoto e il resto della pagina funziona.

---

## 3. Dove si vede

| Pagina | Cosa cambia |
|---|---|
| **Il mio avatar** (`/avatar`) | Nuovo pannello "Il tuo aspetto" con Corpo, Capelli e Viso (richiudibile). Nuovo visualizzatore. Nuovo slot facoltativo **Calze**: per salvare il look restano obbligatori sopra, sotto e scarpe. Nuova card **Foto realistica**. |
| **Home** (sezione "Look di oggi") | L'avatar dell'utente indossa i capi del look di oggi, con le foto. |
| **Outfit** | L'avatar dell'utente indossa il look del giorno, con le foto. |

**Il modello GLB personale (Avaturn) resta supportato.** Chi lo ha caricato continua a vedere il vecchio visualizzatore. Il pannello mostra solo i comandi che hanno senso per il GLB (pelle, capelli, altezza, peso) e spiega che basta eliminarlo per passare all'avatar configurabile.

---

## 4. File

### Nuovi
| File | Ruolo |
|---|---|
| `public/avatar/fitday-human.dat` | Corpo parametrico compresso (CC0) |
| `public/avatar/LICENSE.txt` | Provenienza e licenza dei dati |
| `scripts/avatar/build_human.py` | Rigenera il file dai dati MakeHuman (istruzioni in testa al file) |
| `src/lib/avatar/human-data.ts` | Scarica e decodifica i dati (una volta per sessione) |
| `src/lib/avatar/human-avatar.ts` | Motore dell'avatar: morph, posa, capelli, barba, capi, scarpe |
| `src/lib/avatar/garment-photo.ts` | Scontorno ed elaborazione delle foto dei capi |
| `src/lib/avatar/procedural-textures.ts` | Trama dei tessuti, ciocche dei capelli, iride (generate al volo) |
| `src/lib/avatar/wear.ts` | Dai capi del guardaroba all'outfit da indossare |
| `src/app/components/fitday-avatar.tsx` / `.css` / `-lazy.tsx` | Visualizzatore 3D, stile, caricamento differito con protezione WebGL |
| `src/app/api/avatar/render/route.ts` | API "foto realistica" (facoltativa) |
| `docs/avatar-report/*.jpg` | Immagini di questo report |

### Modificati
| File | Modifica |
|---|---|
| `src/lib/avatar-config.ts` | Nuovo schema v2 (sesso, cm, kg, viso, capelli, occhi, barba). **Converte da solo le configurazioni vecchie.** |
| `src/app/avatar/appearance-panel.tsx` | Pannello di configurazione nuovo |
| `src/app/avatar/page.tsx` | Nuovo visualizzatore, slot calze, card foto realistica |
| `src/app/avatar/avatar-page.css` | Stili di chip, gruppi e card AI; avatar "sticky" su desktop |
| `src/app/components/avatar-viewer.tsx` | Adattato allo schema v2 (solo per il GLB personale) |
| `src/app/components/dashboard-client.tsx`, `outfits-client.tsx` | Usano il nuovo avatar con le foto |
| `src/lib/i18n.tsx` | Testi nuovi in IT, DE ed EN (nessun testo esistente modificato) |
| `src/proxy.ts` | Il file `.dat` non passa dal middleware di sessione |
| `next.config.ts` | Cache lunga per il file del corpo (l'URL ha la versione `?v=1`) |
| `.env.example` | Aggiunte `AI_IMAGE_MODEL` e `AVATAR_PHOTO_DAILY_LIMIT` (commentate). Il resto è lasciato come lo avevi modificato tu. |

Non toccati: database, API dei capi e degli outfit, autenticazione, pagamenti. `public/model.glb` resta, perché serve al GLB personale.

---

## 5. Verifiche fatte

| Verifica | Esito |
|---|---|
| TypeScript (`tsc --noEmit`) | ✅ 0 errori |
| ESLint su tutto il progetto | ✅ 0 problemi |
| Build di produzione (`next build`) | ✅ riuscita, 22 pagine, nuova route `/api/avatar/render` |
| Render 3D automatici, oltre 60 combinazioni (uomo/donna, viste fronte/retro/lato/¾, tutti i capi di Test1) | ✅ niente buchi né compenetrazioni dopo le correzioni |
| Scontorno delle 23 foto di Test1 | ✅ sfondo rimosso, compresi gruccia e granelli JPEG |
| Sanificazione della configurazione: valori vecchi, valori assurdi, testo/HTML nei campi, `__proto__`, null | ✅ sempre una configurazione valida e limitata |
| Configurazione reale di Test1 (vecchio formato: altezza ×1,05, corporatura ×1,04) | ✅ convertita in 187 cm e 88 kg, pelle e capelli mantenuti |
| Tabella `avatar_profiles` | ✅ `config` è `jsonb` senza vincoli, quindi il nuovo schema si salva senza migrazioni |
| Prestazioni del motore | ✅ circa 30 ms per aggiornare corpo e capi (CPU a 2 core, senza GPU) |

### Prova da utente (app vera in produzione, desktop 1440×900 e iPhone 390×844)
È stata l'app compilata, cliccata come farebbe una persona, con i 23 capi veri di Test1 e le loro foto. Dati e accesso sono stati simulati, perché da qui Supabase non è raggiungibile.

| Passo | Esito |
|---|---|
| Apertura di `/avatar` | ✅ pannello in 0,6 s, avatar pronto in circa 3 s (con rendering software, quindi su un PC normale è più veloce) |
| Indossare t-shirt, jeans e sneakers dalle miniature | ✅ capi con le foto, aggiornamento immediato |
| Passaggio a Donna, 172 cm, 64 kg, cambio dei capi | ✅ |
| Viso: forma "Tondo", capelli "Medi" biondi, primo piano | ✅ |
| Salvataggio automatico della configurazione | ✅ 5 salvataggi raggruppati (non uno per ogni movimento dello slider), JSON valido |
| "Crea foto realistica" senza chiave AI | ✅ messaggio chiaro "non è attiva su questo server". La richiesta parte con la vista 3D in JPEG e gli ID dei capi. |
| "Salva come look di oggi" | ✅ salvati sopra, sotto e scarpe |
| Ricarica della pagina | ✅ la configurazione salvata torna uguale |
| Home e Outfit | ✅ avatar personale con il look del giorno |
| Mobile | ✅ niente scroll orizzontale, barra comandi a sole icone, nessun errore in console |
| Errori in console | Solo quelli attesi nel test: la 503 simulata dell'AI e lo script di Vercel Analytics, che esiste solo su Vercel |

---

## 6. Foto realistica con l'AI (facoltativa)

**Come funziona:** `POST /api/avatar/render` riceve la vista 3D (JPEG, massimo 4 MB) e da 1 a 5 ID di capi. Il server controlla che i capi siano dell'utente e scarica le loro foto **dal bucket privato** (mai da URL mandati dal client). Poi le manda a un modello di immagini via **Vercel AI Gateway**: per default `google/gemini-2.5-flash-image`. Il risultato è un PNG che si può scaricare.

**Per attivarla:**
1. aggiungi `AI_GATEWAY_API_KEY` su Vercel (e in `.env.local` in locale): è la stessa chiave usata per i look con l'AI;
2. facoltativo: `AI_IMAGE_MODEL` per cambiare modello, `AVATAR_PHOTO_DAILY_LIMIT` per il limite giornaliero (default 20 per utente).

**Sicurezza:** serve il login e i capi devono appartenere all'utente. Dimensioni e formati sono limitati, c'è un limite giornaliero per utente e un timeout di 55 s. Gli errori sono generici, senza dettagli interni. La richiesta passa anche dai controlli già esistenti del proxy (origine e dimensione).

**Da sapere:**
- Ogni immagine ha un costo sull'AI Gateway.
- Il limite giornaliero è in memoria, quindi vale per singola istanza del server. Se la funzione andrà in produzione per tutti, conviene una piccola tabella di conteggio.
- La vista 3D e le foto dei capi vengono mandate al fornitore del modello: va scritto nell'informativa privacy.

---

## 7. Limiti noti e prossimi passi

| Tema | Stato |
|---|---|
| Realismo 3D | È un avatar 3D credibile, da configuratore, non una foto: la pelle è uniforme, senza pori. Per il fotorealismo c'è la foto AI. |
| Proiezione delle foto | La foto stesa è proiettata di fronte. Pieghe vere e taglio del capo non sono simulati: l'avatar resta un'anteprima indicativa, come già dice il testo della pagina. |
| Cappuccio delle felpe | Non ancora modellato: la felpa è una maglia a manica lunga più spessa. |
| Capelli lunghi | Il telo è liscio e uniforme; trecce, coda e frangia non ci sono ancora. |
| Accessori (categoria "other") | Cappellini e simili non si indossano ancora: il cappellino è il prossimo candidato facile. |
| Su mobile | Il pannello di configurazione viene prima del guardaroba: valutare se invertire l'ordine o usare delle schede. |
| `src/features/avatar` | È ancora codice non usato da nessuna parte (lo era già prima). |
| Cache del file del corpo | La cache lunga vale su Vercel; in `next start` locale Next usa `max-age=0` con ETag, quindi le ricariche restano leggere. |

---

## 8. Cosa fare adesso

1. **Avvia l'app** (`npm run dev`), entra con Test1 e apri **Il mio avatar**. Non serve installare nulla di nuovo: le dipendenze sono quelle di prima.
2. Prova a cambiare corpo, viso e capelli e a vestire l'avatar. Se qualcosa non ti torna, mandami uno screenshot.
3. Quando sei soddisfatto, il commit lo fai tu: io non ho fatto commit, come richiesto.
4. Facoltativo: aggiungi `AI_GATEWAY_API_KEY` per provare la foto realistica.
5. Per tornare indietro: estrai `backup-prima-avatar-2026-12-11.zip` nella cartella del progetto ed elimina i file nuovi elencati al §4.
