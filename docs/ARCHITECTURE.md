# Architecture

| Part | Choice | Why |
|---|---|---|
| App | React, TypeScript, Vite, Tailwind | One codebase for iPhone and desktop |
| Records on the device | IndexedDB (Dexie) | Logging works in a gym with no signal |
| Records in the cloud | Supabase: Postgres, sign-in, private storage | Relational data with per-row security |
| Calculations | Plain functions in `src/domain` | The same tested numbers feed screens and coach |
| AI | Supabase Edge Function `coach` calling Claude | The API key never reaches the browser |
| Barcodes | Phone camera + `barcode-detector`, then Open Food Facts | Works in Safari, which has no built-in detector |

## Records

Migrations in `supabase/migrations` are the source of truth. `src/data/schema.ts` checks the same shapes on the device.

- **Training:** program → template → template exercise; workout → workout exercise → set.
- **Nutrition:** food, recipe → ingredient, diary entry, water entry, nutrition goal (dated, so old days keep their old target).
- **Body:** body entry, check-in, progress photo.
- **Coach:** recommendation, coach message.
- **Person:** profile, preferences, goal.

Rules that protect history:

- A workout copies the exercise name and muscle, and a diary entry copies the nutrition values. Editing a template or food later cannot rewrite the past.
- Totals, records and estimated maximums are calculated when shown and never stored.
- Weight is stored in kg to six decimals, length in cm, volume in ml. Switching units changes only the display.
- Deleting marks a row as removed. Users cannot hard-delete rows.
- Every table has row-level security. Composite keys stop a row from pointing into another account.

## Sync

The device writes first, always. Each edit and its queue entry are saved in one transaction. `sync_push` applies an edit once however often it is retried, all of it or none of it. `sync_pull` pages through changes by server revision. If two devices edit the same row, the newest edit wins and the other version is kept in `sync_conflicts`.

Browsers commit to IndexedDB slightly after a keystroke, so numbers typed into a set are also noted synchronously and restored on open (`src/data/typed.ts`).

Each account has its own database on the device. Signing in moves records made before the account into it.

## Coach

`src/domain/progression.ts` decides: weight, reps, confidence and the reason. It holds or reduces the load when discomfort is recorded, and nothing changes until the person accepts. The AI only explains. `factsFor` picks the calculated facts a question needs, and only those are sent. Without AI, the app shows the facts themselves and says so.

## Environments

| | Data | Purpose |
|---|---|---|
| `--mode test` | Local Supabase | Automated tests |
| `--mode preview` | Labelled sample data in its own database | Design review |
| production build | The person's own | Real use, not created yet |
