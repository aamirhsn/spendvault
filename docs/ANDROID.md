# Fiscus for Android

The Android app wraps the same web app in a native shell (Capacitor 9) and adds:

- **Biometric unlock**: a random secret is sealed in the Android Keystore behind BiometricPrompt
  (fingerprint / face). The card vault's key is derived from it, just like Face ID on iPhone.
- **To-do reminders**: a notification at 9:00 on each open to-do's due date, and an app-icon badge
  with the number of open to-dos (a count on Samsung/OnePlus/Xiaomi launchers, a dot on Pixel).
- **Bank SMS**: Settings → Bank SMS → *Review* or *Auto-add*. New bank debit alerts are parsed on the
  phone, categorised by your SMS Rules and added as spends. A notification appears when a debit SMS
  arrives. Nothing is uploaded.
- No cloud backup of app data (use Fiscus's own encrypted export instead).

## Build

Requirements: JDK 21, Android SDK (platform 37, build-tools 37), Node 24.

```sh
echo "sdk.dir=/path/to/android-sdk" > android/local.properties
npm run android:apk
# → android/app/build/outputs/apk/release/app-release.apk (signed)
```

Release signing reads `android/keystore/key.properties` + `fiscus-release.jks`, which are **not in Git**.
Keep the keystore and its password safe: every future update must be signed with the same key,
or Android will refuse to install it over the existing app.

## Installing

The APK is meant for sideloading. On the phone: open the APK → allow "Install unknown apps" for the
browser/file manager when asked → Install. Play Protect may show a one-time "unknown developer" scan
prompt because the app isn't from the Play Store; choose *Install anyway* / *Scan app*.

Google Play only allows SMS-reading permissions for default SMS apps, so a Play Store listing would
need the SMS feature removed. Sideloaded installs are not affected.
