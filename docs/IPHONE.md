# Install FORGE as an iOS app, free

Apple only runs signed apps. A free Apple Account can sign FORGE for your own iPhone. The signature lasts **7 days**. After that the app keeps its data but does not open until it is installed again.

## From a Mac with Xcode

1. In Xcode, open **Settings > Accounts** and sign in with your Apple Account. Connect the iPhone with a cable, unlock it and tap **Trust**.
2. On the iPhone, open **Settings > Privacy & Security > Developer Mode**, turn it on, restart, and confirm **Turn On** after unlocking.
3. In the project folder, run `npm ci` and `npm run build:ios`, then open `ios/App/App.xcodeproj`. Under **Signing & Capabilities**, choose your Personal Team. Pick the iPhone and press **Run**.
4. The first time, open **Settings > General > VPN & Device Management** on the iPhone, tap your Apple Account and trust it. The iPhone must be online.

## Every 7 days

Repeat step 3 with the **same Apple Account** and bundle ID `com.ahamied611.forge`. **Do not delete the app first.** Deleting it deletes your records. Make a **Full backup** in FORGE's Settings once a week and save it to iCloud Drive.

## Garmin and Apple Health

In Garmin Connect, turn on Apple Health under **Settings > Connected Apps**. In FORGE, open **Settings** and tap **Connect Apple Health**. FORGE reads steps, sleep, resting heart rate and weight, and never writes. HRV, stress and Body Battery do not pass through Apple Health.
