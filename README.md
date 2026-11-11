# Pulse

Pulse è un’app per organizzare la vita di coppia e tenere insieme incontri, ricordi e attività condivise. Il progetto usa un’unica base di codice per l’app Android e la web app installabile, utilizzabile anche su iPhone.

## Cosa puoi fare

- Inviare un **Pulse** al partner, aggiungere un messaggio, rispondere e ritrovare gli avvisi nella cronologia.
- Proporre date, pianificare **incontri** e tappe, consultare il punto di incontro, tenere una lista per la valigia e registrare le spese.
- Salvare **ricordi** con foto, conservare desideri e ricorrenze e preparare capsule del tempo.
- Usare la **lavagna condivisa** in tempo reale, lasciare post-it sul Frigorifero, giocare insieme o in solitaria e condividere il proprio umore.
- Avviare un **check-in di arrivo** con promemoria per chi viaggia e un avviso al partner se l’arrivo resta da confermare.

## Come funziona

L’utente accede tramite Supabase Auth e viene associato a un profilo della coppia. L’app legge e aggiorna i dati attraverso Supabase. Le regole di accesso di PostgreSQL limitano la visibilità dei dati e i file privati vengono aperti tramite accesso autorizzato. Supabase Realtime sincronizza attività come la lavagna e aggiorna le schermate quando cambiano i dati condivisi. Le funzioni server gestiscono le notifiche, le operazioni pianificate e le chiamate ai servizi esterni.

| Tecnologia | Utilizzo |
| --- | --- |
| **Expo SDK 57, React Native, React e TypeScript** | Interfaccia condivisa fra Android e browser, con React Native Web per la web app. |
| **Expo Router** | Navigazione e percorsi definiti dai file in `src/app/`. |
| **Supabase** | PostgreSQL, Auth, Row Level Security, Storage, Realtime ed Edge Functions in Deno. |
| **Cloudflare Pages, manifest e service worker** | Hosting e installazione della web app, aggiornamento dei contenuti web e notifiche web push. |
| **Expo Application Services (EAS) e Firebase Cloud Messaging** | Build e aggiornamenti Android tramite EAS, con notifiche push tramite Expo e FCM. |
| **MOTIS e Transitous** | Ricerca e stima dei percorsi con i mezzi pubblici. |
| **ESLint, TypeScript e PGlite** | Analisi del codice e test locali, comprese le verifiche di regole SQL. |

## Avvio locale

Installa Node.js e npm, poi installa le dipendenze con `npm ci`.

### Demo senza account Supabase

```sh
npm run build:web -- --output-dir .feature-build/design-system-2-web
node scripts/serve-local-demo.cjs
```

Apri `http://127.0.0.1:4178/` e accedi con **admin / admin**. La demo usa dati fittizi e simula le operazioni di base nel browser. Realtime, notifiche e funzioni server richiedono un backend configurato.

### Collegamento a un backend

1. Copia `.env.example` in `.env.local` e imposta URL Supabase e chiave pubblica. Imposta la chiave VAPID pubblica se abiliti le notifiche web.
2. Configura Supabase Auth, profili, regole di accesso e archivi privati. Le migrazioni pubblicate partono da uno schema preesistente, quindi una nuova installazione richiede anche una baseline compatibile.
3. Esegui `npm run web` per lo sviluppo web. Per Android, configura un tuo progetto EAS e Firebase, fornisci `google-services.json` e avvia la build di sviluppo.

Conserva le chiavi di servizio e i segreti push nelle impostazioni server. Le variabili `EXPO_PUBLIC_*` sono leggibili nel codice distribuito al client.

## Struttura e verifiche

- `src/app/` contiene le rotte, `src/features/` le funzionalità e `src/components/` i componenti condivisi.
- `supabase/migrations/` contiene le modifiche SQL e `supabase/functions/` le funzioni server.
- `public/` contiene il manifest, il service worker e le icone della web app.
- `scripts/` contiene i comandi di supporto e i test.

```sh
npm run typecheck
npm run lint
npm run test:features
```

## Percorsi e licenze

Pulse calcola i percorsi quando l’utente lo richiede e distingue le tappe personali da quelle condivise. Il riferimento Ischia–Beverello di 33 km è una stima personale. I risultati del trasporto pubblico dipendono dai dati disponibili presso il fornitore.

Il codice pubblico è distribuito con [licenza MIT](LICENSE). L’uso dell’[API pubblica di Transitous](https://transitous.org/api/) è soggetto alle condizioni del servizio. I dati cartografici e di trasporto seguono le licenze delle [fonti Transitous](https://transitous.org/sources/) e di [OpenStreetMap](https://www.openstreetmap.org/copyright).
