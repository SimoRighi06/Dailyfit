# Revisione FITDAY — flussi, usabilità e priorità

**Data:** 3 dicembre 2026  
**Prospettiva:** utente esterno che vorrebbe usare l'app ogni giorno  
**Ambito:** pagine e controlli disponibili, flussi principali e corrispondenza tra interfaccia e implementazione.

## Sintesi

FITDAY ha un obiettivo facile da capire: registrare i propri capi e ottenere un look giornaliero. La struttura è già completa per un primo prodotto: guardaroba, stato del bucato, generazione e diario dei look, avatar e abbonamento.

Il principale ostacolo all'uso quotidiano è l'avvio: le pagine dell'app sono accessibili anche senza autenticazione, ma quasi tutti i dati e le azioni richiedono una sessione. Un nuovo visitatore può quindi esplorare controlli che poi falliscono o restano vuoti invece di essere guidato chiaramente al login. Seguono la localizzazione incompleta e la distanza tra le aspettative create da alcune descrizioni (AI, occasione, prova dei vestiti sull'avatar) e ciò che è effettivamente configurato o simulato.

## Come ho verificato

- Ho aperto nel browser locale Oggi, Guardaroba, Outfit/diario, Avatar, FITDAY Pro e Accesso.
- La sessione del browser era anonima. Ho osservato risposte `401` alle richieste di dati privati e non ho creato un account, modificato dati, caricato file o avviato pagamenti.
- Per le azioni non eseguibili senza account ho seguito i componenti, le Route Handlers e il motore outfit nel codice.
- Il repository non espone uno script di test automatizzati. Questo è un audit di flusso e usabilità, non una certificazione completa dei flussi autenticati o dei servizi esterni.

## Flusso utente

```mermaid
flowchart TD
    A["Visita FITDAY"] --> B["Oggi / dashboard"]
    B --> C{"Sessione attiva?"}
    C -- No --> D["Accedi o crea account"]
    C -- Sì --> E["Aggiungi i capi"]
    D --> E
    E --> F["Foto facoltativa + dettagli + stato bucato"]
    F --> G["Guardaroba: cerca, filtra, ordina e aggiorna capi"]
    G --> H["Genera o rigenera il look"]
    H --> I{"Capi puliti sufficienti?"}
    I -- No --> J["Indica i capi/categorie mancanti"]
    J --> G
    I -- Sì --> K["Regole deterministiche o AI Pro se configurata"]
    K --> L["Look di oggi salvato"]
    L --> M["Outfit: stato capi, dettaglio e diario"]
    M --> N["Riusa o elimina un look"]
    B --> O["Avatar"]
    O --> P["Personalizza aspetto e scegli capi"]
    P --> Q["Salva look di oggi"]
    B --> R["FITDAY Pro"]
    R --> S["Checkout Stripe / portale clienti"]
```

## Mappa delle sezioni e delle opzioni

| Sezione | Cosa può fare l'utente | Note sul flusso |
|---|---|---|
| **Oggi** | Vedere riepilogo, look del giorno, avatar e ultimi capi; aggiungere un capo; generare/rigenerare il look; aprire diario e guardaroba. | È la home e il miglior punto di ingresso. Senza sessione mostra invito ad accedere per i dati, ma il pulsante di generazione resta presente. |
| **Guardaroba** | Aggiungere un capo con foto facoltativa; specificare nome, categoria, brand, colore/HEX, vestibilità e stato bucato; cercare per nome/brand/colore; filtrare per categoria e stato; ordinare per recenti/nome/categoria; salvare o azzerare la vista; selezionare più capi per aggiornarne lo stato o eliminarli. | Dal dettaglio si possono modificare i campi, aggiungere/rimuovere la foto, aggiornare lo stato e cancellare con conferma; l'eliminazione dalla lista offre Undo. Le foto accettate dall'interfaccia sono limitate a 5 MB. |
| **Outfit / diario** | Generare o rigenerare il look; vedere i capi usati e il loro stato; modificare lo stato del bucato; aprire un capo nel guardaroba; consultare calendario e lista storica; riusare un look oggi; eliminare un look con Undo; cambiare lingua. | La generazione usa capi puliti e richiede categorie sufficienti. Il calendario mostra il mese corrente; lo storico è consultabile anche dalla lista. |
| **Avatar** | Cambiare pelle e capelli, mostrare/nascondere i capelli, regolare altezza e corporatura; caricare, sostituire o eliminare un modello `.glb`; scegliere capi per sopra/sotto/scarpe, fare MIX e salvare il look odierno. | Il file personale ha limite server di 15 MB. Caricare un avatar personalizzato è facoltativo e il percorso suggerisce un servizio esterno per crearlo da selfie. |
| **FITDAY Pro** | Confrontare piano gratuito e Pro; selezionare prezzo mensile o annuale; accedere per abbonarsi; dal piano Pro gestire l'abbonamento tramite portale clienti. | Limiti Free impostati: 10 capi per categoria e 1 generazione/giorno; Pro illimitato e 50 generazioni/giorno. Checkout e portale dipendono dalla configurazione Stripe; non verificati end-to-end. |
| **Accesso / account** | Accedere con email e password oppure passare alla creazione account con nome, email e password (minimo 8 caratteri). | La registrazione può richiedere la conferma email. Non ho potuto verificare il flusso reale di email/sessione. Non vedo un percorso di recupero password nell'interfaccia esaminata. |
| **Navigazione globale** | Oggi, Guardaroba, Outfit, Avatar e FITDAY Pro; selettore lingua IT/DE/EN; accesso o uscita. | La lingua è persistita nel browser secondo la documentazione; parte dell'interfaccia resta però hard-coded in italiano. |

## Diagramma dell'app e dei dati

```mermaid
flowchart LR
    U["Utente"] --> UI["Browser · Next.js / React"]
    UI --> P["Pagine: Oggi, Guardaroba, Outfit, Avatar, Pro"]
    UI --> AUTH["Supabase Auth"]
    UI --> API["Route Handlers /api/*"]
    API --> V["Controllo sessione, validazione e limiti"]
    V --> DB["Supabase Postgres · dati per utente / RLS"]
    V --> ST["Supabase Storage privato · foto e modelli"]
    API --> ENG["Motore outfit"]
    ENG --> RULE["Regole deterministiche"]
    ENG --> AI["AI Gateway opzionale · piano Pro"]
    API --> STRIPE["Stripe · checkout e portale"]
    STRIPE --> WH["Webhook billing"]
    WH --> DB
```

## Cosa funziona bene

- **Valore centrale concreto:** il look viene composto a partire dai capi posseduti, invece che da un catalogo generico.
- **Buona copertura del guardaroba:** foto facoltative, categorie, colori, vestibilità e quattro stati del bucato; ricerca e filtri rendono utile l'inventario nel tempo.
- **Azioni di manutenzione pratiche:** selezione multipla, aggiornamento dello stato e possibilità di annullare alcune eliminazioni.
- **Diario utilizzabile:** gli outfit sono salvati per data, mostrano i capi e si possono riusare.
- **Fallback prevedibile:** la generazione deterministica funziona senza AI e limita la scelta ai capi puliti; il modello AI, quando attivo, è vincolato agli ID dei capi forniti dal server.
- **Buona separazione dei flussi:** le pagine sono comprensibili e la navigazione principale rimane sempre disponibile.
- **Privacy dei file prevista nell'architettura:** foto e modelli sono pensati per storage privato e URL firmati; la gestione avatar offre la rimozione del modello.
- **Limiti commerciali centralizzati:** limiti e prezzi sono definiti in un modulo condiviso da UI e backend, invece di essere duplicati in più punti.

## Problemi e rischi d'uso quotidiano

### Priorità alta

1. **Accesso richiesto troppo tardi.** Da anonimo ho potuto aprire le sezioni e vedere form/azioni operative. La lista guardaroba finisce vuota dopo un `401` e compare un toast “Non autorizzato”; outfit e avatar fanno richieste analoghe. La dashboard invita al login nei dati, ma la CTA per generare rimane disponibile. Un nuovo utente rischia di interpretare l'errore come un problema dell'app invece che come un passaggio necessario.
2. **Primo valore non immediato.** Per provare davvero la promessa bisogna creare un account e inserire abbastanza capi puliti (almeno un capo sopra, uno sotto e scarpe); non è evidente prima dell'azione quali slot mancano né quanto tempo servirà per iniziare.
3. **Pro promette più di quanto la schermata consenta di controllare.** La descrizione parla di AI “in base all'occasione”, ma non c'è un selettore di occasione nel flusso visibile. L'AI richiede inoltre piano Pro e configurazione server. Se non è disponibile, il backend ricade sulle regole: l'interfaccia dovrebbe rendere esplicito quale modalità è attiva.

### Priorità media

4. **Traduzione incompleta.** La navigazione e alcune schermate supportano IT/EN/DE, ma il guardaroba e l'avatar contengono molte etichette e messaggi fissi in italiano; nomi tecnici come `tshirt`, `crewneck` e `unknown` sono mostrati direttamente.
5. **Aspettative sull'avatar.** L'avatar è una visualizzazione 3D personalizzabile e può usare un `.glb` personale; non equivale a una simulazione realistica della vestibilità dei capi. Il testo “l'avatar lo indossa davvero” può essere letto come prova virtuale accurata, mentre l'architettura stessa precisa che non è fitting realistico.
6. **Generazione poco contestuale.** Il motore attuale non usa meteo o preferenze personali; la regola di abbinamento considera principalmente il colore e la categoria. `other` non entra negli slot del look. Per uso quotidiano sarebbe utile mostrare prima della generazione quanti capi puliti sono disponibili per slot e cosa manca.
7. **Possibile incoerenza dopo un aggiornamento multiplo parziale.** Nel guardaroba, se alcune richieste di cambio stato riescono e altre falliscono, la UI ripristina in blocco lo stato precedente anche se il server può aver salvato parte delle modifiche. In caso di rete instabile, ciò può mostrare dati non aggiornati fino al prossimo caricamento.
8. **Accessibilità da completare.** Il drawer di dettaglio dichiara un dialog modale e gestisce Escape, ma non emerge un contenimento completo del focus; le card apribili tramite click andrebbero verificate con tastiera e screen reader.

### Da chiarire prima del rilascio

9. **Recupero e gestione account:** aggiungere recupero password e rendere facilmente reperibili privacy, supporto e gestione/cancellazione dei dati personali.
10. **Servizi esterni:** non ho verificato Supabase Auth con email reale, upload Storage, AI Gateway né Stripe/webhook. La loro disponibilità in produzione dipende dalla configurazione degli ambienti e dei provider.

## To-do list raccomandata

- [ ] **P1 — Rendere esplicito il gate di autenticazione:** pagine dati in modalità anonima con messaggio stabile e CTA “Accedi / Crea account”; disabilitare le azioni non utilizzabili e conservare la destinazione al ritorno dal login.
- [ ] **P1 — Costruire un onboarding breve:** proporre l'aggiunta del primo capo, spiegare i campi minimi e mostrare una checklist per completare un outfit (sopra, sotto, scarpe puliti).
- [ ] **P1 — Fare un collaudo con account di test:** signup/conferma email, login/logout, CRUD capi e foto, cambio bucato, generazione, diario, riuso, avatar e limiti Free/Pro; coprire i casi di errore e rete interrotta.
- [ ] **P1 — Verificare e correggere l'aggiornamento multiplo parziale:** aggiornare la UI con i risultati effettivi per capo oppure ricaricare dal server senza mostrare uno stato non persistito.
- [ ] **P2 — Completare IT/EN/DE:** localizzare campi, stati, categorie, errori, conferme e schermate Avatar/Guardaroba; usare etichette leggibili per le categorie tecniche.
- [ ] **P2 — Allineare promessa e comportamento outfit:** aggiungere scelta dell'occasione se supportata; indicare se AI è attiva o se si usano regole; descrivere chiaramente limiti, meteo non incluso e fallback.
- [ ] **P2 — Chiarire la prova avatar:** chiamarla anteprima/visualizzazione 3D finché non esiste una simulazione di fitting affidabile; spiegare cosa viene applicato al modello e cosa no.
- [ ] **P2 — Migliorare navigazione e accessibilità:** contenere il focus nei dialog, garantire attivazione da tastiera, verificare label e contrasto e mostrare errori accanto all'azione che li ha causati.
- [ ] **P3 — Completare il ciclo account e fiducia:** recupero password, informativa privacy/supporto e flussi di esportazione/cancellazione account e dati.
- [ ] **P3 — Preparare telemetria operativa non invasiva:** monitorare errori API, generazioni fallite, funnel onboarding e checkout; aggiungere test automatici per i flussi principali.

## Verdetto da utente

**La userei ogni giorno dopo aver completato il guardaroba**, perché inventario, stato del bucato e diario risolvono un problema ricorrente. Prima di consigliarla a un nuovo utente, renderei l'accesso e l'onboarding molto più guidati, poi chiarirei con precisione cosa offre la generazione AI e cosa rappresenta davvero l'avatar.
