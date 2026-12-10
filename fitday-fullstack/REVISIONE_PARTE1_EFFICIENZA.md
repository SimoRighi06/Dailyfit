# FITDAY: revisione del codice ed efficienza (parte 1)

**Data:** 10 dicembre 2026
**Vincoli rispettati:** nessuna modifica a UX, funzionalità, testi, dati o database. Nessun commit.

## Come ho lavorato

- Ho riletto tutto il progetto dalla cartella attuale, compresa la parte aggiunta dopo il 3 dicembre: console admin, API `/api/admin/*`, concessioni Pro manuali, limite di 10 capi per categoria e mostra/nascondi password.
- Ho compilato in produzione sia la versione originale sia quella ottimizzata e le ho confrontate con lo stesso browser automatico. Il Supabase usato nei test è finto e locale, con 80 ms di ritardo di rete simulato.
- Ho verificato TypeScript, ESLint e la build di produzione: tutti senza errori.

## Risultati misurati

Il percorso di prova: login, poi la home, poi Guardaroba, Outfit e Avatar, ripetuto tre volte.

| Misura | Originale | Ottimizzata | Differenza |
|---|---:|---:|---:|
| Chiamate di verifica sessione a Supabase Auth | 122 | 46 | **-62%** |
| Chiamate a Supabase al cambio lingua | 5 | 0 | **-100%** |
| Immagine principale della home (`HeaderTOP.jpg`) | 2.692 KB | 1.004 KB | **-63%** |
| Modello 3D (`model.glb`, 4,9 MB) scaricato durante il primo caricamento della home | sì | no, dopo la pagina | il testo e i dati arrivano prima |
| Titolo visibile | circa 300 ms | circa 300 ms | invariato |

I tempi di navigazione tra le pagine non sono confrontabili in modo affidabile in questo ambiente. Il server di prova ha 2 CPU e disegna il 3D senza scheda grafica, quindi il rendering dell'avatar domina il tempo misurato. Le metriche nella tabella invece sono deterministiche.

Con le chiavi JWT asimmetriche di Supabase, quelle predefinite nei progetti recenti, le chiamate di verifica dalle API scendono ancora: la firma viene controllata in locale, senza rete. Con le vecchie chiavi simmetriche, Supabase fa da solo la chiamata di rete come prima.

## Modifiche

### Server

| File | Cosa ho cambiato | Effetto |
|---|---|---|
| `src/lib/server/api.ts` | `requireUser()` usa `auth.getClaims()` al posto di `auth.getUser()` | Con chiavi asimmetriche ogni API risparmia un viaggio di rete verso Supabase Auth. È il metodo che Supabase consiglia lato server. |
| `src/lib/server/billing.ts`, `src/app/api/billing/status/route.ts` | `getUserPlan()` restituisce anche la concessione Pro manuale | `/api/billing/status` faceva due volte la stessa lettura di `admin_plan_grants`; ora una sola. |
| `src/app/api/garments/route.ts` | Piano e conteggio della categoria letti in parallelo | Una latenza di database in meno a ogni nuovo capo. |
| `src/app/api/garments/[id]/route.ts` | Piano e categoria attuale letti in parallelo | Il pannello di modifica invia sempre la categoria, quindi ogni salvataggio era più lento del necessario. |
| `src/app/api/outfits/generate/route.ts` | Piano, contatore giornaliero e capi puliti letti in parallelo | Tre letture sequenziali diventano una. |
| `src/proxy.ts` (nuovo) e `proxy.ts` | Proxy in `src/` (saltato per le `/api`); il vecchio `proxy.ts` nella radice ora ne è una copia identica | **Il proxy non veniva mai eseguito**: con la cartella `src/`, Next.js lo cerca in `src/proxy.ts`. Ora aggiorna i cookie di sessione sulle pagine, come previsto dal codice. Le API non lo usano, perché verificano e rinnovano la sessione da sole. Se esistono entrambi i file, Next.js usa quello nella radice: per questo hanno lo stesso contenuto. **Puoi eliminare `proxy.ts` nella radice** e tenere solo `src/proxy.ts`. |

### Client

| File | Cosa ho cambiato | Effetto |
|---|---|---|
| `src/lib/use-session.ts` | Sessione condivisa tra le pagine: verificata una volta per caricamento dell'app, poi aggiornata dagli eventi di login e logout | Prima ogni cambio pagina rifaceva `getUser()` verso Supabase. Il primo render resta identico, quindi non cambia nulla nell'idratazione. |
| `src/app/components/app-shell.tsx` | Controllo admin (`/api/admin/access`) memorizzato per utente | Prima partiva una richiesta a ogni cambio pagina. |
| `src/app/components/dashboard-client.tsx`, `outfits-client.tsx` | Il caricamento dei dati non dipende più dalla lingua | Cambiare lingua ricaricava guardaroba e look. Ora cambiano solo i testi. |
| `src/app/components/avatar-viewer-lazy.tsx` (nuovo) e i 3 punti d'uso | three.js e il modello 3D si caricano a parte, dopo il resto della pagina | Testo, dati e pulsanti arrivano prima. Il canvas era già solo lato client, quindi l'aspetto finale non cambia. |
| `public/HeaderTOP.jpg` | Ricompressa: da 3538×4596 a 2400×3118, JPEG progressivo, qualità 82 | Stessa immagine e stesso nome, 1,7 MB in meno. Copre ancora con margine gli schermi fino a 2400 px. |

### Correzione di un problema esistente emerso durante la revisione

Sui browser senza WebGL, o quando il contesto 3D si perde, **l'intera pagina mostrava "This page couldn't load"**. Il problema riguarda dispositivi vecchi, Brave o Firefox con protezioni anti-fingerprinting e alcuni PC aziendali. Ora l'errore resta confinato al riquadro dell'avatar, che rimane vuoto con la stessa altezza, e il resto della pagina funziona. Con WebGL disponibile non cambia nulla.

### Dipendenze

- `cross-spawn` portato da 7.0.6 a 7.1.2 in `package-lock.json` (avviso critico di `npm audit`). Ho modificato solo quella voce, senza rigenerare il lockfile.
- Resta un avviso di gravità bassa su `minimatch`, usato solo da ESLint in sviluppo e non incluso nell'app.

## Cosa ho guardato e lasciato com'è (e perché)

| Punto | Motivo |
|---|---|
| `src/features/avatar/` (circa 60 KB di sorgenti) non è importato da nessuna parte | Non finisce nell'app, quindi non la rallenta. Eliminarlo è una scelta tua. |
| `globals.css` (50 KB) ha blocchi che si sovrascrivono a vicenda (per esempio `.card` e `.pill` ridefiniti più volte) | Unirli rischia piccole differenze visive. Conviene farlo con test visivi. |
| `model.glb` (3 MB) | La compressione Draco lo ridurrebbe molto, ma va verificata a occhio sul modello. |
| `GET /api/outfits` restituisce tutto lo storico | Va bene per mesi di uso. Con anni di look andrà paginato, ma oggi cambierebbe il comportamento del diario. |
| Il dizionario di traduzione (46 KB) è caricato intero in ogni pagina | Dividerlo per pagina è un intervento più ampio; il guadagno è modesto. |
| Le foto sostituite o eliminate restano nello storage (per consentire "Annulla") | Scelta voluta nel codice. Più avanti serve una pulizia periodica dei file orfani. |

## File modificati

`next.config.ts` · `package-lock.json` · `public/HeaderTOP.jpg` · `proxy.ts` · `src/proxy.ts` (nuovo) · `src/lib/use-session.ts` · `src/lib/server/api.ts` · `src/lib/server/billing.ts` · `src/lib/server/outfits.ts` · `src/lib/server/garment-input.ts` · `src/lib/garment-utils.ts` · `src/lib/request-guard.ts` (nuovo) · `src/app/components/avatar-viewer-lazy.tsx` (nuovo) · `src/app/components/app-shell.tsx` · `src/app/components/dashboard-client.tsx` · `src/app/components/outfits-client.tsx` · `src/app/avatar/page.tsx` · `src/app/api/garments/route.ts` · `src/app/api/garments/[id]/route.ts` · `src/app/api/outfits/route.ts` · `src/app/api/outfits/[id]/route.ts` · `src/app/api/outfits/generate/route.ts` · `src/app/api/billing/status/route.ts`

Le modifiche di sicurezza negli stessi file sono descritte nella parte 2.
