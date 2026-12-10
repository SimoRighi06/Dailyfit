# FITDAY: test di sicurezza e robustezza (parte 2)

**Data:** 10 dicembre 2026
**Obiettivo:** valutare l'app in vista dell'uscita dalla beta.

## Come ho testato

- Ho eseguito **69 test d'attacco automatici** sulla versione originale e su quella corretta, entrambe compilate in produzione e avviate in locale.
- Il database era un Supabase finto e locale, con le stesse regole di accesso (RLS) e gli stessi limiti di storage scritti nelle tue migrazioni. Gli utenti di prova erano tre: Alice, Bob e un admin.
- **Nessun test è stato fatto contro i tuoi server reali**: niente traffico verso Supabase o Vercel e nessun DDoS su sistemi online. Le prove di carico sono state fatte solo sul server locale.
- Categorie coperte: autenticazione, accesso ai dati di altri utenti (IDOR), injection SQL/PostgREST/HTML/CSS, upload di file, limiti del piano, CSRF, DoS (corpi enormi, raffiche di richieste), console admin, webhook Stripe, header HTTP, validazione ed esposizione di file.

## Risultato complessivo

| Area | Test | Originale | Corretta |
|---|---:|---:|---:|
| Autenticazione | 8 | 8 ✅ | 8 ✅ |
| Dati di altri utenti (IDOR) | 7 | 7 ✅ | 7 ✅ |
| Console admin | 9 | 9 ✅ | 9 ✅ |
| Injection | 8 | 4 ❌ | 8 ✅ |
| Upload file | 7 | 5 ❌ | 7 ✅ |
| Limiti del piano | 7 | 4 ❌ | 7 ✅ |
| DoS | 5 | 3 ❌ | 5 ✅ |
| CSRF | 2 | 1 ❌ | 2 ✅ |
| Header HTTP | 3 | 1 ❌ | 3 ✅ |
| Validazione ed errori | 10 | 8 ❌ | 10 ✅ |
| Pagamenti ed esposizione di file | 3 | 3 ✅ | 3 ✅ |
| **Totale** | **69** | **53** | **69** |

**La base era già solida sui punti critici.** Nessun utente può leggere, modificare o cancellare i dati di un altro, nemmeno con id manipolati. Un token falsificato viene rifiutato, la console admin respinge chi non è admin, il webhook Stripe senza firma viene rifiutato e gli errori non espongono dettagli interni. I problemi trovati riguardano limiti aggirabili, validazione dell'input e protezioni di contorno.

## Vulnerabilità trovate

Gravità: 🔴 alta · 🟠 media · 🟡 bassa

| # | Gravità | Area | Problema trovato | Come l'ho verificato | Stato | Correzione |
|---|---|---|---|---|---|---|
| 1 | 🔴 | Limiti / business | **Limite di 10 capi per categoria aggirabile**: un `id` inventato nel `POST /api/garments` veniva trattato come "ripristino" e saltava il controllo | 11ª maglietta salvata con un UUID casuale | ✅ Corretto | Il limite vale sempre. Per un ripristino si contano gli altri capi della categoria, così "Annulla" dopo un'eliminazione continua a funzionare (testato). |
| 2 | 🔴 | Limiti / costi AI | **Limite di generazioni superabile con richieste parallele**: piano gratuito a 1 al giorno, ottenute 6-8 generazioni su 20 richieste simultanee. Con il piano Pro e l'AI attiva significa costi moltiplicati | 20 `POST /api/outfits/generate` in parallelo | ✅ Corretto | La generazione viene prenotata prima del lavoro e conta la sua posizione nella giornata: ora ne passa esattamente 1. Se mancano capi la generazione non viene consumata, come prima. |
| 3 | 🔴 | Infrastruttura | **`proxy.ts` mai eseguito**: con la cartella `src/` Next.js lo cerca in `src/proxy.ts`. Ogni protezione messa lì era inattiva, compreso l'aggiornamento dei cookie di sessione | Build: `middleware-manifest` vuoto | ✅ Corretto | Creato `src/proxy.ts`; quello nella radice è ora una copia identica, perché con entrambi i file Next.js usa quello nella radice. La build lo registra come `ƒ Proxy`; provato in tutte e due le configurazioni. Puoi eliminare quello nella radice. |
| 4 | 🟠 | Upload | **File HTML accettato come foto**: il tipo veniva preso da quanto dichiarato dal browser | HTML con `<script>` caricato come `image/png` → 200 | ✅ Corretto | Si controlla la firma reale del file (byte iniziali di JPEG, PNG o WebP). Il messaggio d'errore è quello esistente. |
| 5 | 🟠 | Injection CSS | **`color_hex` accettava qualsiasi testo**, che finisce negli stili inline. Esempio: `url(https://…)` fa partire richieste verso un sito esterno quando la pagina viene vista, anche dalla console admin | Valore `red;background:url(https://evil.example/x)` salvato | ✅ Corretto | Il server accetta solo `#rrggbb`; un valore non valido diventa vuoto, come un campo non compilato. Anche il client usa solo esadecimali validi, quindi i dati vecchi sono innocui. |
| 6 | 🟠 | Storage | **`image_path` con `../`** accettato nel ripristino (`<tuo-id>/../<id-altro>/foto.jpg`) | Percorso salvato nel database | ✅ Corretto | Solo percorsi nel formato generato dal server: `<tuo-id>/<uuid>.jpg/png/webp`. |
| 7 | 🟠 | CSRF | Scritture accettate da qualsiasi origine. Oggi le proteggono i cookie `SameSite=Lax`, ma senza un secondo livello | `POST` con `Origin: https://evil.example` → 200 | ✅ Corretto | Il proxy rifiuta (403) le scritture `/api` che arrivano da un'altra origine. Il webhook Stripe è escluso. |
| 8 | 🟠 | DoS | **Nessun limite alla dimensione del corpo**: JSON da 5 MB letto per intero | Corpo da 5 MB e da 2 MB → letti | ✅ Corretto | 413 oltre il massimo per route: 64 KB in generale, 6 MB per i capi con foto, 16 MB per l'avatar. I JSON dei capi sono limitati a 32 KB. |
| 9 | 🟠 | DoS | **Nessun limite di frequenza** | 1.300 richieste/minuto e 400 inserimenti/minuto dallo stesso IP, tutti accettati | ✅ Corretto (parziale) | Limite per IP: 1.200 letture e 300 scritture al minuto, poi 429. Il margine è ampio perché dietro scuole, uffici e reti mobili molti utenti condividono lo stesso IP. È in memoria, quindi vale per singola istanza. Per attacchi distribuiti vedi la raccomandazione R1. |
| 10 | 🟡 | Header | Mancavano gli header di sicurezza e le API potevano finire in cache | Nessun `X-Frame-Options`, `nosniff` o `Cache-Control` | ✅ Corretto | Aggiunti `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS e una CSP che vieta l'incorporamento in altri siti. Le `/api` sono `no-store`. |
| 11 | 🟡 | Errori | Id malformati, JSON rotto e date impossibili (`2026-02-31`) causavano errori 500 | 6 payload SQL nel percorso → 500 | ✅ Corretto | Validazione di UUID, JSON e date prima della query: ora rispondono 400 o 404 con i messaggi esistenti. Nessun dettaglio interno trapelava già prima. |
| 12 | 🟡 | Injection PostgREST | `garment_ids` non validati finivano nel filtro `in.(…)` | `'x"),user_id.neq.(x'` → 500 | ✅ Corretto | Solo UUID validi; il filtro non è più raggiungibile con testo arbitrario. |
| 13 | 🟡 | Dipendenze | `cross-spawn` con vulnerabilità critica (avviso di `npm audit`) | `npm audit` | ✅ Corretto | Aggiornato a 7.1.2. Resta un avviso basso su `minimatch`, solo strumento di sviluppo. |
| 14 | 🔴 | Database | **Le regole commerciali valgono solo nelle API.** La chiave publishable è pubblica: un utente loggato può scrivere direttamente nelle tabelle con il proprio token e aggirare il limite per categoria, il controllo di `color_hex` e così via. La RLS lo limita ai propri dati | Analisi delle policy: `garments_insert_own` permette l'inserimento diretto | ⚠️ **Da fare** (DB) | Non ho toccato il database. Ho preparato `supabase/proposte/20261210_hardening_PROPOSTA.sql` (trigger sul limite e vincoli `NOT VALID`), fuori da `migrations` così non si applica da solo. Va provato su un branch di Supabase. |

## Test superati già prima

- Tutte le API senza sessione rispondono 401, e un JWT con firma falsa viene rifiutato.
- Bob non può leggere, modificare, eliminare, "ripristinare" sopra né usare in un look i capi e i look di Alice; lo storico mostra solo i suoi.
- `user_id` passato nel corpo o nella query viene ignorato.
- Nomi con `<script>` o SQL vengono salvati come semplice testo; React li mostra come testo (verificato nel browser nella parte 3).
- La console admin dà 403 a ogni utente normale su tutte le route, e la pagina `/admin` reindirizza.
- Il webhook Stripe senza firma viene rifiutato; `.env.local` non è raggiungibile, nemmeno con path traversal.
- Gli upload SVG, quelli oltre 5 MB e i file avatar non GLB vengono rifiutati.

## Raccomandazioni prima dell'uscita dalla beta

| # | Priorità | Cosa fare | Dove |
|---|---|---|---|
| R1 | Alta | Attivare il **rate limiting del firewall Vercel** sulle `/api/*` (per esempio 300 richieste/minuto per IP) e la protezione DDoS. Il limite in memoria che ho aggiunto non basta contro attacchi distribuiti su più istanze | Vercel → Firewall |
| R2 | Alta | Provare e applicare `supabase/proposte/20261210_hardening_PROPOSTA.sql` (problema 14) | Supabase, prima su un branch |
| R3 | Alta | In Supabase Auth: lunghezza minima password 8 lato server, **protezione da password compromesse**, CAPTCHA (Turnstile o hCaptcha) su registrazione, login e recupero password, rate limit delle email | Supabase → Authentication |
| R4 | Media | Verificare in **Supabase → Security Advisor** che non ci siano tabelle senza RLS o funzioni con `search_path` mutabile | Supabase |
| R5 | Media | Usare le **chiavi JWT asimmetriche** (Signing Keys): `getClaims()` verifica i token senza chiamare la rete, più veloce e senza dipendere da Auth a ogni richiesta | Supabase → JWT Keys |
| R6 | Media | `ADMIN_EMAILS` solo con indirizzi verificati, e **MFA** per gli account admin | Vercel env + Supabase Auth |
| R7 | Media | Monitoraggio errori (Sentry o log di Vercel) e allarme sui 429 e 5xx | — |
| R8 | Media | Backup automatici del database (PITR sul piano Pro di Supabase) e una prova di ripristino | Supabase |
| R9 | Bassa | Pulizia periodica delle foto e dei modelli orfani nello storage (oggi restano per consentire "Annulla") | Cron o Edge Function |
| R10 | Bassa | Una CSP completa (script e connessioni) in modalità *report-only*, per vedere cosa bloccherebbe prima di renderla attiva | `next.config.ts` |

## Note sui limiti di questo test

- La RLS emulata nel finto Supabase riproduce le policy delle migrazioni, ma non è il tuo database: conviene ripetere i test IDOR su un progetto Supabase di prova.
- Il limite di frequenza usa l'IP letto da `x-forwarded-for`. Su Vercel è impostato dalla piattaforma e affidabile; su un server proprio senza un proxy davanti si può falsificare.
- Il test di carico è stato fatto solo in locale. Un vero test di carico va fatto contro un ambiente di staging, mai in produzione senza preavviso.

## File toccati per la sicurezza

`proxy.ts` · `src/proxy.ts` (nuovo) · `src/lib/request-guard.ts` (nuovo) · `next.config.ts` · `src/lib/server/api.ts` · `src/lib/server/garment-input.ts` · `src/lib/server/outfits.ts` · `src/lib/garment-utils.ts` · `src/app/api/garments/route.ts` · `src/app/api/garments/[id]/route.ts` · `src/app/api/outfits/route.ts` · `src/app/api/outfits/[id]/route.ts` · `src/app/api/outfits/generate/route.ts` · `package-lock.json` · `supabase/proposte/20261210_hardening_PROPOSTA.sql` (nuovo, non applicato)
