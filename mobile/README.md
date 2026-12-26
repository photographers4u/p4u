# P4U mobile apps

| Folder | What it is | App ID |
|---|---|---|
| `studio/` | P4U Studio, for photographers | `com.p4u.studio` |
| `client/` | Photographers4U, for people looking for a photographer | `com.photographers4u` |
| `core/` | Shared package: API client, token storage, theme, basic widgets | none |

The apps are separate: each has its own version, icon, store listing and release.
They may import from `core`, never from each other. Only code both apps use goes in `core`.

Run one from its own folder:

```
cd mobile/client   # or mobile/studio
flutter run
```

Both use the live API by default. To use a local server:

```
flutter run --dart-define=API_BASE=http://localhost:3000   # Android emulator: http://10.0.2.2:3000
```

After changing `core`, run `flutter analyze` and `flutter test` in both apps.
