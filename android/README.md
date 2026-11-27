# FAST PURSE — Native Android (Kotlin + Jetpack Compose)

## Build & Run on a Physical Android Phone

1. Open **Android Studio** (Ladybug / 2024.2 or newer).
2. Click **File -> Open** and select this extracted `FastPurse` folder.
3. Wait for Gradle Sync to download dependencies (`Compose BOM`, `Room`, `SQLCipher`, `Security Crypto`, `Navigation Compose`).
4. On your physical Android phone:
   - Go to **Settings -> About Phone** and tap **Build Number** 7 times.
   - Open **Developer Options** and enable **USB Debugging**.
   - Connect your phone via USB and accept the debugging prompt.
5. Select your phone in Android Studio's device dropdown and click **Run (▶)**, or build an APK via **Build -> Build Bundle(s) / APK(s) -> Build APK(s)** (`app/build/outputs/apk/debug/app-debug.apk`).

## Features Included
- **Admin & Employee Login**: PBKDF2WithHmacSHA256 salted password hashing + first-run Master Admin creation.
- **Encrypted Offline Database**: Room + SQLCipher (`EncryptedSharedPreferences` key vault).
- **Daily EMI Collection**: Customer search by name/mobile, atomic balance deduction, receipt generation, and strict duplicate same-day EMI prevention (`@Index(value = ["customerId", "collectionDate"], unique = true)`).
- **Reports & Exports**: Daily, Monthly, and Employee-wise reports exported via Android `PdfDocument` and Excel `.xls` SpreadsheetML using `FileProvider`.
- **Hindi & English Support**: Full `values/strings.xml` + `values-hi/strings.xml` locale switching.
