# VoloRadar — Comparatore Orari e Prezzi Voli

Applicazione web per confrontare orari, scali e prezzi dei voli interrogando in parallelo più API ufficiali lato server (tramite **Cloudflare Pages Functions**) e offrendo link diretti precompilati verso Google Flights, Skyscanner, Kayak, Momondo e Kiwi.com.

Nessuna autenticazione richiesta.

## Stack
- **Frontend**: HTML5, CSS3, Vanilla ES Modules (`public/`)
- **Backend Edge**: Cloudflare Pages Functions (`functions/api/search.js`)
- **Hosting & CI/CD**: GitHub + Cloudflare Pages (dominio fisso gratuito `*.pages.dev`)

## Avvio locale
```bash
npm install
npm run dev
```

## Test
```bash
npm test
```

## Deploy gratuito su Cloudflare Pages con dominio fisso

### Metodo 1: Integrazione Git nativa di Cloudflare (più semplice)
1. Accedi a **Cloudflare Dashboard** → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Seleziona questo repository GitHub (`voloradar`).
3. Imposta:
   - **Build command**: *(lascia vuoto)*
   - **Build output directory**: `public`
4. Clicca **Save and Deploy**. Otterrai un dominio fisso gratuito `https://voloradar.pages.dev` (o simile) con deploy automatico ad ogni `git push` su `main`.

### Metodo 2: GitHub Actions (`.github/workflows/deploy.yml`)
Aggiungi nei **Repository Secrets** su GitHub:
- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

## Collegare le API reali dei voli (opzionale)
Senza chiavi API, l'app funziona in **Modalità Demo** (dati simulati + link reali ai meta-motori).
Per attivare prezzi e orari reali, aggiungi una o più variabili d'ambiente in **Cloudflare Pages → Settings → Environment variables**:

- **Amadeus Self-Service (Consigliata, Free Tier)**:
  - `AMADEUS_CLIENT_ID`
  - `AMADEUS_CLIENT_SECRET`
  - `AMADEUS_ENV` (`test` oppure `production`)
- **Duffel API**:
  - `DUFFEL_API_TOKEN`
- **SerpApi (Google Flights)**:
  - `SERPAPI_KEY`
