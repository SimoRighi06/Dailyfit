# FITDAY

FITDAY è un’app web per gestire un guardaroba digitale, tenere traccia del bucato e comporre look giornalieri. L’interfaccia è in italiano, con supporto per inglese e tedesco.

## Stack

- **Next.js 16** con App Router e Route Handlers
- **React 19** e **TypeScript** in modalità strict
- **Supabase** per autenticazione, PostgreSQL e storage
- **Zod** per validare i payload
- **Vercel AI SDK** per la selezione opzionale degli outfit
- **Three.js**, React Three Fiber e Drei per l’avatar 3D
- **Tailwind CSS 4** e CSS del progetto per gli stili

## Struttura del codice

```text
src/
├── app/                         # Pagine Next.js, layout, API e stili globali
│   ├── api/                     # Route Handlers server-side
│   ├── components/              # Componenti condivisi dall’app
│   └── <route>/page.tsx         # Entry point delle pagine
├── features/
│   ├── avatar/                  # Componenti e utility dell’avatar
│   └── wardrobe/                # Interfaccia e logica specifiche del guardaroba
│       ├── components/          # Form e inventario dei capi
│       └── wardrobe-page.tsx    # Stato, filtri e operazioni del guardaroba
├── lib/                         # Integrazioni, utility e validazione condivisa
│   ├── supabase/                # Client Supabase browser/server e proxy
│   └── validation/              # Schemi di validazione
└── types/                       # Tipi condivisi del dominio

supabase/
└── migrations/                  # Migrazioni SQL versionate
```

Le pagine in `src/app` sono entry point del router. La logica specifica di una funzionalità va in `src/features/<feature>`; utility e integrazioni riutilizzabili restano in `src/lib`, mentre i tipi condivisi vivono in `src/types`.

## Requisiti

- Node.js 20.9 o superiore (consigliato Node.js 22 LTS)
- npm 10 o superiore
- Un progetto Supabase

## Avvio in locale

1. Installa le dipendenze:

   ```bash
   npm install
   ```

2. Crea `.env.local` partendo da `.env.example` e inserisci URL e chiave publishable del tuo progetto Supabase:

   ```bash
   cp .env.example .env.local
   ```

   In PowerShell, in alternativa:

   ```powershell
   Copy-Item .env.example .env.local
   ```

3. Applica **tutte** le migrazioni in `supabase/migrations/`, in ordine di nome, dal SQL Editor di Supabase oppure tramite Supabase CLI:

   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push
   ```

4. Avvia il server di sviluppo:

   ```bash
   npm run dev
   ```

   Apri [http://localhost:3000](http://localhost:3000) e crea un account. Se la conferma email è attiva, verifica l’indirizzo prima di accedere.

## Variabili d’ambiente

| Variabile | Necessaria | Utilizzo |
|---|---:|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Sì | URL del progetto Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Sì | Chiave publishable per i client Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Solo per webhook/admin | Chiave privilegiata, esclusivamente server-side |
| `ADMIN_EMAILS` | Solo per console admin | Email Supabase verificate abilitate, separate da virgola |
| `AI_GATEWAY_API_KEY` | No | Accesso server-side a Vercel AI Gateway |
| `AI_MODEL` | No | Modello abilitato su AI Gateway |
| `WEATHER_API_KEY` | No | Predisposizione per integrazione meteo |

Le variabili con prefisso `NEXT_PUBLIC_` sono esposte al browser: usarle solo per valori pubblici. Non inserire mai chiavi `service_role`, password o altre credenziali server-side in variabili pubbliche o nel repository. `.env.local` è escluso da Git.

## Funzionalità

- Dashboard con riepilogo del guardaroba e outfit del giorno
- Gestione dei capi con categoria, brand, colore, vestibilità, stato del bucato e foto
- Ricerca, filtri, ordinamento e selezione multipla dei capi
- Diario degli outfit e generazione di una combinazione a partire dai capi puliti
- Profilo e anteprima 3D dell’avatar
- Autenticazione email/password con sessioni Supabase
- Interfaccia multilingue e preferenze di lingua salvate nel browser

La selezione degli outfit usa una modalità deterministica quando l’integrazione AI non è configurata. L’avatar attuale è un modello procedurale: non rappresenta una scansione corporea né una simulazione realistica dei vestiti.

## API

| Metodo | Endpoint | Scopo |
|---|---|---|
| `GET`, `POST` | `/api/garments` | Elenco e creazione dei capi |
| `GET`, `PATCH`, `DELETE` | `/api/garments/:id` | Lettura, aggiornamento ed eliminazione di un capo |
| `GET`, `POST` | `/api/outfits` | Storico e salvataggio degli outfit |
| `GET` | `/api/outfits/today?date=YYYY-MM-DD` | Outfit del giorno per una data |
| `POST` | `/api/outfits/generate` | Generazione di un outfit |
| `DELETE` | `/api/outfits/:id` | Eliminazione di un outfit |
| `GET`, `PATCH`, `POST`, `DELETE` | `/api/avatar` | Profilo avatar e modello `.glb` personale |
| `GET` | `/api/billing/status` | Piano e utilizzo |
| `POST` | `/api/billing/checkout`, `/api/billing/portal` | Abbonamento Stripe |
| `POST` | `/api/billing/webhook` | Eventi Stripe |

Per Stripe vedi le variabili in `.env.example`.

## Console amministrativa

La console si trova in `/admin`. Per abilitarla:

1. Applica anche la migrazione `20261203000400_admin_access.sql`.
2. Configura `SUPABASE_SERVICE_ROLE_KEY` nell'ambiente server e `ADMIN_EMAILS` con una o più email verificate, separate da virgola.
3. Riavvia Next.js e accedi con uno degli account elencati.

Le API verificano la sessione e l'allowlist lato server; la chiave service role non deve mai essere esposta al browser. La console permette di assegnare Pro manualmente a tempo indeterminato o fino a una scadenza, revocarlo, aggiornare profili/capi/look/avatar e rimuovere un modello avatar personale. Le concessioni manuali non avviano né annullano pagamenti Stripe; la revoca elimina solo la concessione manuale. Le letture dei contenuti e le modifiche sono registrate in `admin_audit_log`.

## Accesso e recupero password

Guardaroba, Outfit e Avatar richiedono una sessione; dopo il login si torna alla pagina di partenza. Per il recupero password aggiungi `<URL_APP>/reset-password` (per esempio `http://localhost:3000/reset-password`) in Supabase → Authentication → URL Configuration → Redirect URLs.

Le route server-side usano la sessione Supabase dell’utente. L’accesso ai dati deve continuare a essere limitato da policy Row Level Security oltre ai controlli applicativi.

## Dati e storage

La migrazione iniziale crea:

- `profiles`: nome visualizzato e preferenze di stile
- `garments`: inventario personale e stato del bucato
- `avatar_profiles`: configurazione dell’avatar
- `outfits` e `outfit_items`: outfit giornalieri e capi associati
- enum, indici, trigger di aggiornamento e policy RLS
- bucket privato `wardrobe`, con policy per limitare i file alla cartella dell’utente

Quando si aggiungono tabelle o bucket, aggiornare le migrazioni e le policy RLS insieme alle relative route; non affidarsi solo ai controlli dell’interfaccia.

## Qualità e verifiche

```bash
npm run lint       # ESLint
npm run typecheck  # TypeScript senza emissione di file
npm run build      # Build di produzione Next.js
```

## Sicurezza e manutenzione

- Non committare file `.env*` contenenti credenziali; mantenere nel repository solo `.env.example` con valori segnaposto.
- Non esporre chiavi Supabase `service_role` al client.
- Mantenere privato il bucket delle immagini e verificare le policy di accesso per utente.
- Configurare redirect URL, email e SMTP in Supabase Auth prima della produzione.
- Prima del rilascio, aggiungere test automatizzati, rate limiting, monitoraggio, backup e controllo dei contenuti caricati.

## Possibili evoluzioni

1. Completare onboarding e preferenze del profilo.
2. Aggiungere feedback sugli outfit e contesto meteo.
3. Migliorare la generazione ibrida con vincoli e preferenze esplicite.
4. Valutare un avatar riggato e asset 3D di capi prima di presentare la funzione come prova virtuale realistica.
5. Esporre le API documentate anche a un eventuale client mobile.


```
fitday-fullstack
├─ ARCHITECTURE.md
├─ assets
│  └─ img
│     └─ T-Shirt_Carhartt.jpg
├─ eslint.config.mjs
├─ next-env.d.ts
├─ next.config.ts
├─ package-lock.json
├─ package.json
├─ postcss.config.mjs
├─ proxy.ts
├─ public
│  ├─ favicon.svg
│  ├─ HeaderTOP.jpg
│  ├─ home-hero.webp
│  └─ model.glb
├─ README.md
├─ src
│  ├─ app
│  │  ├─ api
│  │  │  ├─ avatar
│  │  │  │  └─ route.ts
│  │  │  ├─ billing
│  │  │  │  ├─ portal
│  │  │  │  │  └─ route.ts
│  │  │  │  ├─ status
│  │  │  │  │  └─ route.ts
│  │  │  │  └─ webhook
│  │  │  │     └─ route.ts
│  │  │  ├─ garments
│  │  │  │  ├─ route.ts
│  │  │  │  └─ [id]
│  │  │  │     └─ route.ts
│  │  │  └─ outfits
│  │  │     ├─ generate
│  │  │     │  └─ route.ts
│  │  │     ├─ route.ts
│  │  │     ├─ today
│  │  │     │  └─ route.ts
│  │  │     └─ [id]
│  │  │        └─ route.ts
│  │  ├─ avatar
│  │  │  ├─ appearance-panel.tsx
│  │  │  ├─ avatar-page.css
│  │  │  └─ page.tsx
│  │  ├─ components
│  │  │  ├─ app-shell.tsx
│  │  │  ├─ avatar-viewer.tsx
│  │  │  ├─ avatar.css
│  │  │  ├─ dashboard-client.tsx
│  │  │  ├─ garment-drawer.tsx
│  │  │  └─ outfits-client.tsx
│  │  ├─ globals.css
│  │  ├─ layout.tsx
│  │  ├─ login
│  │  │  └─ page.tsx
│  │  ├─ outfits
│  │  │  └─ page.tsx
│  │  ├─ page.tsx
│  │  ├─ pro
│  │  │  ├─ page.tsx
│  │  │  └─ pro.css
│  │  └─ wardrobe
│  │     └─ page.tsx
│  ├─ features
│  │  ├─ avatar
│  │  │  ├─ components
│  │  │  │  ├─ controls-panel.tsx
│  │  │  │  ├─ face.tsx
│  │  │  │  ├─ hair.tsx
│  │  │  │  ├─ human-model.tsx
│  │  │  │  ├─ looks-bar.tsx
│  │  │  │  ├─ viewer.tsx
│  │  │  │  └─ wardrobe-picker.tsx
│  │  │  └─ lib
│  │  │     ├─ image.ts
│  │  │     ├─ presets.ts
│  │  │     ├─ storages.ts
│  │  │     ├─ types.ts
│  │  │     └─ use-garment-asset.ts
│  │  └─ wardrobe
│  │     ├─ components
│  │     │  ├─ garment-form.tsx
│  │     │  └─ garment-inventory.tsx
│  │     └─ wardrobe-page.tsx
│  ├─ lib
│  │  ├─ ai-outfit.ts
│  │  ├─ avatar-config.ts
│  │  ├─ avatar-dress.ts
│  │  ├─ garment-utils.ts
│  │  ├─ http.ts
│  │  ├─ i18n.tsx
│  │  ├─ outfit-engine.ts
│  │  ├─ plans.ts
│  │  ├─ server
│  │  │  ├─ api.ts
│  │  │  ├─ billing.ts
│  │  │  ├─ garment-input.ts
│  │  │  └─ outfits.ts
│  │  ├─ supabase
│  │  │  ├─ client.ts
│  │  │  ├─ proxy.ts
│  │  │  └─ server.ts
│  │  ├─ use-avatar.ts
│  │  └─ validation
│  │     └─ garment.ts
│  └─ types
│     └─ wardrobe.ts
├─ supabase
│  ├─ config.toml
│  └─ migrations
│     ├─ 20261116000100_initial_schema.sql
│     ├─ 20261203000100_private_photos_usage_limits.sql
│     ├─ 20261203000200_subscriptions.sql
│     └─ 20261203000300_avatar_profiles.sql
├─ tsconfig.json
└─ tsconfig.tsbuildinfo

```