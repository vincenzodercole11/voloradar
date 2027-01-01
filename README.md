# VoloRadar — Trip Planner Completo (GitHub Pages + Supabase Multi-User)

Applicazione web per pianificare viaggi completi: **Voli, Hotel, Attrazioni/Attività e Itinerario giorno per giorno con calcolo del budget**.
Ospitata gratuitamente su **GitHub Pages** (`https://vincenzodercole11.github.io/voloradar/`) con supporto **multi-utente su Supabase** (Auth + Postgres + Row Level Security).

## Funzionalità
- **Voli**: ricerca Andata/Ritorno o Solo Andata, adulti + **bambini**, classe, filtri, ordinamento e link diretti precompilati verso **Google Flights, Skyscanner, Kayak, Kiwi.com**.
- **Hotel**: ricerca per destinazione, date, ospiti (adulti + bambini), camere e link diretti verso **Booking.com, Airbnb, Google Hotels, Expedia**.
- **Attrazioni & Attività**: selezioni curate per categoria con aggiunta diretta ai singoli giorni dell'itinerario e link verso **GetYourGuide, Viator, Tiqets, Civitatis**.
- **Il mio Viaggio**: budget totale automatico, programma giorno per giorno, esportazione/stampa PDF.
- **Multi-User Cloud Sync (Supabase)**: ogni utente può registrarsi/accedere e salvare più viaggi nel proprio account (protetti da RLS). Senza login funziona comunque in locale (`localStorage`).

## Setup GitHub Pages
1. Su GitHub vai in **Settings → Pages → Source** e seleziona **GitHub Actions**.
2. Ad ogni push su `main`, il workflow `.github/workflows/deploy.yml` esegue i test e pubblica `public/`.

## Setup Supabase Multi-User
1. Crea un progetto gratuito su [supabase.com](https://supabase.com).
2. Apri **SQL Editor** ed esegui il contenuto di [`supabase/schema.sql`](supabase/schema.sql).
3. Copia **Project URL** e **Anon Public Key** (da *Project Settings → API*):
   - Puoi salvarli nei **GitHub Repository Secrets** (`SUPABASE_URL`, `SUPABASE_ANON_KEY`) per iniettarli automaticamente in deploy, **oppure**
   - Inserirli direttamente nell'app cliccando **Accedi → Configurazione Supabase**.

## Test locali
```bash
npm test
```
