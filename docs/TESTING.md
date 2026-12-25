# Testing report

Prototype, 25 December 2026. Tests were written first, seen failing, then made to pass. No test has been skipped, disabled or deleted.

| Suite | Tests | Passed | Failed |
|---|---|---|---|
| Calculations, storage, services, components | 221 | 221 | 0 |
| Database, security and sync on a real local Postgres | 52 | 52 | 0 |
| Complete journeys in Chromium (iPhone size and desktop) | 32 | 32 | 0 |
| **Total** | **305** | **305** | **0** |

The database suite includes all 15 acceptance checks from the specification: `tests/integration/acceptance.test.ts`.

## Faults the tests found

| Fault | Fix |
|---|---|
| A number typed just before closing the app could be lost (about 1 run in 6 under load) | Typed values are noted synchronously and restored. 24 of 24 repeats pass |
| 135 lb came back as 61.24 kg instead of 61.23 kg | Weights are stored to six decimals |
| An accepted recommendation did not show until reload | Live queries now track every table they read |
| Starting a workout could return to the Train page | The workout screen reads its own state |
| Correcting a drink measured per serving turned its milliliters into grams | The form keeps the unit, with a regression test |
| The page behind an open sheet could scroll | The page is locked while a sheet is open, with a regression test |
| With the keyboard up, dragging a sheet's title moved the page behind | Only the lists inside a sheet accept drags. Checked in the iPhone simulator; Chromium has no such keyboard, so there is no automatic test |
| The camera screens had no visible frame, light button background or shutter, because the theme has no plain white or black | Both colors added. Seen in a screenshot with a stand-in camera |
| With the page locked, iOS placed a sheet behind the keyboard | The sheet is measured from the root height, with a regression test. Found in the iPhone simulator |
| Long exercise names widened the page on phones | Fixed, with a regression test |

## Tests that were changed

- **Unit storage test:** it pinned four decimals, which was the cause of the 61.24 kg fault. It now requires six.
- **Set, search and unit-switch journeys:** selectors became more specific because two elements carried the same text. What they check is unchanged.
- **Train journeys:** Train is now a workout log with routines on their own tab, so the shared step that opens the routine editor goes through that tab first. What they check is unchanged.
- **Barcode journey:** it looked for the words "Open Food Facts" as the mark on a found product. That mark now reads "Not verified" with the source below it, as requested, and the test checks both.
- **Control size check:** it now waits for animations to finish, because it measured links while they were still sliding in. The minimum size is unchanged.

## Checked by hand

- Every main screen by screenshot, at iPhone and desktop size, with sample data.
- The `coach` function in Deno: 401 without a valid sign-in, 400 for a bad request, 503 without an AI key.

- Live Open Food Facts lookups on 25 December 2026: five real barcodes and one search returned products through the app's own code. Automated tests use stubbed replies, so they do not depend on that service. Its data is entered by volunteers and can be wrong: one test barcode belongs to a pen and came back as a seasoning. The app shows the source and lets you correct values.

## Not verified

- **A real iPhone.** Safari, Home Screen install, camera, rest-timer sound and notifications have not been tried on a device.
- **A real AI answer** through the `coach` function. There is no key yet. It also has not run inside Supabase's own runtime.
- **Production accounts and sync.** The live app (https://forge-six-umber-72.vercel.app) runs on the device only. On 25 December 2026 it loaded, logged a workout and reopened offline with no errors, in Chromium at iPhone size.
- **Progress photo upload from the screen** to cloud storage. The storage privacy rule itself is tested.

## Known limitations

- iPhone web apps are paused in the background, so the rest timer keeps correct time but may not alert while the phone is locked.
- Apple Health, and calories from steps, need the iOS app. Web apps cannot read Apple Health.
- Food search uses search.openfoodfacts.org, because the main Open Food Facts site forbids searching while typing. The iOS app asks it through iOS, since the service only answers known web addresses.
- Playwright runs Chromium. Safari can lay out differently: it showed food search almost closed, which only the iPhone simulator caught.
- "Verified" means official USDA values (FoodData Central, bundled with the app by `scripts/usda-foods.py`). Open Food Facts products always say "Not verified".
- Reading a nutrition label from a photo needs the iOS app: Apple's text recognition does it on the phone. It fills in the form and never saves by itself. Misread numbers are possible, so the form asks for a comparison with the label.
- Repeated screens are not virtualised. Speed was checked with 13 weeks of records, not years.

## iPhone checklist, once there is a live address

1. Open it in Safari, tap Share, Add to Home Screen, and open it from the icon.
2. Log two sets, close the app from the app switcher and reopen. Both sets are still there.
3. Turn on airplane mode, log a set, turn it off. Sync finishes in Settings.
4. Scan a packaged food. Compare the values with the label.
5. Start a rest timer and lock the phone for a minute. The remaining time is right on return.
