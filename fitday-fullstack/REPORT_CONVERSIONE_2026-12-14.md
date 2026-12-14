# FITDAY — Revisione conversione e abbonamenti (14 dicembre 2026)

Revisione dell'app fatta con Playwright come se fossi un utente nuovo: desktop a 1280–1440 px e mobile a 390 px, da sloggato e da loggato (Test1). Ho guardato tutto con l'ottica marketing: cosa fa andare via una persona prima di registrarsi, e cosa la frena dal passare a Pro.

**Non ho fatto nessun commit.** Il database non è stato toccato: nessuna migrazione e nessun dato modificato.
Backup degli originali: `backup-prima-conversione-2026-12-14.zip`, nella root del progetto (contiene i 16 file modificati).

---

## 1. Cosa allontanava le persone (prima)

| # | Problema | Dove | Gravità |
|---|----------|------|---------|
| 1 | Chi arriva sloggato vede una dashboard vuota: statistiche "—", la scritta "Accedi per caricare il tuo guardaroba" e l'avatar in mutande. Mancano proposta di valore, "come funziona", prezzi e FAQ. | Home `/` | Alta |
| 2 | Titoli doppi e nessun pulsante principale chiaro. L'unica azione era "Accedi", che porta al login invece che alla registrazione. | Home, header | Alta |
| 3 | Pro elencava "In arrivo: foto vere dei capi sull'avatar", una funzione che esiste già. Così Pro sembrava più povero di quello che è. | `/pro` | Alta |
| 4 | Su `/pro`, da sloggato, il pulsante era "Accedi per abbonarti": troppo impegnativo per chi sta ancora valutando. Mancavano FAQ e rassicurazioni (disdetta, pagamento sicuro). | `/pro` | Alta |
| 5 | Le pagine protette mostravano solo "Accedi o crea un account", che apre la modalità *accedi*. Chi è nuovo deve cercare il link per registrarsi. | Guardaroba, Outfit, Avatar | Media |
| 6 | Quando l'utente free raggiunge un limite (1 look al giorno, 10 capi per categoria) compare un errore secco, senza nessuna strada verso Pro. Le API restituivano già `upgrade: true`, ma la UI lo ignorava. | Oggi, Outfit, Aggiungi capo | Alta |
| 7 | La foto realistica con l'AI era gratis per tutti. Era la funzione più costosa, e Pro non aveva niente di "wow" in più. | `/avatar` | Media |
| 8 | La registrazione chiedeva il nome come campo obbligatorio e non diceva che era gratis o che non serve la carta. | `/login` | Media |
| 9 | Su mobile, nel campo password, il testo "Mostra" copriva il placeholder. | `/login` | Bassa |
| 10 | La favicon dava 404 e la meta description era debole, senza Open Graph: un link condiviso su WhatsApp o social si presentava male. | Tutte | Media |

## 2. Cosa ho cambiato

**Home da sloggato → vera landing page**
- Hero con la promessa chiara ("Vestiti. Esprimi chi sei." + cosa fa l'app in una frase), il pulsante **Inizia gratis** e "Ho già un account", e sotto la riga di fiducia *Gratis · nessuna carta richiesta · le foto restano private*.
- Le sezioni, in ordine:
  - Come funziona (3 passi)
  - **Provalo ora**: un avatar 3D vero già vestito, che si può girare e passare da Lui a Lei
  - Perché FITDAY
  - Prezzi Free/Pro
  - FAQ
  - CTA finale
- La dashboard vuota non compare più ai visitatori. Chi è loggato vede la dashboard come prima.

**Registrazione più facile**
- Tutti i pulsanti "Inizia gratis" portano direttamente alla registrazione (`/login?mode=signup`) e, una volta registrati, all'armadio.
- Titolo "Il tuo armadio, in tasca.", nome facoltativo, riga di fiducia sotto il pulsante.
- Le pagine protette ora mostrano **Crea un account gratis** come pulsante principale e "Ho già un account" come secondario.

**Pagina Pro**
- Le funzioni sono descritte in modo corretto: capi illimitati, look scelti dall'AI, fino a 50 look al giorno, foto realistiche dell'avatar.
- Aggiunta la riga "Tutto il piano gratuito, più:".
- Da sloggato il pulsante è "Inizia gratis" (prima ci si registra, poi ci si abbona), con il link "Accedi".
- Sotto il pulsante ci sono le rassicurazioni con lo scudo (disdetta in due clic, i capi restano tuoi anche tornando gratis, pagamento con Stripe senza che FITDAY veda la carta) e una FAQ di 3 domande.

**Spinte verso Pro al momento giusto** (nuovo componente `ProNudge`)
- Limite dei look giornalieri raggiunto (pagine Oggi e Outfit) → riquadro "Vuoi un altro look oggi? Con Pro ne generi fino a 50 al giorno…" con il link **Scopri Pro**.
- Limite di 10 capi per categoria → stesso tipo di riquadro, con il testo adattato.
- Foto realistica dell'avatar → ora è **solo Pro** (il server risponde 402 `pro_required`). La card mostra il chip "Pro" e il riquadro con l'invito.

**Dettagli**
- Favicon `icon.svg` nello stile FITDAY.
- Meta description nuova, Open Graph e Twitter card.
- Su mobile il campo password mostra solo l'icona dell'occhio e il placeholder è leggibile.
- I testi sono in italiano, tedesco e inglese, con lo stesso tono streetwear e il colore Volt dell'app.

I testi esistenti delle pagine non sono stati riscritti. Ho aggiunto chiavi nuove, e l'unico testo cambiato è "In arrivo", perché era falso.

## 3. File toccati

Nuovi:
- `src/app/components/landing.tsx`
- `src/app/components/landing.css`
- `src/app/components/pro-nudge.tsx`
- `src/app/icon.svg`

Modificati:
- `src/lib/i18n.tsx`
- `src/lib/plans.ts`
- `src/lib/safe-next.ts`
- `src/lib/garment-utils.ts`
- `src/app/layout.tsx`
- `src/app/globals.css`
- `src/app/components/dashboard-client.tsx`
- `src/app/components/outfits-client.tsx`
- `src/app/components/require-auth.tsx`
- `src/app/components/app-shell.tsx`
- `src/features/wardrobe/components/garment-form.tsx`
- `src/app/login/page.tsx`
- `src/app/pro/page.tsx` (+ `pro.css`)
- `src/app/avatar/page.tsx`
- `src/app/api/avatar/render/route.ts`

## 4. Verifiche fatte

- `tsc --noEmit`: nessun errore.
- ESLint su `src`: 0 problemi.
- `next build` di produzione (copia di test con i font finti): compilazione riuscita.
- Playwright sul tuo `npm run dev`:
  - La landing mostra tutte le sezioni e il canvas 3D della demo funziona (avatar vestito, cambio Lui/Lei).
  - "Inizia gratis" porta alla registrazione con i testi giusti.
  - Pro, gate e login sono corretti su desktop e su mobile a 390 px, senza scroll orizzontale.
  - In console nessun errore nuovo (resta solo il 401 atteso da sloggato).
  - La favicon viene caricata e l'og:title è quello nuovo.

## 5. Cose da fare tu (in ordine di importanza)

1. **Configura `AI_GATEWAY_API_KEY`** (anche su Vercel) prima di vendere Pro. Senza la chiave "Look scelti dall'AI" e "Foto realistiche" non funzionano, e chi paga lo scoprirebbe subito.
2. **Migrazione `20261203000400_admin_access.sql`**: non è ancora applicata. L'app non va più in 500 grazie alla correzione in `billing.ts`, ma il pannello admin per assegnare i piani non funziona finché la tabella manca. Non l'ho applicata perché aspetto il tuo ok.
3. La funzione SQL `admin_replace_outfit_items` usa la colonna `outfit_items.position`, che non esiste: va corretta prima di usarla.
4. **Valuta una prova gratuita di Pro di 7 giorni** su Stripe (`trial_period_days`). È la leva più forte per far provare le funzioni AI.
5. Privacy policy e pulsante "Elimina account". Per un'app che conserva foto sono obbligatori in UE, e la loro assenza fa calare la fiducia.
6. Email di onboarding: benvenuto, "aggiungi altri 3 capi", e "hai raggiunto il limite, prova Pro".
7. Puoi cancellare la cartella `.playwright-shots/` nella root del progetto: contiene solo gli screenshot del primo test.

---

## 6. Aggiornamento del pomeriggio (14 dicembre)

**Pagina Pro su sfondo nero**: la pagina resta nera in entrambi i temi. La card Pro ha bordo e ombra Volt. File: `src/app/pro/pro.css`.

**Avatar più realistico**: modifiche in `src/lib/avatar/human-avatar.ts`. Backup: `backup-human-avatar-prima-2026-12-14.zip`.
- I vestiti cadono dal punto più sporgente, invece di aderire a vita e addominali. I pantaloni scendono dritti dalla coscia, in base al fit.
- Colletto, orlo e polsini hanno le costine. La cinta dei jeans si vede solo quando sopra non c'è una maglia.
- Le felpe hanno il cappuccio abbassato sulla schiena e la tasca a marsupio con bordino.
- Il ricalcolo quando si muovono gli slider è circa 1,6 volte più lento di prima.
- Nella demo della home la felpa ha il fit "relaxed".
- Le "foto" dei capi di Test1 sono disegni: con foto vere il risultato migliora molto.

**Tema chiaro/scuro**: nuovo file `src/lib/theme.tsx`. Backup: `backup-prima-tema-scuro-2026-12-14.zip`.
- Il pulsante luna/sole si trova accanto alla lingua, in tutte le pagine, nel login e nel reset password.
- La scelta resta salvata nel browser. Al primo accesso si segue il tema del sistema.
- Uno script nel `<head>` applica il tema prima che la pagina venga disegnata, così non lampeggia.
- Nel tema scuro sidebar, ticker, hero con foto e sezioni nere restano identiche. Gli elementi Volt mantengono il testo nero. Lo sfondo dell'avatar 3D diventa scuro.
- Controllato con Playwright su home, demo, login, gate del guardaroba e Pro, sia in chiaro sia in scuro.
- Le pagine che richiedono l'accesso (armadio, outfit, avatar, admin) non le ho potute vedere da loggato: vanno ricontrollate.
