# FITDAY: prova da utente esterno e revisione finale (parte 3)

**Data:** 10 dicembre 2026
**Versione provata:** quella con le modifiche delle parti 1 e 2, compilata in produzione (`next build` + `next start`).
**Dispositivi simulati:** desktop 1440×900 e mobile 390×844 (touch, schermo retina). Supabase finto con 60 ms di latenza simulata.

## Percorso provato

Ho seguito il percorso di un nuovo utente: arriva da anonimo, accede, aggiunge i primi capi, genera il look, visita tutte le sezioni, cambia lingua ed esce.

| Passaggio | Desktop | Mobile | Note |
|---|:---:|:---:|---|
| Home da anonimo, titolo visibile | ✅ 491 ms | ✅ 453 ms | |
| Guardaroba da anonimo: invito ad accedere | ✅ | ✅ | Nessuna chiamata API fallita |
| Mostra/nascondi password | ✅ | ✅ | |
| Login con `?next=//evil.example/…` resta su FITDAY | ✅ 352 ms | ✅ 371 ms | Nessun redirect verso siti esterni |
| Guardaroba caricato | ✅ 529 ms | ✅ 619 ms | |
| Aggiunta di 3 capi, uno con foto | ✅ | ✅ | |
| Capo chiamato `<img src=x onerror=alert('xss')>` | ✅ | ✅ | Mostrato come testo nel guardaroba, nella home e negli outfit. Nessun codice eseguito |
| Dettaglio capo apri/chiudi (Esc) | ✅ | ✅ | |
| Generazione del look | ✅ | ✅ | Messaggio "Look aggiornato! Scelto con regole…" |
| Seconda generazione (limite gratuito 1/giorno) | ✅ bloccata | ✅ bloccata | Messaggio esistente "Hai raggiunto il limite…" |
| Pagine Outfit, Avatar e Pro | ✅ 0,9–1,8 s | ✅ 0,9–1,9 s | Il tempo più alto è dell'avatar 3D |
| Cambio lingua in inglese | ✅ | ✅ | Nessun ricaricamento dei dati |
| Scroll orizzontale indesiderato | ✅ 0 px | ✅ 0 px | |
| Logout e accesso ai dati dopo il logout | ✅ | ✅ | Torna al login; Guardaroba mostra di nuovo l'invito |
| Errori JavaScript | ⚠️ | ⚠️ | Solo il caricamento di file 3D da CDN esterne, bloccate nel mio ambiente (vedi sotto) |

I tempi includono la latenza simulata di Supabase. In produzione dipendono soprattutto dalla distanza tra il server Vercel e Supabase: conviene che siano nella stessa regione.

## Velocità

- **API**, misurate una per una (originale → nuova): guardaroba 129 → 133 ms, look di oggi 195 → 194 ms, **generazione 580 → 522 ms**, storico 132 → 135 ms, stato del piano 138 → 131 ms. Le differenze piccole rientrano nel rumore di misura. La generazione migliora per le letture in parallelo, anche con un passaggio in più per bloccare le richieste simultanee.
- **Home:** l'immagine di sfondo passa da 2,7 MB a 1 MB. Il modello 3D (4,9 MB) non rallenta più l'arrivo di testo e dati.
- **Navigazione:** il 62% di verifiche di sessione in meno verso Supabase Auth. Il cambio lingua non fa più nessuna chiamata.
- Nel browser di prova la generazione appare in circa 4 s, ma 3,5 s sono il ridisegno dell'avatar 3D senza scheda grafica. Su un telefono o PC reale è molto più rapido, e l'originale si comporta allo stesso modo.

## UX

- **L'aspetto è invariato.** Ho rifatto lo stesso percorso sulla versione originale e confrontato le 12 schermate pixel per pixel. Guardaroba, Avatar, Pro e le schermate mobile coincidono, con differenze tra 0% e 0,4% dovute al ticker animato in alto. La home dopo la generazione su desktop risultava scrollata in modo diverso. Ho verificato con una misura dedicata della posizione di scroll: nessuna delle due versioni scorre da sola, era un effetto del test. Nessun testo è stato modificato.
- Un caso da tenere presente: se lo stesso IP supera il limite di richieste, la home resta in caricamento con il messaggio esistente "Accedi per caricare il tuo guardaroba", e lo stesso succede nell'originale con qualsiasi errore. Il limite però è alto (1.200 letture al minuto per IP) e su Vercel ogni utente ha il proprio IP.
- **Miglioramento senza cambi visivi:** sui browser senza WebGL l'app prima mostrava "This page couldn't load" su Home, Outfit e Avatar. Ora resta vuoto solo il riquadro 3D.
- **Osservazioni che non ho toccato, perché cambierebbero l'interfaccia:**
  - Su mobile, nelle pagine Avatar e Outfit i pulsanti in alto vanno a capo su due righe e "ESCI" finisce da solo sulla seconda.
  - La barra di navigazione in basso copre l'ultima porzione dei contenuti finché non si scorre.
  - Il messaggio che segue la generazione resta nell'hero anche dopo aver scorso la pagina.

## Sicurezza vista dall'utente

- Il redirect dopo il login accetta solo percorsi interni.
- I contenuti inseriti dagli utenti non vengono mai interpretati come codice.
- Dopo il logout nessuna pagina mostra dati e nessuna API risponde.
- **Da sapere:** il visualizzatore 3D scarica file da siti esterni a ogni apertura: l'illuminazione da `raw.githack.com` (preset `Environment` di drei) e un modello di riserva da `cdn.jsdelivr.net`. Comporta tre cose:
  1. se quei servizi sono lenti o non raggiungibili, l'avatar resta senza luci o mostra "MODELLO NON RAGGIUNGIBILE";
  2. l'indirizzo IP degli utenti viene inviato a terzi, cosa da citare nell'informativa privacy (GDPR);
  3. impedisce una CSP rigida.

  **Consiglio:** copiare quei file in `public/` e caricarli da lì.

## Revisione finale del mio lavoro

- TypeScript, ESLint e la build di produzione sono senza errori. La build ora registra il proxy (`ƒ Proxy (Middleware)`).
- I 69 test di sicurezza passano tutti; ho ripetuto l'intera batteria dopo l'ultima modifica (i nuovi limiti di frequenza).
- Ho riletto tutto il diff, con attenzione ai casi limite:
  - **"Annulla" dopo l'eliminazione di un capo:** funziona anche quando la categoria è piena (testato).
  - **Doppio clic su "Annulla":** sovrascrive lo stesso capo, come prima.
  - **Prima generazione con capi mancanti:** non consuma il limite (testato).
  - **Errore del database a metà generazione:** la generazione risulta comunque consumata. Prima no, ma è il prezzo per bloccare le richieste simultanee.
  - **Logout da un altro dispositivo:** con `getClaims()` un token già emesso resta valido fino alla scadenza naturale (al massimo 1 ora). Vale lo stesso per la RLS del database, quindi non cambia nulla in pratica.
  - **Header `Content-Security-Policy`:** limita solo incorporamento in altri siti, plugin, `<base>` e destinazione dei form. Stripe e Supabase non ne sono toccati.
- **Prima del deploy su Vercel:** verifica che il dominio personalizzato arrivi con l'header `x-forwarded-host` corretto. Su Vercel è così di default, e serve al controllo d'origine delle scritture. Un deploy di anteprima è sufficiente per controllarlo.

## Cosa non ho potuto provare

- Il tuo vero progetto Supabase (RLS reale, email di conferma e recupero, storage reale), Stripe e l'AI Gateway: i test usano servizi finti.
- Le foto nel mio Supabase finto non hanno un'anteprima reale: ho verificato che l'immagine venga inserita nella card, non che il file si veda.
- Dispositivi fisici e Safari su iOS: ho usato Chromium con dimensioni e touch da telefono.

## Prossimi passi consigliati

1. Avvia `npm run dev` e ripeti il percorso qui sopra con un account di test vero, compresa una foto reale.
2. Fai un deploy di anteprima su Vercel e controlla login, aggiunta capi e generazione.
3. Segui le raccomandazioni R1–R3 del report della parte 2 (firewall Vercel, SQL proposto, impostazioni di Supabase Auth).
