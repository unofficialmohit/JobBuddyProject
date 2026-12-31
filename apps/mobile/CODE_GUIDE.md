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
├─ navigation/   route types, the navigator (auth → setup → tabs + stack), the tab bar and its animated icons
├─ features/<x>/ screens, their parts and api.ts (TanStack Query hooks)
├─ components/ui design-system pieces, used by every screen
├─ theme/        colours (light/dark, 18 colours or the phone's), spacing, radius, type, useTheme; glass.ts: how glass looks; motion.ts: curves, times, springs
├─ api/          axios client, query client, query keys, base URL
├─ store/        zustand slices (session)
├─ lib/          small helpers (format, form, storage)
└─ i18n/         i18next; English strings in i18n/en/, one namespace file per area
```

## Rules

- Imports use the `@mobile/…` alias or `@jobbuddy/shared`; never relative paths. The app may import only `shared` (no `db`, `core` or other apps).
- Every screen starts with `<Screen>` (safe areas, keyboard, pull to refresh, footer).
- The button that sends a form is a `FormFooter`, never a `Button` at the end of the page: it stays at the bottom of the screen, on top of the keyboard while someone types, and says right above it what went wrong (`formError`). It works from anywhere inside a `Screen` or a `ContactSheet`, one at a time. Small actions that belong to one field or row stay next to it.
- Use `components/ui` (`Text`, `Button`, `TextField`, `Select`, …), not raw React Native text or inputs. No hard-coded colours: take them from `useTheme()`.
- No hard-coded strings: `tx('namespace.key')`, with the English text in `i18n/en/`.
- Forms: plain state plus the shared zod schema (`safeParse`), errors shown under the field (`lib/form.ts`). API field errors come back through `mergedErrors`.
- Pages are plain rows on paper with a thin line under each (`Row`, `Facts`, `FoldSection`), not a stack of cards. A box means one thing: you can type in it or press it. (The preview of a template is the one exception, because it shows a real mail.)
- `Section` titles a part of a page: `rows` when rows follow, `quiet` (a small grey name) where the rows speak for themselves, as in the settings.
- What you press or type in is glass (see Glass below); rows and text never are.
- One `primary` button per page. `ghost` is words in the app's colour, `danger` red words for what takes something away; `edge` lines such a button up with the page. Buttons side by side go into a `GlassGroup`. A button gets an icon only for what its words cannot say: it leaves the app, it adds one more, the mark a job then carries.
- Skills and keywords are a line of words (`WordList`), not chips. A state (already emailed, paused) is coloured words, not a badge.
- While something loads, `ListSkeleton` or `FormSkeleton` stands in the shape of what comes; when it fails, `LoadError` says why and offers another try.
- The title row (`Header`, or a `BackBar`) goes into `Screen` as its `header` and stays in place on every screen; descriptions, search, filters and buttons are content and scroll under it.
- Every query shows a loading skeleton, an empty state and an error state.
- Lists use `List` with `keyExtractor` (`rows="fade"` when rows can be removed); long screens are split into parts inside the feature folder.
- A row of a long list is a `memo` component that gets the item and callbacks made with `useCallback`, so typing or a refresh does not redraw rows that stayed the same. What there is to know about a list goes under its last row as a `ListNote`.
- Icons come from `components/ui/icons`, which takes each one from its own file. Importing from `lucide-react-native` itself loads all 2,000 icons (the linter stops it).
- Animate `opacity` and `transform` only. An animated height, margin or padding lays out the whole page again on every frame. A long screen puts everything below its first part in `Later`, so the tap that opens it is answered at once.
- Interactive elements: `Touchable` (sinks under the finger; `sink={1}` with a `pressedColor` for rows as wide as the page) or `PressableGlass` (swells and lights up), at least 48dp (`TOUCH`) or `hitSlop`, an `accessibilityLabel` and role. Icon-only buttons use `IconButton`.
- Destructive actions ask first with `askFirst` (`ConfirmModal`: a popup in the middle of the page, not a sheet, and never React Native's `Alert`): the title is the question, the text says what happens, and the button repeats what it does instead of saying OK; ones that can be taken back offer Undo in the toast instead. Outcomes show a toast from `@mobile/lib/toast`, which also taps in the hand (`lib/haptics.ts`).
- Motion: values come from `theme/motion.ts`, never written in a component. The pages of the tabs, search results and rows scrolling by do not animate. Nothing that moves may move under reduced motion: style transitions check `useReducedMotion()`, the rest follows the phone by itself.
- Gestures follow the finger and can be caught halfway (`Sheet`, `SwipeRow`). Everything a swipe does must also be reachable by a tap and by an accessibility action. Nothing that sends an email is ever on a swipe.

## Speed

- React Compiler (`babel.config.js`) lets a component draw again only the parts whose values changed. It skips a component that switches off a hooks lint rule, so avoid that. `memo` is needed only there and for the rows of a list.
- What is typed stays in the smallest component that needs it: `SearchField` keeps the letters and hands the page the finished search.
- While something slides in, nothing new is built: a sheet starts to move once its window is drawn (`onceSteady`), and its `SheetList` adds rows only when the sheet has arrived.
- zod runs all its languages when it is imported. The app has its own texts, so `metro.config.js` leaves them out.
- After a change to `babel.config.js` or `metro.config.js`, start Metro once with `--reset-cache`.
- Metro's `experimentalImportSupport` stays off. It would save 160 KB, but a library that changes an exported variable later (as `nitro-core` does) then keeps handing out the old value, and only a release build shows it.

## App size

- **Native libraries** are compressed in the APK (`useLegacyPackaging`): a download of about half the size. Android unpacks them on installing, so the app takes a little more room on the phone. The JS bundle stays uncompressed, because Hermes reads it straight from the APK.
- **Languages:** `localeFilters` in `android/app/build.gradle` keeps the libraries' texts in the app's languages only. A new language in `src/i18n` needs its code there.
- **Python packages:** `apps/scraper/constraints/unused.txt` lists the parts the worker never loads. Both platforms leave them out. After a package update, run the worker's tests against a folder without them.
- **Check:** `python3 apps/mobile/scripts/check-apk.py <apk>` shows what an APK is made of and stops the release when a native library is not ready for phones with 16 KB memory pages. Three of lxml's libraries exist only for 4 KB pages; `pageSizeCompat` in the manifest covers them.

## Glass

`Glass` (`components/ui/Glass.tsx`) takes the place of the `View` around something. On iOS 26 and later it is the phone's own Liquid Glass (`@callstack/liquid-glass`); on Android and older iPhones that library shows nothing, so the same look is drawn (`theme/glass.ts`). Nothing else has to know which of the two it is.

- `Button`, `IconButton`, `TextField`, `Select`, `ToggleChips`, `Segmented`, `MenuButton` and `Sheet` use it already. For something new to press, take `PressableGlass`.
- `GlassGroup` goes around buttons that stand side by side, and is built into `Header`, `BackBar` and the footer of `Screen`. In it every button is glass, also `ghost`, `danger` and icon buttons; alone, those three are bare. Real glass in a group is drawn together, so neighbours flow into each other.
- No glass in the rows of a long list (each piece costs drawing time) and none on glass: what lies on a sheet is drawn by `PaneContent`.
- Never give glass `flexGrow`: in a strip that scrolls sideways nothing stops it, and a button becomes as tall as the page.
- Android blurs a wide `boxShadow` again on every frame in which something near it moves. Draw it once and keep it (`renderToHardwareTextureAndroid`, see `TabBar.tsx`) or leave it out.
- Real glass disappears inside anything see-through. Do not fade it in or dim it with `opacity`; `useRealGlass()` tells when that matters.

## Tab bar

The tabs are the phone's own container (`react-native-bottom-tabs`) without its bar, which shows only still pictures. `navigation/TabBar.tsx` floats over the pages instead, and `BottomSpace` tells `Screen` and `List` how much of a page it covers. Each icon (`TabIcon.tsx`) is an outline that fills in as the highlight arrives, then plays its own short scene (shapes and scenes are in `@jobbuddy/shared/motion`, because the web has the same icons; `theme/poses.ts` plays them): only when its tab opens, not when the open tab is tapped again. All of it runs on the thread that draws, so it does not wait for the page behind it, with React Native's own `Animated` and `useNativeDriver`: Reanimated goes through the layout of the whole app on every frame, too much for a dozen views that move while a page is being built. Only `opacity` and `transform` may move there.

## Splash

`src/app/Splash.tsx` takes over from the phone's own start-up screen without a visible change: the case opens, letters and applications fly out and become part of the wallpaper, and it snaps shut. A slow start makes it hop now and then; when the app is ready it leaves.

- **Movement:** `splashMotion.ts` has every pose by the time in ms, `theme/poses.ts` turns them into native animations, as in the tab bar. Only `opacity` and `transform` may move. The app never waits for the whole scene, only until the case is shut (`SHUT`, 0.66 s), and that is usually over before the server answers.
- **Drawings:** `splashArt.ts`. The wallpaper is one single path, so it costs one view; what flies out has a view each. They are only lines in the logo's colour, so they fit every colour of Settings, Theme.
- **Hand-over on Android:** from Android 12 on the phone draws the logo at 288 dp when it has no background of its own (240 before), and `MARK` follows that. `look/StartScreen.kt` keeps the start-up screen until the splash is there; otherwise an empty window shows in between. `SafeAreaProvider` needs its `initialMetrics` for the same reason.
- Not for the splash: `needsOffscreenAlphaCompositing` while it fades. The extra full-screen layer costs a picture right when the first page appears.

## Theme

`theme/look.ts` holds the colours in use; `useTheme()`, `useBrand()` (logo) and `useSplashBrand()` read them, so nothing else has to know which are chosen. Settings → Theme saves the choice in `store/preferences.ts`.

- **Default:** teal (`DEFAULT_COLOR`), first on the Theme screen. Until 1.0.9 it was green, and a default is saved along with any other choice; `migrate` in `store/preferences.ts` turns a saved earlier default into the new one once.
- **Palettes:** green is drawn by hand (`packages/shared/src/look/colors.ts`). The other colours (`palettes.ts` beside it) and the phone's own (Android 12+, `system_accent1_*`) come as 11 steps from light to dark, and `tones.ts` makes both themes from them. A step that is hard to read on a ground it is used on is passed over. Colours with a meaning (sent, bounced, qualified) never change.
- **Bright palettes** (`isBright`: sky blue, mint, lime, yellow, peach) are too light for white words. Buttons, icon and splash show the bright step itself with dark words and a dark logo on it, while words and icons on a page take a deeper step. So an area in the app's colour is `fill` with `onFill` on it, and anything drawn on a page is `primary`.
- **Phone's colour on Samsung:** these phones keep two palettes and give apps the Google-style one, so the app matches other apps there, not Samsung's own screens.
- **Icon and system splash** (Android 12+): Android draws these, so they live in `android/.../look/` and in resources named after the colours. Each colour has a launcher entry (`activity-alias`) in the manifest, and one is on. Turning off the entry an app was opened with closes the app, so the switch is made when the user leaves. The activity itself is `AppActivity`; the names of the entries must stay, or icons on people's home screens disappear with an update. `.MainActivity` is the one a fresh install starts with, in the default colour. Launchers that paint icons themselves (themed icons) use the drawing with their own colours. On older Android and on the iPhone, icon and splash keep the default colour.
- **Black background:** `onBlack()` changes the dark theme's background and cards, for any colour.
- **Another default colour** needs `DEFAULT_COLOR`, `LookColor.DEFAULT`, the plain `AppTheme` and `LaunchTheme`, `launch_background.xml`, `mipmap-anydpi-v26/`, the icon pictures (`mipmap-*dpi/`, and `AppIcon` and `LaunchMark` on the iPhone) and `LaunchScreen.storyboard`.
- **A new colour** needs its steps in `packages/shared/src/look/palettes.ts` (the web follows by itself), a name in every `i18n/*/manageArea.ts`, and on Android: `LookColor.kt`, `values/palettes.xml`, `values-night/palettes.xml`, `values/mipmaps.xml`, `values-v31/styles.xml`, `mipmap-anydpi-v31/ic_launcher_<name>.xml` and an entry in the manifest.

## About app and updates

`src/features/settings/about/` shows the build and updates the app from GitHub releases. `packages/shared/src/app-update.ts` picks the file uploaded last and compares it with the installed build: by SHA-256 on Android (the installed APK is the file that was downloaded), by build and upload time on iPhone. `update.ts` holds the state outside the screen, downloads into the cache folder `updates`, and keeps a file only when its hash matches. The native side is `JobBuddyAppInfo` (`android/.../about/`, `ios/JobBuddy/JobBuddyAppInfo.m`). The build time, commit and version code come from `android/app/build.gradle`; on iPhone the release workflow passes `JB_BUILT_AT` and `JB_COMMIT`.

## Embedded server (Node.js)

Local-mode builds run `apps/api` inside the app on Node.js 24, with [nodejs-mobile-react-native-reborn](https://www.npmjs.com/package/nodejs-mobile-react-native-reborn). Nothing in the Gradle files, the Podfile or the Xcode project is written by hand for it.

- **Bundle:** `scripts/build-backend.mjs` bundles `apps/api/src/embedded/main.ts` into `nodejs-assets/nodejs-project` (git-ignored). The library packs that folder into the app at build time, so rebuild the app after changing the server. The bundle is minified, with the names kept for the logs.
- **Start:** Node.js keeps its compiled code in the cache folder and starts faster with it. It writes that only on exit, which a phone never lets it do, so `main.ts` writes it once the server is up.
- **JS:** `src/backend/embedded.ts` starts it and sends the settings in the first message. It boots while the Python scraper is still starting, and the settings wait for the scraper's answer. Node.js runs once per app process: after it ends, only closing and reopening the app starts it again.
- **ICU:** keep the library's default `full` flavor. The server uses `Intl` (sending windows, country names) and `\p{…}` regexes, which `lite` leaves out.
- **DNS:** Android does not tell Node.js which DNS servers the phone uses, so `apps/api/src/embedded/dns.ts` sets public ones (Cloudflare, Google). The mail-server check still falls back to DNS over HTTPS where those are blocked.
- **iPhone:** JavaScript is only interpreted there and WebAssembly is very slow. Use Postgres: with a `pglite:` database the server does not start.
- **Downloads:** the first Android build and `pod install` fetch the Node.js library (about 80 MB and 40 MB) and keep it in a cache.

## Embedded scraper (Python worker)

Local-mode builds also run the Python scraper worker (`apps/scraper`, contract in `apps/scraper/CONTRACT.md`) inside the app, next to the embedded Node API. It is optional: the API calls it over `http://127.0.0.1:4100` (`SCRAPER_URL`, `SCRAPER_TOKEN`) and works without it.

- **JS:** `src/backend/scraper.ts` runs at the same time as Node.js boots (from `BackendGate`). It makes a random per-launch token, calls the native `JobBuddyScraper.start(4100, token)` (waits up to 10 s for `/v1/health`) and hands `SCRAPER_URL`/`SCRAPER_TOKEN` to `startEmbedded`, which merges them into the server env. No native module, an error or a timeout means no scraper env, and the API skips those sources.
- **Android:** Chaquopy (`com.chaquo.python`, Python 3.13, because Chaquopy's Android builds of Scrapy's native packages stop at 3.13; the build machine needs a `python3.13` on PATH for pip (`uv python install 3.13`), or pass `-PscraperBuildPython=/path/to/python3.13`). Scrapy 2.17 runs on the phone: `apps/scraper/constraints/android.txt` pins lxml, cryptography, zope.interface and pyOpenSSL to Chaquopy's ready-built versions. `android/build.gradle` reads `.api-mode.json` (written by `scripts/api-mode.js`) and applies the plugin only in local mode, so live builds carry no Python. Force it either way with `-PjobbuddyScraper=true|false`. Packages come from `apps/scraper/requirements.txt`, without the parts in `constraints/unused.txt`; the Python source dir is `apps/scraper` minus tests and docs. ABI: arm64-v8a (debug adds x86_64). The Kotlin module lives in `android/app/src/scraper/java` and is compiled only when enabled; `MainApplication` loads it by name if present.
- **iOS:** CPython 3.14 iOS XCFramework (3.13+ works), vendored by `scripts/ios-python.sh` into `ios/Python` (git-ignored). `ios/JobBuddy/JobBuddyScraper.m` is the bridge: it initialises the interpreter with its home in the app bundle and puts the bundled `app` and `app_packages` on `sys.path`, points `SSL_CERT_FILE` at the bundled certifi bundle and calls `jobbuddy_scraper.server.start`. `scripts/ios-python-xcode.rb` wires the Xcode project once.
  **Scrapy on the iPhone:** the same Scrapy 2.17 as on Android. Its native packages (lxml, cryptography, cffi, zope.interface) have no usable iOS build on PyPI, so `scripts/ios-python-native.sh` compiles them from source, at the versions in `apps/scraper/constraints/ios.txt`, into `ios/python-build/wheels` (git-ignored, about 2 minutes, only when missing). It needs Rust (`rustup target add aarch64-apple-ios`) and `python3.14` on PATH. `ios-python.sh` runs it and installs the result into `ios/Python/app_packages.iphoneos`; the simulator uses `ios/Python/app_packages`, without Scrapy. Without Rust the app is built without Scrapy and the worker uses its built-in fetcher. Test changes to these packages on a real iPhone: it forbids things the simulator allows.
  To set up on a Mac:
  1. `PYTHON_APPLE_SUPPORT_URL=<archive url (.tar.gz or .zip) from THIRD_PARTY_NOTICES.md> apps/mobile/scripts/ios-python.sh`
  2. `ruby apps/mobile/scripts/ios-python-xcode.rb` (needs the `xcodeproj` gem that CocoaPods installs; with Homebrew CocoaPods run it as `GEM_HOME=$(brew --prefix cocoapods)/libexec ruby …`)
  3. `node apps/mobile/scripts/api-mode.js local`, then `cd apps/mobile/ios && pod install`
  4. Open `JobBuddy.xcworkspace`, select a team under Signing & Capabilities, build to a device or simulator. The "Process Python libraries" phase copies the standard library, `app` and `app_packages` into the bundle and signs the native modules.

  Live builds can skip all of this: without `ios/Python` the bridge rejects `start` and the app runs without the scraper.
