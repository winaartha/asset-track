# apps/mobile

Aplikasi **React Native + Expo + TypeScript** (Expo Router) untuk AssetTrack.

Folder ini masih berupa *placeholder* hasil task `1.1`. Inisialisasi proyek
Expo, route groups `(auth)` / `(app)` / `(super-admin)`, TanStack Query, Zustand,
dan `expo-secure-store` dikerjakan pada task `3.x` di
[`openspec/changes/01-platform-foundation/tasks.md`](../../openspec/changes/01-platform-foundation/tasks.md).

Rencana struktur:

```
apps/mobile/
├── app/
│   ├── (auth)/          # login, register, verify, reset password
│   ├── (app)/           # layar utama tenant
│   └── (super-admin)/   # layar platform admin
├── src/
│   ├── components/      # UI reusable (Loading/Empty/Error state, dll.)
│   ├── hooks/
│   └── stores/          # Zustand
└── package.json
```
