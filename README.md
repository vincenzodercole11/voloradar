# OurTrip

App web per organizzare viaggi di gruppo e tenere sotto controllo costi e date.
Gira su GitHub Pages (`https://vincenzodercole11.github.io/voloradar/`), senza build. Account e ricerca prezzi passano da Supabase.

## Cosa fa
- **Viaggio**: destinazione, date e gruppo; ogni elemento si cambia toccandolo.
- **Date flessibili**: confronta il prezzo del volo partendo fino a 3 giorni prima o dopo, a parità di notti.
- **Costi**: volo, hotel, attività e spese; totale, quota a persona e budget.
- **Monitoraggio**: segue l'offerta più economica o quella scelta, e mostra la variazione dalla prima rilevazione. Con "Salva e segui il prezzo" e un account, il server ricontrolla volo e hotel ogni giorno, anche ad app chiusa, e invia una notifica quando il prezzo seguito scende (almeno 5 € e 2%).
- **Account** (facoltativo): ritrova viaggi e gruppi su più dispositivi.

## Struttura (`public/js`)
| Percorso | Ruolo |
| --- | --- |
| `core/trip.js` | Regole del viaggio: costi, date, storico prezzi. Funzioni pure |
| `core/store.js`, `core/sync.js` | Salvataggio locale e sincronizzazione |
| `core/quotes.js` | Ricerche prezzi, cache, risultati in ritardo |
| `api.js`, `supabaseClient.js` | Accesso alla rete |
| `ui/` | Schermate e pannelli |
| `app.js` | Collega le parti |

## Configurazione
1. **GitHub Pages**: Settings → Pages → Source → GitHub Actions. Ogni push su `main` esegue i test e pubblica `public/`.
2. **Supabase**: esegui [`supabase/schema.sql`](supabase/schema.sql) nell'SQL Editor e salva `SUPABASE_URL` e `SUPABASE_ANON_KEY` nei secret del repository.
3. **Ricerca prezzi**: `supabase functions deploy routestack-proxy`, con i secret `ROUTESTACK_API_KEY` e `ROUTESTACK_API_SECRET`.
4. **Controllo giornaliero**: `supabase functions deploy price-watch --no-verify-jwt`, poi esegui [`supabase/price-watch.sql`](supabase/price-watch.sql) (contiene l'indirizzo del progetto). Le chiavi per le notifiche si creano da sole al primo uso.

## Test
```bash
npm test            # tutti
npm run test:unit   # regole, archivio, sincronizzazione
npm run test:e2e    # percorso completo in Chrome, con API simulate
```

## Licenza
Codice con licenza [MIT](LICENSE). Orari di treni e bus da [Transitous](https://transitous.org/sources/) (uso non commerciale), traduzioni da [MyMemory](https://mymemory.translated.net/), aeroporti da OurAirports (pubblico dominio).
