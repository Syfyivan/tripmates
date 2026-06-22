# Tripmates

Tripmates is a lightweight Expo app for a small group of friends to build a private city-by-city travel library: ideas, practical guides, day plans, and post-trip memories all live under each city card.

## Current MVP

- One Expo / React Native codebase for iOS and Android.
- City-card home screen with a detail page for each city.
- Four travel boards: ideas, guides, itinerary, and memories.
- A short in-app usage guide for the city-first workflow.
- Inspiration entries can store a Xiaohongshu/Douyin source link plus a short note for later Codex整理.
- Guide entries can be generated from the current city's inspiration board as a day-by-day draft.
- Guide entries can store a Feishu/Lark document link as their source.
- Itinerary entries can be generated from the current city's guide board and linked guide documents.
- Itinerary entries can carry a calendar date and the itinerary board renders them as a day-by-day timeline (Day 1, Day 2, ...), with unscheduled items grouped at the end.
- Any entry can record a cost (and who paid); the city shows a budget summary with the total, a per-tag breakdown, and an AA settle-up — how much each person paid, their balance, and who should transfer what to square up.
- Each city has a packing checklist with add, check-off progress, and delete (kept on-device for now; not yet synced).
- Memory entries can hold photos: the data model, on-device storage, sync-preservation, and thumbnail rendering are in place; picking from the album turns on after a one-step install (see "Photos" below).
- Any entry can record a place (a name or `lat,lng`); the card shows a "在地图打开" button that launches the system maps app. An embedded map view is a follow-up (see "Maps" below).
- A city can be exported to Markdown (budget, the dated itinerary timeline, every board, and the packing list) and sent through the system share sheet.
- Seed city cards for Xinjiang and Guangxi.
- Local persistent card creation with AsyncStorage.
- Entries can be edited in place and any entry kind can be deleted; cities can be removed locally too.
- Each board has a keyword search box and tag filter for finding entries as a city grows.
- Stored local data is migrated/normalized on load instead of being wiped when the state shape changes.
- Optional Supabase login, invite-code join flow, and two-way city sync that pulls remote entries, merges by last-write-wins, and propagates member deletions.
- A top-level error boundary keeps a render crash recoverable instead of showing a blank/red screen.
- EAS Update support with an in-app update prompt for compatible OTA changes.
- Mobile-first UI that runs in Expo Go while the product shape is still changing.

## Project Layout

`App.tsx` holds the screen state and composition. Supporting code is split into focused modules:

```text
src/constants.ts        # tabs, tags, labels, version strings, shared types
src/lib/helpers.ts      # pure helpers: links, drafts, counts, generators
src/lib/updates.ts      # expo-updates OTA runtime helpers
src/ui/styles.ts        # the shared StyleSheet
src/ui/components.tsx    # presentational components (panels, stats, modals)
src/ui/ErrorBoundary.tsx # top-level crash fallback
src/services/citySync.ts # Supabase auth, two-way sync, invite join, Codex export
src/storage/localCityStore.ts # AsyncStorage load/save with migration
```

## Why Not Ionic?

Ionic is a strong choice when the app should behave mostly like a web app and reuse web UI directly. Tripmates is likely to grow into a more native-feeling phone app: photo memories, share sheets, push notifications, maps, offline access, and app-store/TestFlight distribution. React Native with Expo keeps one TypeScript codebase while rendering through native UI primitives, so it is still lightweight now but leaves more room for native mobile polish later.

## Run Locally

```bash
npx yarn@1.22.22 install
npx yarn@1.22.22 start
```

Then scan the Expo QR code with Expo Go, or run:

```bash
npx yarn@1.22.22 android
npx yarn@1.22.22 ios
```

## Verify

```bash
npx yarn@1.22.22 typecheck
```

## Supabase Setup

1. Create a Supabase project on the Free plan.
2. Use a clear project name such as `tripmates`.
3. Pick the region closest to the people who will use the app most often.
4. Link the CLI with `npx supabase link --project-ref <project-ref>`.
5. Push the database migration with `npx supabase db push`.
6. If you prefer the dashboard SQL editor, run `supabase/schema.sql`; it has the same contents as the initial migration.
7. Copy `.env.example` to `.env.local`.
8. Fill in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
9. Restart Expo so the public environment variables are bundled.

Without these environment variables, Tripmates stays in local-only mode and still saves city cards and entries on the device.

If your Supabase project was created before source links were added, run this SQL once in the dashboard SQL editor before syncing link entries:

```sql
alter table public.city_entries
add column if not exists source_url text,
add column if not exists ai_summary text;
```

If your Supabase project predates itinerary dates, also run this once so plan-day
dates sync between members (the app falls back to date-less sync if you skip it):

```sql
alter table public.city_entries
add column if not exists plan_date text;
```

And once more for per-entry spending so the budget summary syncs (otherwise the
app keeps amounts on-device and syncs everything else):

```sql
alter table public.city_entries
add column if not exists amount numeric;
```

And for per-entry places so the maps link syncs between members:

```sql
alter table public.city_entries
add column if not exists location text;
```

And for the expense payer so the AA settle-up matches across members:

```sql
alter table public.city_entries
add column if not exists payer_name text;
```

## Photos (one-step activation)

Memory photos are fully wired except the album picker, which needs the
`expo-image-picker` native module. It could not be installed in the sandbox where
this was built (no network), so the picker is intentionally left out to keep the
app runnable. To turn it on:

1. Install the SDK-matched version: `npx expo install expo-image-picker`.
2. Add the config plugin to `app.json` under `expo`:

   ```json
   "plugins": [
     ["expo-image-picker", { "photosPermission": "Tripmates 需要访问相册，用来把旅行照片存进回忆看板。" }]
   ]
   ```

3. In `App.tsx`, add `import * as ImagePicker from 'expo-image-picker';`, a
   `const [draftPhotos, setDraftPhotos] = useState<string[]>([]);` state, reset it
   in `resetDraft`, seed it from `entry.photos` in `startEditEntry`, include
   `photos: draftPhotos.length ? draftPhotos : undefined` when building the entry
   in `addEntry`, and wire a memory-tab button to:

   ```ts
   async function handleAddPhotos() {
     const result = await ImagePicker.launchImageLibraryAsync({
       mediaTypes: ['images'],
       allowsMultipleSelection: true,
       quality: 0.7,
     });
     if (!result.canceled) {
       setDraftPhotos((current) => [...current, ...result.assets.map((asset) => asset.uri)]);
     }
   }
   ```

The storage, sync-preservation, and thumbnail rendering for `entry.photos` are
already in place, so no other changes are needed.

## Maps (follow-up for an embedded view)

Each entry can hold a place and open it in the system maps app today via the
`location` field — no extra dependency. An **embedded** map (pins for every
located entry inside the app) needs the `react-native-maps` native module, which
could not be installed in the sandbox where this was built. To add it later:

1. `npx expo install react-native-maps`.
2. Build a screen that renders a `MapView` with a `Marker` for each entry whose
   `location` parses as `lat,lng` (free-text names would need geocoding first).
   The `location` data is already collected, stored, and synced.

## Distribution Path

Android can start with a signed APK through EAS Build. iOS should use TestFlight for friends during beta, or an unlisted App Store release once the app is ready for long-term use.

### Android APK for Friends

The project already has the Android application ID in `app.json`:

```text
com.syfyivan.tripmates
```

`eas.json` has a `preview` profile that builds an installable APK instead of a Play Store AAB. The first real cloud build needs an Expo account:

```bash
npx eas-cli@latest login
npx eas-cli@latest init
```

Add the Supabase client variables to the EAS `preview` environment so cloud APK builds can connect to the same backend as local development:

```bash
npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_URL --value https://uyrnccoygbgeqvxusdqc.supabase.co --environment preview --visibility plaintext
npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value <publishable-key> --environment preview --visibility plaintext
```

Then start the APK build:

```bash
npx eas-cli@latest build --platform android --profile preview
```

When the build finishes, EAS prints a build page and APK download link. Send that APK link to Android friends and they can install it directly. Android may ask them to allow installation from the browser or file manager.

### OTA Updates

This project is configured for EAS Update. The `preview` APK listens to the `preview` update channel, and the app shows an in-app update panel that can check, download, and restart into a compatible update.

Publish a small JavaScript, styling, text, or asset update without rebuilding the APK:

```bash
npx eas-cli@latest update --channel preview --message "Short update note" --environment preview
```

Users must first install a build created after EAS Update was configured. Updates that change native code or native configuration still require a new APK build, for example installing a new native module, changing permissions, changing app icons or splash screens, upgrading Expo SDK, or changing the native runtime.

### Versioning Rule

Every user-visible update should bump the in-app version label shown in `应用更新`. Use `版本 1.0.x · 功能 YYYY-MM-DD.n` so friends can tell which update they are seeing on their phones.

When shipping a new Android APK, also bump `android.versionCode` in `app.json`. JavaScript-only OTA updates can keep `expo.version` and runtime `1.0.0` unchanged so they remain compatible with the installed preview APK.

#### If OTA Does Not Appear

Use the visible version label in `应用更新` to confirm whether the phone is on the latest capability set:

- Updated: the version label matches the latest release note or commit message.
- Old embedded build: the version label is missing or lower than the latest release.

Troubleshooting order:

1. Scroll to the top of the city detail page and find `应用更新`.
2. Tap `检查更新`.
3. If the panel says a new version was downloaded, tap `重启更新`.
4. Force close and reopen the app if the UI still looks old.
5. If it still does not change, install the latest Android preview APK. The Android `versionCode` should be higher than the old installed package so Android treats it as an upgrade.

The current preview runtime is `1.0.0`, so JavaScript-only updates can keep targeting `preview` / runtime `1.0.0`.

## AI Generation Path

The current app does not perform real AI summarization in the phone client. For this private friends-only workflow, the near-term path is:

```text
Friends collect Xiaohongshu/Douyin links in Tripmates
-> sync/export the city inspiration list
-> use Codex manually to read and整理 link contents
-> save the resulting guide or itinerary back into Tripmates/Feishu
```

Xiaohongshu image-text posts, long notes, and Douyin posts with clear captions are easier to organize than pure short videos because they usually include explicit names, addresses, prices, route order, and caveats. For short videos, add a one-line note in Tripmates explaining why it is worth saving.

Any entry can be edited (the card footer `编辑` button) or deleted (the `删除` button) from the card footer. Editing a synced entry marks it local again so the next sync pushes the change. If a card has already been synced, the user must be logged in to delete it remotely and the Supabase delete policy from `supabase/migrations/20260606000000_allow_entry_delete.sql` must be applied.

The in-app guide and itinerary generation buttons are draft helpers for the main organizer. Friends should collect links and add context first, then let the main organizer decide when to generate a guide or itinerary draft from the shared material.

Later, real AI summarization can run server-side. The app still should not fetch or understand Xiaohongshu/Douyin pages or Feishu document bodies on its own. A production path would be:

```text
App -> Supabase Edge Function -> link/doc fetcher -> AI model API -> saved ai_summary / guide draft / itinerary draft
```

Keeping model calls and Feishu credentials on the server avoids putting private API keys into the mobile app and gives one place to add document fetching, link fetching, rate limits, and better prompts.

## Codex Export Codes

For owner-driven Codex organization, the app can generate a short-lived export code for the current city:

1. Run `supabase/migrations/20260606001000_codex_exports.sql` in the Supabase SQL Editor.
2. In the app, log in from `共享空间`.
3. Tap `生成 Codex 导出码`.
4. Send the code to Codex within 15 minutes.
5. Codex can read the synced city data with:

```bash
npm run codex:read-export -- CODEX_EXPORT_CODE
```

The export code is token-based and temporary. Codex does not need the user's phone storage or a long-lived Supabase admin key; it reads through the `read_codex_export` RPC using the publishable key and the user-provided code.

## Next Milestones

1. Smoke test Supabase auth on a physical iOS and Android device.
2. Install the first OTA-enabled Android preview APK on a real phone.
3. Add an export/share view that turns a city's inspirations into Codex-ready text.
4. Replace local draft generation with a Supabase Edge Function AI summarizer and Feishu document reader when the manual Codex workflow is proven.
5. Publish and verify each small capability through the `preview` channel OTA flow.
6. Build on the manual two-way sync with realtime updates and server-side tombstones for cross-device deletes.
7. Add generated invite links that open a specific city in the app.
8. Add maps, link previews, and photo memories.
