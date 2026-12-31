# Mobile code guide

Rules for `apps/mobile`. They keep the app consistent with the web app and easy to change.

## Run it (debug)

```sh
yarn workspace @jobbuddy/api dev        # API on the laptop, port 4000
yarn workspace @jobbuddy/mobile start   # Metro
yarn workspace @jobbuddy/mobile reverse # phone → laptop ports 8081 and 4000
yarn workspace @jobbuddy/mobile android
```

`LIVE_API_URL` in `apps/mobile/.env` (copy `.env.example`) says where the API is. Never put secrets in it: the app bundle is readable.

## Layout

```
src/
├─ app/          App root, providers, error boundary
├─ navigation/   route types and the navigator (auth → setup → tabs + stack)
├─ features/<x>/ screens, their parts and api.ts (TanStack Query hooks)
├─ components/ui design-system pieces, used by every screen
├─ theme/        colours (light/dark, green or the phone's), spacing, radius, type, useTheme; motion.ts: curves, times, springs
├─ api/          axios client, query client, query keys, base URL
├─ store/        zustand slices (session)
├─ lib/          small helpers (format, form, storage)
└─ i18n/         i18next; English strings in i18n/en/, one namespace file per area
```

## Rules

- Imports use the `@mobile/…` alias or `@jobbuddy/shared`; never relative paths. The app may import only `shared` (no `db`, `core` or other apps).
- Every screen starts with `<Screen>` (safe areas, keyboard, pull to refresh, footer).
- Use `components/ui` (`Text`, `Button`, `TextField`, `Select`, …), not raw React Native text or inputs. No hard-coded colours: take them from `useTheme()`.
- No hard-coded strings: `tx('namespace.key')`, with the English text in `i18n/en/`.
- Forms: plain state plus the shared zod schema (`safeParse`), errors shown under the field (`lib/form.ts`). API field errors come back through `mergedErrors`.
- The title row (`Header`, or a `BackBar`) goes into `Screen` as its `header` and stays in place on every screen; descriptions, search, filters and buttons are content and scroll under it.
- Every query shows a loading skeleton, an empty state and an error state.
- Lists use `List` with `keyExtractor` (`rows="fade"` when rows can be removed); long screens are split into parts inside the feature folder.
- A row of a long list is a `memo` component that gets the item and callbacks made with `useCallback`, so typing or a refresh does not redraw rows that stayed the same. The space between cards is `RowGap`, not a component made in the screen.
- Icons come from `components/ui/icons`, which takes each one from its own file. Importing from `lucide-react-native` itself loads all 2,000 icons (the linter stops it).
- Animate `opacity` and `transform` only. An animated height, margin or padding lays out the whole page again on every frame. A long screen puts everything below its first part in `Later`, so the tap that opens it is answered at once.
- Interactive elements: `Touchable` (sinks under the finger; `sink={1}` with a `pressedStyle` for rows inside a card), at least 48dp (`TOUCH`) or `hitSlop`, an `accessibilityLabel` and role. Icon-only buttons use `IconButton`.
- Destructive actions ask first (`Alert.alert`); ones that can be taken back offer Undo in the toast instead. Outcomes show a toast from `@mobile/lib/toast`, which also taps in the hand (`lib/haptics.ts`).
- Motion: values come from `theme/motion.ts`, never written in a component. Tabs, search results and rows scrolling by do not animate. Nothing that moves may move under reduced motion: style transitions check `useReducedMotion()`, the rest follows the phone by itself.
- Gestures follow the finger and can be caught halfway (`Sheet`, `SwipeRow`). Everything a swipe does must also be reachable by a tap and by an accessibility action. Nothing that sends an email is ever on a swipe.

## Theme

`theme/look.ts` holds the colours in use; `useTheme()` and `useBrand()` (logo and splash) read them, so nothing else has to know which are chosen. Settings → Theme saves the choice in `store/preferences.ts`.

- **Phone colours** (Android 12+): `theme/phoneColors.ts` makes both themes from the phone's `system_accent1_*` colours. Samsung phones keep two palettes and give apps the Google-style one, so the app matches other apps there, not Samsung's own screens. A step that is hard to read on a ground it is used on is passed over. Colours with a meaning (sent, bounced, qualified) never change.
- **Icon and system splash:** Android draws these, so they live in `android/.../look/Look.kt` and the resources with `phone` in their name (`values-v31`, `mipmap-anydpi-v31`). Launchers that paint icons themselves (themed icons) use the `monochrome` drawing and their own colours instead. The icon is one of two launcher entries (`activity-alias`) in the manifest. Turning off the entry an app was opened with closes the app, so the switch is made when the user leaves. The activity itself is `AppActivity`; `.MainActivity` is the green entry and must keep that name, or icons on people's home screens disappear with an update.
- **Black background:** `onBlack()` changes the dark theme's background and cards, for any colour.

## About app and updates

`src/features/settings/about/` shows the build and updates the app from GitHub releases. `packages/shared/src/app-update.ts` picks the file uploaded last and compares it with the installed build: by SHA-256 on Android (the installed APK is the file that was downloaded), by build and upload time on iPhone. `update.ts` holds the state outside the screen, downloads into the cache folder `updates`, and keeps a file only when its hash matches. The native side is `JobBuddyAppInfo` (`android/.../about/`, `ios/JobBuddy/JobBuddyAppInfo.m`). The build time, commit and version code come from `android/app/build.gradle`; on iPhone the release workflow passes `JB_BUILT_AT` and `JB_COMMIT`.

## Embedded server (Node.js)

Local-mode builds run `apps/api` inside the app on Node.js 24, with [nodejs-mobile-react-native-reborn](https://www.npmjs.com/package/nodejs-mobile-react-native-reborn). Nothing in the Gradle files, the Podfile or the Xcode project is written by hand for it.

- **Bundle:** `scripts/build-backend.mjs` bundles `apps/api/src/embedded/main.ts` into `nodejs-assets/nodejs-project` (git-ignored). The library packs that folder into the app at build time, so rebuild the app after changing the server.
- **JS:** `src/backend/embedded.ts` starts it and sends the settings in the first message. It boots while the Python scraper is still starting, and the settings wait for the scraper's answer. Node.js runs once per app process: after it ends, only closing and reopening the app starts it again.
- **ICU:** keep the library's default `full` flavor. The server uses `Intl` (sending windows, country names) and `\p{…}` regexes, which `lite` leaves out.
- **DNS:** Android does not tell Node.js which DNS servers the phone uses, so `apps/api/src/embedded/dns.ts` sets public ones (Cloudflare, Google). The mail-server check still falls back to DNS over HTTPS where those are blocked.
- **iPhone:** JavaScript is only interpreted there and WebAssembly is very slow. Use Postgres: with a `pglite:` database the server does not start.
- **Downloads:** the first Android build and `pod install` fetch the Node.js library (about 80 MB and 40 MB) and keep it in a cache.

## Embedded scraper (Python worker)

Local-mode builds also run the Python scraper worker (`apps/scraper`, contract in `apps/scraper/CONTRACT.md`) inside the app, next to the embedded Node API. It is optional: the API calls it over `http://127.0.0.1:4100` (`SCRAPER_URL`, `SCRAPER_TOKEN`) and works without it.

- **JS:** `src/backend/scraper.ts` runs at the same time as Node.js boots (from `BackendGate`). It makes a random per-launch token, calls the native `JobBuddyScraper.start(4100, token)` (waits up to 10 s for `/v1/health`) and hands `SCRAPER_URL`/`SCRAPER_TOKEN` to `startEmbedded`, which merges them into the server env. No native module, an error or a timeout means no scraper env, and the API skips those sources.
- **Android:** Chaquopy (`com.chaquo.python`, Python 3.13, because Chaquopy's Android builds of Scrapy's native packages stop at 3.13; the build machine needs a `python3.13` on PATH for pip (`uv python install 3.13`), or pass `-PscraperBuildPython=/path/to/python3.13`). Scrapy 2.17 runs on the phone: `apps/scraper/constraints/android.txt` pins lxml, cryptography, zope.interface and pyOpenSSL to Chaquopy's ready-built versions. `android/build.gradle` reads `.api-mode.json` (written by `scripts/api-mode.js`) and applies the plugin only in local mode, so live builds carry no Python. Force it either way with `-PjobbuddyScraper=true|false`. Packages come from `apps/scraper/requirements.txt`; the Python source dir is `apps/scraper` minus tests and docs. ABI: arm64-v8a (debug adds x86_64). The Kotlin module lives in `android/app/src/scraper/java` and is compiled only when enabled; `MainApplication` loads it by name if present.
- **iOS:** CPython 3.14 iOS XCFramework (3.13+ works), vendored by `scripts/ios-python.sh` into `ios/Python` (git-ignored). `ios/JobBuddy/JobBuddyScraper.m` is the bridge: it initialises the interpreter with its home in the app bundle and puts the bundled `app` and `app_packages` on `sys.path`, points `SSL_CERT_FILE` at the bundled certifi bundle and calls `jobbuddy_scraper.server.start`. `scripts/ios-python-xcode.rb` wires the Xcode project once.
  **Scrapy on the iPhone:** the same Scrapy 2.17 as on Android. Its native packages (lxml, cryptography, cffi, zope.interface) have no usable iOS build on PyPI, so `scripts/ios-python-native.sh` compiles them from source, at the versions in `apps/scraper/constraints/ios.txt`, into `ios/python-build/wheels` (git-ignored, about 2 minutes, only when missing). It needs Rust (`rustup target add aarch64-apple-ios`) and `python3.14` on PATH. `ios-python.sh` runs it and installs the result into `ios/Python/app_packages.iphoneos`; the simulator uses `ios/Python/app_packages`, without Scrapy. Without Rust the app is built without Scrapy and the worker uses its built-in fetcher. Test changes to these packages on a real iPhone: it forbids things the simulator allows.
  To set up on a Mac:
  1. `PYTHON_APPLE_SUPPORT_URL=<archive url (.tar.gz or .zip) from THIRD_PARTY_NOTICES.md> apps/mobile/scripts/ios-python.sh`
  2. `ruby apps/mobile/scripts/ios-python-xcode.rb` (needs the `xcodeproj` gem that CocoaPods installs; with Homebrew CocoaPods run it as `GEM_HOME=$(brew --prefix cocoapods)/libexec ruby …`)
  3. `node apps/mobile/scripts/api-mode.js local`, then `cd apps/mobile/ios && pod install`
  4. Open `JobBuddy.xcworkspace`, select a team under Signing & Capabilities, build to a device or simulator. The "Process Python libraries" phase copies the standard library, `app` and `app_packages` into the bundle and signs the native modules.

  Live builds can skip all of this: without `ios/Python` the bridge rejects `start` and the app runs without the scraper.
