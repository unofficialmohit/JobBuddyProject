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
├─ theme/        colours (light/dark), spacing, radius, type, useTheme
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
- Every query shows a loading skeleton, an empty state and an error state.
- Lists use `FlatList` with `keyExtractor`; long screens are split into parts inside the feature folder.
- Interactive elements: `Pressable` with `android_ripple`, at least 48dp (`TOUCH`) or `hitSlop`, an `accessibilityLabel` and role. Icon-only buttons use `IconButton`.
- Destructive actions ask first (`Alert.alert`). Successes show a toast (`sonner-native`).
