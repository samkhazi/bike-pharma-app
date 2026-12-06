# Bike Pharma mobile app

The app shows bikepharma.com's app screens (/app.html: login, shop, bills, warranty) inside its own app: no
Chrome, no address bar, no "Running in Chrome" note. Logins and data come from the server as on the website.

## Android (android/, version 2 onwards)

- Its own app (Java, Android WebView), package `com.bikepharma.app` (the same app on Play since Nov 2026).
  Raise versionCode/versionName in android/app/build.gradle for every Play upload.
- Opens at once: app.html is kept on the phone. The copy built into the app (tools/seed.mjs puts the live
  app.html, its ETag and its Google fonts into android/app/src/main/assets; the GitHub build runs it) is used
  until a newer one has come from bikepharma.com. On every open (and on return after 5 minutes) the app asks
  the server only "has it changed?" (If-None-Match); a changed app.html is downloaded in the background and
  shown on that open when it arrives within the first seconds, else on the next open. A downloaded copy that
  does not draw a screen is dropped and never used again (AppCopy.java). A Play update drops older downloads.
  So website updates reach the app without a store upload; a store version is needed only for the app itself
  (Java, icon, permissions).
- Phone features the app screens use (assets/bridge.js + Java): print and save bills (BPNative.print, the
  phone's print screen / Save as PDF), files into Downloads/Bike Pharma, share, copy, voice search (the phone's
  speech recognizer behind SpeechRecognition), OTP from the SMS (Google SMS User Consent behind
  navigator.credentials.get({otp})), camera for the scanner and photos, location, Back closes a sheet first.
  Calls, WhatsApp, UPI apps and maps open in their own apps; other bikepharma.com pages (privacy, delete
  account) and payment pages open in a window over the app.
- Deep links: https://bikepharma.com/app... opens in the app (assetlinks.json on the website lists the keys).
- Build: GitHub Actions (.github/workflows/android.yml) on every push to this branch. Files land on branch
  `app-builds` (one commit, replaced each build):
  - BikePharma-test.apk: signed with the test key android/app/debug.keystore (NOT secret, password
    `android`). For checking on phones only, never for Play.
  - BikePharma-play.aab (+ .apk): signed with the Play upload key (SHA-256 70:57:90:E1:...:C7:01:9F) from the
    secrets BP_UPLOAD_KEYSTORE_B64, BP_UPLOAD_STORE_PASSWORD, BP_UPLOAD_KEY_ALIAS, BP_UPLOAD_KEY_PASSWORD.
    The key is never committed or sent in chat.
  - test/: the test APK opened on an Android 15 emulator (pictures, open times, a self-update check).
- Local build with the Android SDK: `node tools/seed.mjs android/app/src/main/assets && cd android && ./gradlew assembleDebug`

## iPhone

Branch `ios-app` (Swift, WKWebView), built by its own GitHub workflow.

## Icons (store/)

icon.png, maskable.png (launcher icon), monochrome.png, play-store-icon-512.png (Play listing). Made from
Sam's logo zip (png/Bike Pharma Automobiles-07 and -09).
