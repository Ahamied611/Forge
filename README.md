# FORGE

Personal nutrition, training and strength tracking with a coach that works from your own records. It is a web app you install on the iPhone Home Screen, not an App Store app.

**Status:** design approved, final visuals done (phase 5). Records stay on the device: no production database or AI key exists yet. See [docs/TESTING.md](docs/TESTING.md) for what is and is not verified, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it works.

## Run it

```sh
npm ci
npm run dev                      # on-device only: no account, no cloud
npx vite build --mode preview    # one HTML file with labelled sample data, for design review
```

With accounts and sync (needs Docker):

```sh
npx supabase start               # local Postgres, sign-in and storage, with every migration applied
npx vite --mode test             # uses the local stack through .env.test
```

## Test it

```sh
npm run typecheck
npm run test:unit                # calculations, storage and components
npm run test:integration         # needs `npx supabase start`; refuses to run against a hosted project
npx playwright test              # complete journeys at iPhone and desktop size; also needs the local stack
```

## Go live

1. Create a Supabase project, then `npx supabase link` and `npx supabase db push`.
2. For AI chat: `npx supabase secrets set ANTHROPIC_API_KEY=...`, then `npx supabase functions deploy coach`. The key stays on the server.
3. Host it on Vercel: import this repository; `vercel.json` holds the settings. For accounts and sync, set the two variables in `.env.example`, then redeploy. Without them FORGE runs on the device only.

**As an iOS app:** see [docs/IPHONE.md](docs/IPHONE.md). The project is in `ios/`; GitHub builds it with `.github/workflows/ios.yml`.

**As a web app on iPhone:** open the live address in Safari, tap Share, then Add to Home Screen. The camera scanner asks for permission on first use.
