import type { Language } from "@/lib/i18n";

/**
 * Testi legali, scritti su ciò che il codice fa davvero. Vanno aggiornati (con LEGAL_UPDATED) quando cambia qualcosa:
 * nuovo fornitore, AI o pagamenti attivi, nuovi cookie, statistiche su altre pagine.
 */
import type { LegalDoc } from "@/lib/legal/paths";
export type Block = string | { list: string[] } | { table: { head: string[]; rows: string[][] } } | { owner: true };
export type LegalText = { title: string; lead: string; sections: { title: string; blocks: Block[] }[] };

const GARANTE = "https://www.garanteprivacy.it";

const it: Record<LegalDoc, LegalText> = {
  privacy: {
    title: "Informativa sulla privacy",
    lead: "Quali dati usa Daily Fit, perché, chi li vede e come puoi farli correggere o cancellare (articolo 13 del Regolamento UE 2016/679, GDPR).",
    sections: [
      { title: "Chi è il titolare", blocks: [{ owner: true }, "Per qualsiasi domanda o richiesta sui tuoi dati scrivi a questo indirizzo."] },
      { title: "Quali dati usiamo", blocks: [{ list: [
        "Account: email, password (conservata solo in forma cifrata, non possiamo leggerla) e nome, se lo scrivi.",
        "Guardaroba: i capi che inserisci con nome, categoria, marca, colore, vestibilità, note, stato del bucato e foto. Dalle foto nuove togliamo i dati nascosti, come il luogo dello scatto.",
        "Look: gli abbinamenti salvati e la loro data.",
        "Avatar: sesso, corporatura, colori di pelle e capelli e le altre impostazioni che scegli. Se lo carichi, anche il modello 3D con il tuo volto.",
        "Meteo: la città che scegli o, solo se dai il permesso, la tua posizione arrotondata a circa 1 km.",
        "Uso del servizio: piano attivo e numero di look generati.",
        "Dati tecnici: indirizzo IP, tipo di browser, data e ora delle richieste, registrati dai nostri fornitori per far funzionare e proteggere il sito.",
        "Statistiche sulla pagina iniziale: visite e velocità di caricamento, in forma aggregata e senza cookie.",
      ] }, "Le impostazioni dell'avatar servono solo a disegnarlo: non le usiamo per dedurre origine, salute o altro. Il modello del volto non viene usato per riconoscerti."] },
      { title: "Perché li usiamo", blocks: [{ table: { head: ["Scopo", "Base giuridica"], rows: [
        ["Creare l'account e farti usare guardaroba, look e avatar", "Esecuzione del contratto (art. 6.1.b)"],
        ["Inviarti le email di servizio, per esempio per cambiare password", "Esecuzione del contratto (art. 6.1.b)"],
        ["Mostrare il meteo di dove ti trovi", "Il tuo consenso, dato con il permesso del browser (art. 6.1.a)"],
        ["Proteggere il sito da abusi e risolvere i guasti", "Legittimo interesse alla sicurezza (art. 6.1.f)"],
        ["Sapere quando si iscrive una nuova persona e con quale email", "Legittimo interesse a gestire le iscrizioni alla beta (art. 6.1.f)"],
        ["Capire quante visite riceve la pagina iniziale e quanto è veloce", "Legittimo interesse a migliorare il sito (art. 6.1.f)"],
      ] } }, "Email e password sono necessarie per avere un account. Tutto il resto lo decidi tu. Non vendiamo i tuoi dati, non facciamo pubblicità e non inviamo newsletter."] },
      { title: "Chi può vederli", blocks: [
        "Nessun altro utente può vedere i tuoi capi, le tue foto o il tuo avatar. Il titolare può accedervi solo quando serve per assistenza, sicurezza o obblighi di legge.",
        "Ci affidiamo a questi fornitori:",
        { table: { head: ["Fornitore", "Cosa fa", "Dove"], rows: [
          ["Supabase", "Database, accesso, foto ed email di servizio", "Archivio principale in Irlanda (UE)"],
          ["Vercel", "Pubblica il sito, elabora le richieste e raccoglie le statistiche", "Elaborazione in Irlanda (UE), rete di distribuzione mondiale"],
          ["WeatherAPI.com (Zoomash Ltd)", "Previsioni meteo: riceve dal nostro server solo la città o la posizione arrotondata, non chi sei", "Regno Unito"],
          ["Telegram", "Avvisa il titolare di ogni nuova iscrizione: riceve la tua email", "Anche fuori dall'UE"],
        ] } },
      ] },
      { title: "Dati fuori dall'Unione Europea", blocks: ["Supabase e Vercel sono gruppi con società anche fuori dall'UE e possono trattare alcuni dati, per esempio registri tecnici e assistenza, negli Stati Uniti o in altri Paesi. In questi casi valgono le garanzie previste dal GDPR: decisioni di adeguatezza della Commissione europea o clausole contrattuali standard. Puoi chiederci maggiori informazioni."] },
      { title: "Per quanto tempo", blocks: [{ list: [
        "Account, guardaroba, look e avatar: finché hai l'account. Dalla pagina «Il mio account» puoi eliminare tutto subito, da solo; se lo chiedi via email lo facciamo entro 30 giorni.",
        "Foto di capi eliminati o sostituite: restano nell'archivio per permettere l'annullamento, fino alla cancellazione dell'account o a una tua richiesta.",
        "Città del meteo: resta in un cookie del tuo browser, al massimo un anno.",
        "Avviso di iscrizione con la tua email, nella chat Telegram del titolare: al massimo 30 giorni.",
        "Registri tecnici: per il tempo limitato previsto dai fornitori.",
      ] }] },
      { title: "I tuoi diritti", blocks: ["Puoi chiedere in ogni momento di:", { list: [
        "sapere quali dati abbiamo e riceverne una copia, anche in un formato riutilizzabile;",
        "correggerli o cancellarli;",
        "limitarne l'uso o opporti ai trattamenti basati sul legittimo interesse;",
        "ritirare il consenso alla posizione, dalle impostazioni del browser: ciò che è avvenuto prima resta valido.",
      ] }, "Scrivici all'email indicata sopra, meglio se dall'indirizzo del tuo account: rispondiamo entro un mese, gratis.", `Se pensi che i tuoi dati non siano trattati correttamente, puoi fare reclamo al Garante per la protezione dei dati personali (${GARANTE}) o all'autorità del Paese in cui vivi.`] },
      { title: "Decisioni automatiche e minori", blocks: ["I look sono suggeriti da regole automatiche su colori, meteo e capi puliti: non producono effetti legali né altrettanto importanti su di te. Oggi nessun dato viene inviato a servizi di intelligenza artificiale.", "Daily Fit è riservato a chi ha almeno 14 anni. Se scopriamo un account di una persona più giovane, lo cancelliamo."] },
      { title: "Modifiche", blocks: ["Se cambiamo questa informativa aggiorniamo la data in alto. Per i cambiamenti importanti ti avvisiamo nel sito o via email prima che valgano."] },
    ],
  },
  cookie: {
    title: "Cookie",
    lead: "Daily Fit usa solo cookie e memorie tecniche, necessari per funzionare. Nessuna pubblicità e nessun tracciamento: per questo non vedi un banner.",
    sections: [
      { title: "Cookie", blocks: [{ table: { head: ["Nome", "A cosa serve", "Durata"], rows: [
        ["sb-…-auth-token", "Ti tiene collegato al tuo account", "Fino a 400 giorni, o finché esci"],
        ["fitday_city", "Ricorda la città scelta per il meteo o la posizione arrotondata a circa 1 km", "1 anno"],
      ] } }] },
      { title: "Memoria del browser", blocks: ["Questi dati restano sul tuo dispositivo finché cancelli i dati del sito:", { table: { head: ["Nome", "A cosa serve"], rows: [
        ["fitday-language", "Lingua scelta"],
        ["fitday-theme", "Tema chiaro o scuro"],
        ["fitday.wardrobe.view", "Filtri e ordine del guardaroba"],
        ["fitday-located-at", "Quando è stata aggiornata la posizione, per non chiederla ogni volta"],
        ["fitday-cutout-v1", "Copia dei tuoi capi senza sfondo, per vestire più in fretta l'avatar"],
      ] } }] },
      { title: "Statistiche senza cookie", blocks: ["Sulla pagina iniziale usiamo Vercel Web Analytics e Speed Insights per contare le visite e misurare la velocità. Non salvano cookie sul tuo dispositivo. Le visite sono distinte con un codice che cambia ogni giorno, quindi non ti seguono nel tempo né su altri siti."] },
      { title: "Come cancellarli", blocks: ["Puoi eliminare o bloccare cookie e dati del sito dalle impostazioni del browser. Senza il cookie di accesso non è possibile restare collegati.", "Se un giorno useremo cookie non tecnici, prima ti chiederemo il consenso."] },
    ],
  },
  terms: {
    title: "Termini di servizio",
    lead: "Le regole per usare Daily Fit. Creando un account le accetti.",
    sections: [
      { title: "Chi gestisce Daily Fit", blocks: [{ owner: true }] },
      { title: "Il servizio", blocks: ["Daily Fit è un guardaroba digitale: inserisci i tuoi capi, crei un avatar 3D e ricevi idee per vestirti. Il servizio è in fase beta: può cambiare, avere errori o interruzioni, e i posti possono essere limitati. Conserva una copia delle foto a cui tieni.", "L'avatar e i capi in 3D sono una rappresentazione: colori, taglie e vestibilità reali possono essere diversi. Anche il meteo è indicativo."] },
      { title: "Il tuo account", blocks: [{ list: [
        "Devi avere almeno 14 anni.",
        "Usa un'email tua e una password sicura, e non condividerle.",
        "Se pensi che qualcuno sia entrato nel tuo account, cambia la password e scrivici.",
      ] }] },
      { title: "Le tue foto", blocks: ["Foto e contenuti restano tuoi. Ci permetti solo di conservarli, ridurli ed elaborarli per farti usare il servizio, finché li tieni su Daily Fit. Non li pubblichiamo e non li usiamo per pubblicità.", "Carica solo immagini che hai il diritto di usare. Non caricare foto di altre persone senza il loro permesso."] },
      { title: "Cosa non si può fare", blocks: [{ list: [
        "caricare contenuti illegali, offensivi o che violano diritti di altri;",
        "provare a entrare negli account altrui o aggirare limiti e protezioni;",
        "sovraccaricare il sito o usarlo con programmi automatici senza accordo.",
      ] }] },
      { title: "Piani e prezzi", blocks: ["Il piano gratuito non richiede una carta e ha i limiti indicati nella pagina dei piani.", "Daily Fit Pro oggi non è in vendita: nessuno può esserti addebitato. Quando sarà disponibile, prima di pagare vedrai prezzo totale, durata, rinnovo, modo per disdire e condizioni del diritto di recesso di 14 giorni."] },
      { title: "Chiusura dell'account", blocks: ["Puoi smettere quando vuoi ed eliminare l'account dalla pagina «Il mio account», oppure chiedercelo all'email indicata sopra. La cancellazione è definitiva.", "Possiamo sospendere un account che viola queste regole o mette a rischio il servizio. Quando è possibile ti avvisiamo prima e puoi risponderci. Se chiudiamo Daily Fit, ti avvisiamo con un anticipo ragionevole per salvare i tuoi dati."] },
      { title: "Responsabilità", blocks: ["Ci impegniamo a far funzionare Daily Fit con cura, ma nella fase beta gratuita non possiamo garantire che sia sempre disponibile o senza errori. Niente in queste regole limita la responsabilità per dolo o colpa grave, né i diritti che la legge riconosce ai consumatori."] },
      { title: "Legge e modifiche", blocks: ["Si applica la legge italiana, insieme alle tutele obbligatorie del Paese in cui vivi. Per le controversie con i consumatori è competente il giudice del luogo in cui il consumatore risiede.", "Se cambiamo queste regole in modo importante, ti avvisiamo prima nel sito o via email. Se non sei d'accordo puoi chiudere l'account."] },
    ],
  },
};

const de: Record<LegalDoc, LegalText> = {
  privacy: {
    title: "Datenschutz",
    lead: "Welche Daten Daily Fit nutzt, warum, wer sie sieht und wie du sie berichtigen oder löschen lassen kannst (Artikel 13 der Verordnung (EU) 2016/679, DSGVO).",
    sections: [
      { title: "Verantwortliche Stelle", blocks: [{ owner: true }, "Bei Fragen oder Anliegen zu deinen Daten schreibe an diese Adresse."] },
      { title: "Welche Daten wir nutzen", blocks: [{ list: [
        "Konto: E-Mail, Passwort (nur verschlüsselt gespeichert, wir können es nicht lesen) und Name, falls du ihn angibst.",
        "Kleiderschrank: deine Teile mit Name, Kategorie, Marke, Farbe, Passform, Notizen, Wäschestatus und Fotos. Aus neuen Fotos entfernen wir versteckte Daten wie den Aufnahmeort.",
        "Looks: gespeicherte Kombinationen und ihr Datum.",
        "Avatar: Geschlecht, Körperbau, Haut- und Haarfarbe und die übrigen Einstellungen, die du wählst. Falls du es hochlädst, auch das 3D-Modell mit deinem Gesicht.",
        "Wetter: die gewählte Stadt oder, nur mit deiner Erlaubnis, dein auf etwa 1 km gerundeter Standort.",
        "Nutzung: aktiver Tarif und Anzahl der erzeugten Looks.",
        "Technische Daten: IP-Adresse, Browsertyp, Datum und Uhrzeit der Anfragen, von unseren Dienstleistern für Betrieb und Schutz der Website protokolliert.",
        "Statistik der Startseite: Besuche und Ladezeiten, zusammengefasst und ohne Cookies.",
      ] }, "Die Avatar-Einstellungen dienen nur der Darstellung: Wir leiten daraus weder Herkunft noch Gesundheit oder anderes ab. Das Gesichtsmodell wird nicht verwendet, um dich zu erkennen."] },
      { title: "Warum wir sie nutzen", blocks: [{ table: { head: ["Zweck", "Rechtsgrundlage"], rows: [
        ["Konto anlegen und Kleiderschrank, Looks und Avatar bereitstellen", "Vertragserfüllung (Art. 6 Abs. 1 lit. b)"],
        ["Service-E-Mails senden, zum Beispiel zum Ändern des Passworts", "Vertragserfüllung (Art. 6 Abs. 1 lit. b)"],
        ["Das Wetter an deinem Standort anzeigen", "Deine Einwilligung über die Browser-Erlaubnis (Art. 6 Abs. 1 lit. a)"],
        ["Die Website vor Missbrauch schützen und Fehler beheben", "Berechtigtes Interesse an Sicherheit (Art. 6 Abs. 1 lit. f)"],
        ["Erfahren, wann sich jemand neu anmeldet und mit welcher E-Mail", "Berechtigtes Interesse an der Verwaltung der Beta-Anmeldungen (Art. 6 Abs. 1 lit. f)"],
        ["Besuche und Geschwindigkeit der Startseite messen", "Berechtigtes Interesse an Verbesserung (Art. 6 Abs. 1 lit. f)"],
      ] } }, "E-Mail und Passwort sind für ein Konto nötig. Alles andere entscheidest du. Wir verkaufen deine Daten nicht, machen keine Werbung und senden keine Newsletter."] },
      { title: "Wer sie sehen kann", blocks: [
        "Kein anderer Nutzer kann deine Teile, Fotos oder deinen Avatar sehen. Die verantwortliche Stelle greift nur darauf zu, wenn es für Support, Sicherheit oder gesetzliche Pflichten nötig ist.",
        "Wir setzen diese Dienstleister ein:",
        { table: { head: ["Dienstleister", "Aufgabe", "Ort"], rows: [
          ["Supabase", "Datenbank, Anmeldung, Fotos und Service-E-Mails", "Hauptspeicher in Irland (EU)"],
          ["Vercel", "Stellt die Website bereit, verarbeitet Anfragen und erhebt die Statistik", "Verarbeitung in Irland (EU), weltweites Verteilnetz"],
          ["WeatherAPI.com (Zoomash Ltd)", "Wettervorhersage: erhält von unserem Server nur Stadt oder gerundeten Standort, nicht wer du bist", "Vereinigtes Königreich"],
          ["Telegram", "Meldet der verantwortlichen Stelle jede neue Anmeldung: erhält deine E-Mail", "Auch außerhalb der EU"],
        ] } },
      ] },
      { title: "Daten außerhalb der EU", blocks: ["Supabase und Vercel sind Unternehmensgruppen mit Gesellschaften auch außerhalb der EU und können einige Daten, etwa technische Protokolle und Supportdaten, in den USA oder anderen Ländern verarbeiten. Dann gelten die Garantien der DSGVO: Angemessenheitsbeschlüsse der Europäischen Kommission oder Standardvertragsklauseln. Auf Anfrage geben wir dir mehr Informationen."] },
      { title: "Wie lange", blocks: [{ list: [
        "Konto, Kleiderschrank, Looks und Avatar: solange du das Konto hast. Auf der Seite „Mein Konto“ kannst du alles selbst sofort löschen; auf Anfrage per E-Mail löschen wir es innerhalb von 30 Tagen.",
        "Fotos gelöschter Teile und ersetzte Fotos: bleiben gespeichert, damit du das Löschen rückgängig machen kannst, bis zur Kontolöschung oder deiner Anfrage.",
        "Stadt für das Wetter: in einem Cookie deines Browsers, höchstens ein Jahr.",
        "Anmeldehinweis mit deiner E-Mail im Telegram-Chat der verantwortlichen Stelle: höchstens 30 Tage.",
        "Technische Protokolle: für die begrenzte Zeit, die die Dienstleister vorsehen.",
      ] }] },
      { title: "Deine Rechte", blocks: ["Du kannst jederzeit verlangen:", { list: [
        "Auskunft über deine Daten und eine Kopie, auch in einem weiterverwendbaren Format;",
        "Berichtigung oder Löschung;",
        "Einschränkung der Nutzung oder Widerspruch gegen Verarbeitungen aus berechtigtem Interesse;",
        "Widerruf der Einwilligung zum Standort in den Browser-Einstellungen: Was vorher geschah, bleibt rechtmäßig.",
      ] }, "Schreibe an die oben genannte E-Mail, am besten von der Adresse deines Kontos: Wir antworten kostenlos innerhalb eines Monats.", `Wenn du meinst, dass deine Daten nicht korrekt verarbeitet werden, kannst du dich bei der italienischen Datenschutzbehörde (${GARANTE}) oder bei der Behörde deines Landes beschweren.`] },
      { title: "Automatische Entscheidungen und Minderjährige", blocks: ["Looks werden nach automatischen Regeln zu Farben, Wetter und sauberen Teilen vorgeschlagen: Sie haben keine rechtlichen oder ähnlich erheblichen Folgen für dich. Derzeit werden keine Daten an Dienste für künstliche Intelligenz gesendet.", "Daily Fit ist ab 14 Jahren erlaubt. Verlangt das Recht deines Landes ein höheres Alter, brauchst du die Zustimmung deiner Eltern. Konten jüngerer Personen löschen wir."] },
      { title: "Änderungen", blocks: ["Ändern wir diese Erklärung, aktualisieren wir das Datum oben. Über wichtige Änderungen informieren wir dich vorher auf der Website oder per E-Mail."] },
    ],
  },
  cookie: {
    title: "Cookies",
    lead: "Daily Fit nutzt nur technische Cookies und Speicher, die für den Betrieb nötig sind. Keine Werbung, kein Tracking: Deshalb siehst du kein Banner.",
    sections: [
      { title: "Cookies", blocks: [{ table: { head: ["Name", "Zweck", "Dauer"], rows: [
        ["sb-…-auth-token", "Hält dich in deinem Konto angemeldet", "Bis zu 400 Tage oder bis zur Abmeldung"],
        ["fitday_city", "Merkt sich die Stadt für das Wetter oder den auf etwa 1 km gerundeten Standort", "1 Jahr"],
      ] } }] },
      { title: "Browser-Speicher", blocks: ["Diese Daten bleiben auf deinem Gerät, bis du die Websitedaten löschst:", { table: { head: ["Name", "Zweck"], rows: [
        ["fitday-language", "Gewählte Sprache"],
        ["fitday-theme", "Helles oder dunkles Design"],
        ["fitday.wardrobe.view", "Filter und Sortierung im Kleiderschrank"],
        ["fitday-located-at", "Letzte Aktualisierung des Standorts, um nicht jedes Mal zu fragen"],
        ["fitday-cutout-v1", "Kopie deiner Kleidungsstücke ohne Hintergrund, damit der Avatar schneller angezogen ist"],
      ] } }] },
      { title: "Statistik ohne Cookies", blocks: ["Auf der Startseite nutzen wir Vercel Web Analytics und Speed Insights, um Besuche zu zählen und die Geschwindigkeit zu messen. Sie speichern keine Cookies auf deinem Gerät. Besuche werden mit einem täglich wechselnden Code unterschieden: Du wirst weder über längere Zeit noch auf anderen Websites verfolgt."] },
      { title: "Löschen", blocks: ["Du kannst Cookies und Websitedaten in den Browser-Einstellungen löschen oder blockieren. Ohne das Anmelde-Cookie kannst du nicht angemeldet bleiben.", "Sollten wir einmal andere als technische Cookies nutzen, bitten wir dich vorher um Einwilligung."] },
    ],
  },
  terms: {
    title: "AGB",
    lead: "Die Regeln für die Nutzung von Daily Fit. Mit dem Anlegen eines Kontos stimmst du ihnen zu.",
    sections: [
      { title: "Wer Daily Fit betreibt", blocks: [{ owner: true }] },
      { title: "Der Dienst", blocks: ["Daily Fit ist ein digitaler Kleiderschrank: Du erfasst deine Teile, erstellst einen 3D-Avatar und bekommst Outfit-Ideen. Der Dienst ist in der Beta-Phase: Er kann sich ändern, Fehler oder Ausfälle haben, und die Plätze können begrenzt sein. Bewahre eine Kopie wichtiger Fotos auf.", "Avatar und 3D-Kleidung sind eine Darstellung: Farben, Größen und Passform können in Wirklichkeit abweichen. Auch das Wetter ist nur ein Richtwert."] },
      { title: "Dein Konto", blocks: [{ list: [
        "Du musst mindestens 14 Jahre alt sein.",
        "Nutze deine eigene E-Mail und ein sicheres Passwort und gib sie nicht weiter.",
        "Wenn du glaubst, dass jemand in deinem Konto war, ändere das Passwort und schreibe uns.",
      ] }] },
      { title: "Deine Fotos", blocks: ["Fotos und Inhalte bleiben dein Eigentum. Du erlaubst uns nur, sie zu speichern, zu verkleinern und zu verarbeiten, damit du den Dienst nutzen kannst, solange sie bei Daily Fit liegen. Wir veröffentlichen sie nicht und nutzen sie nicht für Werbung.", "Lade nur Bilder hoch, die du nutzen darfst, und keine Fotos anderer Personen ohne deren Erlaubnis."] },
      { title: "Was nicht erlaubt ist", blocks: [{ list: [
        "rechtswidrige oder beleidigende Inhalte oder solche, die Rechte anderer verletzen, hochladen;",
        "versuchen, in fremde Konten zu gelangen oder Grenzen und Schutz zu umgehen;",
        "die Website überlasten oder ohne Absprache automatisiert nutzen.",
      ] }] },
      { title: "Tarife und Preise", blocks: ["Der Gratis-Tarif braucht keine Karte und hat die auf der Tarifseite genannten Grenzen.", "Daily Fit Pro wird derzeit nicht verkauft: Dir kann nichts berechnet werden. Sobald es verfügbar ist, siehst du vor dem Bezahlen Gesamtpreis, Laufzeit, Verlängerung, Kündigungsweg und die Bedingungen des 14-tägigen Widerrufsrechts."] },
      { title: "Konto schließen", blocks: ["Du kannst jederzeit aufhören und dein Konto auf der Seite „Mein Konto“ löschen oder uns unter der oben genannten E-Mail darum bitten. Die Löschung ist endgültig.", "Wir können ein Konto sperren, das diese Regeln verletzt oder den Dienst gefährdet. Wenn möglich, informieren wir dich vorher und du kannst antworten. Stellen wir Daily Fit ein, sagen wir dir rechtzeitig Bescheid, damit du deine Daten sichern kannst."] },
      { title: "Haftung", blocks: ["Wir betreiben Daily Fit mit Sorgfalt, können in der kostenlosen Beta aber nicht zusagen, dass es immer verfügbar oder fehlerfrei ist. Nichts in diesen Regeln beschränkt die Haftung für Vorsatz oder grobe Fahrlässigkeit oder die gesetzlichen Verbraucherrechte."] },
      { title: "Recht und Änderungen", blocks: ["Es gilt italienisches Recht zusammen mit den zwingenden Schutzvorschriften deines Wohnsitzlandes. Für Streitigkeiten mit Verbrauchern ist das Gericht am Wohnsitz des Verbrauchers zuständig.", "Über wichtige Änderungen informieren wir dich vorher auf der Website oder per E-Mail. Bist du nicht einverstanden, kannst du das Konto schließen."] },
    ],
  },
};

const en: Record<LegalDoc, LegalText> = {
  privacy: {
    title: "Privacy policy",
    lead: "What data Daily Fit uses, why, who sees it, and how to have it corrected or deleted (Article 13 of Regulation (EU) 2016/679, GDPR).",
    sections: [
      { title: "Who is responsible", blocks: [{ owner: true }, "Write to this address with any question or request about your data."] },
      { title: "What data we use", blocks: [{ list: [
        "Account: email, password (stored only in encrypted form, we cannot read it) and name, if you give one.",
        "Wardrobe: the garments you add with name, category, brand, colour, fit, notes, laundry status and photos. We strip hidden data, such as where the picture was taken, from new photos.",
        "Looks: saved combinations and their date.",
        "Avatar: sex, build, skin and hair colours and the other settings you choose. If you upload it, also the 3D model with your face.",
        "Weather: the city you choose or, only with your permission, your location rounded to about 1 km.",
        "Service use: active plan and number of looks generated.",
        "Technical data: IP address, browser type, date and time of requests, logged by our providers to run and protect the site.",
        "Home page statistics: visits and loading speed, aggregated and without cookies.",
      ] }, "Avatar settings are only used to draw it: we don't use them to infer origin, health or anything else. The face model is not used to recognise you."] },
      { title: "Why we use it", blocks: [{ table: { head: ["Purpose", "Legal basis"], rows: [
        ["Create your account and provide wardrobe, looks and avatar", "Performance of a contract (Art. 6(1)(b))"],
        ["Send service emails, for example to change your password", "Performance of a contract (Art. 6(1)(b))"],
        ["Show the weather where you are", "Your consent, given through the browser permission (Art. 6(1)(a))"],
        ["Protect the site from abuse and fix faults", "Legitimate interest in security (Art. 6(1)(f))"],
        ["Know when a new person signs up and with which email", "Legitimate interest in managing beta sign-ups (Art. 6(1)(f))"],
        ["Measure visits to the home page and its speed", "Legitimate interest in improving the site (Art. 6(1)(f))"],
      ] } }, "Email and password are required for an account. Everything else is up to you. We don't sell your data, show ads or send newsletters."] },
      { title: "Who can see it", blocks: [
        "No other user can see your garments, photos or avatar. The controller accesses them only when needed for support, security or legal obligations.",
        "We rely on these providers:",
        { table: { head: ["Provider", "What it does", "Where"], rows: [
          ["Supabase", "Database, sign-in, photos and service emails", "Main storage in Ireland (EU)"],
          ["Vercel", "Hosts the site, processes requests and collects the statistics", "Processing in Ireland (EU), worldwide delivery network"],
          ["WeatherAPI.com (Zoomash Ltd)", "Weather forecasts: receives only the city or rounded location from our server, not who you are", "United Kingdom"],
          ["Telegram", "Tells the controller about each new sign-up: receives your email", "Also outside the EU"],
        ] } },
      ] },
      { title: "Data outside the European Union", blocks: ["Supabase and Vercel are groups with companies outside the EU too, and may process some data, such as technical logs and support data, in the United States or other countries. In those cases GDPR safeguards apply: European Commission adequacy decisions or standard contractual clauses. You can ask us for more information."] },
      { title: "How long we keep it", blocks: [{ list: [
        "Account, wardrobe, looks and avatar: as long as you have the account. On the “My account” page you can delete everything yourself, immediately; if you ask by email, we do it within 30 days.",
        "Photos of deleted garments and replaced photos: kept so that you can undo, until the account is deleted or you ask us to remove them.",
        "Weather city: in a cookie in your browser, for one year at most.",
        "Sign-up alert with your email, in the controller's Telegram chat: 30 days at most.",
        "Technical logs: for the limited time set by the providers.",
      ] }] },
      { title: "Your rights", blocks: ["At any time you can ask to:", { list: [
        "know what data we hold and get a copy, including in a reusable format;",
        "correct or delete it;",
        "restrict its use or object to processing based on legitimate interest;",
        "withdraw consent to location, in your browser settings: what happened before remains lawful.",
      ] }, "Write to the email above, ideally from your account address: we reply within one month, free of charge.", `If you believe your data is not handled properly, you can complain to the Italian data protection authority (${GARANTE}) or to the authority in the country where you live.`] },
      { title: "Automated decisions and minors", blocks: ["Looks are suggested by automatic rules about colours, weather and clean garments: they have no legal or similarly significant effect on you. No data is currently sent to artificial intelligence services.", "Daily Fit is for people aged 14 or over. If your country's law sets a higher age, you need a parent's permission. We delete accounts of younger people."] },
      { title: "Changes", blocks: ["When we change this policy we update the date above. We tell you about important changes on the site or by email before they apply."] },
    ],
  },
  cookie: {
    title: "Cookies",
    lead: "Daily Fit only uses technical cookies and storage needed to work. No advertising and no tracking: that is why you don't see a banner.",
    sections: [
      { title: "Cookies", blocks: [{ table: { head: ["Name", "Purpose", "Duration"], rows: [
        ["sb-…-auth-token", "Keeps you signed in to your account", "Up to 400 days, or until you sign out"],
        ["fitday_city", "Remembers the city chosen for the weather, or your location rounded to about 1 km", "1 year"],
      ] } }] },
      { title: "Browser storage", blocks: ["This data stays on your device until you clear the site's data:", { table: { head: ["Name", "Purpose"], rows: [
        ["fitday-language", "Chosen language"],
        ["fitday-theme", "Light or dark theme"],
        ["fitday.wardrobe.view", "Wardrobe filters and sorting"],
        ["fitday-located-at", "When the location was last updated, so we don't ask every time"],
        ["fitday-cutout-v1", "Copy of your garments without background, to dress the avatar faster"],
      ] } }] },
      { title: "Statistics without cookies", blocks: ["On the home page we use Vercel Web Analytics and Speed Insights to count visits and measure speed. They store no cookies on your device. Visits are told apart by a code that changes every day, so you are not followed over time or on other sites."] },
      { title: "How to delete them", blocks: ["You can delete or block cookies and site data in your browser settings. Without the sign-in cookie you cannot stay signed in.", "If we ever use non-technical cookies, we will ask for your consent first."] },
    ],
  },
  terms: {
    title: "Terms of service",
    lead: "The rules for using Daily Fit. By creating an account you accept them.",
    sections: [
      { title: "Who runs Daily Fit", blocks: [{ owner: true }] },
      { title: "The service", blocks: ["Daily Fit is a digital wardrobe: you add your clothes, create a 3D avatar and get outfit ideas. The service is in beta: it may change, have errors or interruptions, and places may be limited. Keep a copy of photos you care about.", "The avatar and 3D garments are a representation: real colours, sizes and fit may differ. The weather is indicative too."] },
      { title: "Your account", blocks: [{ list: [
        "You must be at least 14.",
        "Use your own email and a strong password, and don't share them.",
        "If you think someone has accessed your account, change the password and write to us.",
      ] }] },
      { title: "Your photos", blocks: ["Photos and content remain yours. You only allow us to store, resize and process them so that you can use the service, for as long as you keep them on Daily Fit. We don't publish them or use them for advertising.", "Only upload images you have the right to use. Don't upload photos of other people without their permission."] },
      { title: "What is not allowed", blocks: [{ list: [
        "uploading illegal or offensive content, or content that infringes other people's rights;",
        "trying to access other people's accounts or bypass limits and protections;",
        "overloading the site or using it with automated programs without agreement.",
      ] }] },
      { title: "Plans and prices", blocks: ["The free plan needs no card and has the limits shown on the plans page.", "Daily Fit Pro is not on sale today: you cannot be charged. When it becomes available, before paying you will see the total price, duration, renewal, how to cancel and the terms of the 14-day right of withdrawal."] },
      { title: "Closing your account", blocks: ["You can stop at any time and delete your account on the “My account” page, or ask us at the email above. Deletion is permanent.", "We may suspend an account that breaks these rules or puts the service at risk. Where possible we tell you first and you can reply. If we shut Daily Fit down, we give reasonable notice so that you can save your data."] },
      { title: "Liability", blocks: ["We run Daily Fit with care, but during the free beta we cannot guarantee that it is always available or free of errors. Nothing in these rules limits liability for wilful misconduct or gross negligence, or the rights the law gives consumers."] },
      { title: "Law and changes", blocks: ["Italian law applies, together with the mandatory protections of the country where you live. Disputes with consumers are heard by the court where the consumer lives.", "We tell you about important changes beforehand, on the site or by email. If you disagree you can close your account."] },
    ],
  },
};

export const LEGAL: Record<Language, Record<LegalDoc, LegalText>> = { it, de, en };
