# The printing programs

They print a shop's jobs when somebody presses Print in WeDesk: a program for Windows, and an app for shops that have only a phone. Both do the same and speak to the site in the same way. The [design](../docs/superpowers/specs/2026-12-30-one-click-printing-design.md) says why they are built like this.

| Folder | What |
| --- | --- |
| `app/` | **WeDesk Printer for Windows**: window, icon next to the clock, talks to the site, sends pages to the printer |
| `render/` | `render.exe`, a helper with low rights that draws the pages. A new one for every file |
| `shared/` | What the two say to each other |
| `test/` | Tests that run on Windows. `site.mjs` is the site as the programs see it, with the real code behind it |
| `android/core/` | **WeDesk Printer for Android**, everything that needs no Android: talks to the site and to printers (IPP) |
| `android/app/`, `res/` | The app around it: screen, background service, printer search, drawing in a process without rights |
| `android/jni/` | The bridge to PDFium, in C |
| `android/test/` | `core.test.mjs` runs on every computer with Java, `phone.test.mjs` on an emulated phone |

## Changing them

1. Change the source. If shops should get it, raise the version, always in two places. Windows: `Version` in `app/WeDeskPrinter.csproj` and `PROGRAM` in `src/lib/printer.ts`. Android: `versionName` and `versionCode` in `android/AndroidManifest.xml` and `APP` in `src/lib/printer.ts`.
2. Push. GitHub builds both and tries them out (**Actions, Printing programs**). Building works on a computer of your own too: `./printer/build.ps1` on Windows, `./printer/android/jni/build.sh arm64-v8a armeabi-v7a` and `./printer/android/build.sh` where the Android SDK and NDK are.
3. Bring the finished ones into `public/` and commit them together with the source:

   ```bash
   gh run download --name printer-windows-2022 --dir printer/build
   ```

   ```bash
   cp "printer/build/app/WeDesk Printer.exe" public/WeDesk-Printer.exe
   ```

   ```bash
   gh run download --name android-app --dir printer/android/build/unsigned
   ```

   The app still needs its signature, see below. The site offers it as soon as it is in `public/`. `npm test` fails when a program in `public/` was not built from this source.

Installed Windows programs notice a new version within a minute and replace themselves when nothing is printing. The Android app says that there is a new one, and its owner has to tap.

## The key of the Android app

Android installs an update only when it is signed with the same key as the version before. Whoever has the key can make updates for every phone, and without it nobody can, so it is not in this repository. This signs the app that GitHub has built and puts it into `public/`. The first time it makes the key and asks for a new password:

```bash
./printer/android/sign.sh
```

Keep the file `~/wedesk-printer.jks` and the password in two safe places that are not the same computer.

If the key is ever lost, every shop has to remove the app once and install the new one.

## PDFium

It opens files from strangers, so bring it up to date every few months, and at once when Google reports a fault that is being used. Take the newest release of [pdfium-binaries](https://github.com/bblanchon/pdfium-binaries/releases), without V8, and put its tag and the sha256 that GitHub shows next to each file into `build.ps1` and `android/jni/build.sh`. Then go through the steps above.

## What Windows and Android say about them

The Windows program has no paid signature. Windows warns when it is opened for the first time, and computers with Smart App Control refuse it. In the Microsoft Store both end, because Microsoft signs what is there. A developer account is free. The owner of WeDesk has to open it.

Android asks before it installs an app that does not come from its store. From 2027 on Google wants to know everybody who hands out such apps by name, also in India.

The app targets Android 16 (API 36). An app that targets Android 17 or later needs one more permission, `ACCESS_LOCAL_NETWORK`, before it may talk to a printer.

Phones that are short of memory end the app now and then. Mostly Android starts it again by itself, and when it does not, an exact alarm does, within a minute. That is what the permission `USE_EXACT_ALARM` is for. Google Play allows it only for clocks and calendars. An app for Google Play would have to do without it and insist on the battery permission instead, which also lets it come back.
