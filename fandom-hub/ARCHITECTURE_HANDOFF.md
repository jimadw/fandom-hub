# Architecture Handoff — Fandom Hub Backend Migration (Auth, User Data & Admin)

## Migration Objective
Upgrade the existing React + Tailwind CSS gaming/arcade web app (**Fandom Hub**) from local storage (`localStorage` / mock state in `PlayerContext`) to a real, production-ready online backend (recommended: **Supabase** with PostgreSQL + Auth + RLS; alternative: **Firebase**), ready for deployment.

This upgrade is **strictly limited** to Authentication, user-specific data, the validation layer, and a hidden Admin Debug/Testing Panel.

---

## 1. User Data & Unlocks Schema

### 1.1 Current Local State (`localStorage` / Context API)
Currently, all user state is managed via `src/context/PlayerContext.jsx` and persisted locally in the browser (`localStorage`, e.g., `fandom_user`).

> **Note to Agent:** Before finalizing the migration, inspect `src/context/PlayerContext.jsx` to verify exact property and method names (e.g., `MainMenu.jsx` calls `buyGame`, while `GameSuggestions.jsx` calls `unlockGame` — full backward compatibility with all existing components must be preserved).

Core user-specific fields currently tracked:
* **User Identity:** `username`, (local `password` — **must be removed** from the profile table and handled exclusively by the Auth provider).
* **Economy:** `tickets` (integer currency used to unlock VIP games, themes, and avatars/icons).
* **Unlocks:**
  * `unlockedGames`: array of game IDs (e.g., `['westeros-mapper', 'lotr-game', 'blur-reveal']`).
  * `unlockedThemes`: array of unlocked UI theme IDs.
  * `unlockedIcons` / `unlockedAvatars`: array of unlocked avatar/icon IDs (verify exact field name in codebase).
* **Equipped State:** active theme (`activeTheme` / `theme`), active icon/avatar (`activeIcon` / `avatar`).
* **Any existing scores/points** currently stored on `currentUser`.

### 1.2 Proposed Online Database Schema (Supabase PostgreSQL Reference)
Separate authentication (`auth.users`) from user profile data (`public.profiles` with a 1:1 relationship):

| Column (`public.profiles`) | SQL Type | Constraints / Default | Description |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE` | Unique user ID from Auth |
| `username` | `text` | `UNIQUE NOT NULL` + `CHECK` regex | Unique username (`^[a-zA-Z0-9_]{3,20}$`) |
| `role` | `text` | `NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'))` | User role — **read-only from frontend/API** |
| `tickets` | `integer` | `NOT NULL DEFAULT 0 CHECK (tickets >= 0)` | Player's available tickets |
| `unlocked_games` | `text[]` | `NOT NULL DEFAULT '{}'` | Unlocked VIP game IDs (`westeros-mapper`, `lotr-game`, `blur-reveal`) |
| `unlocked_themes` | `text[]` | `NOT NULL DEFAULT '{}'` | Unlocked UI theme IDs |
| `unlocked_icons` | `text[]` | `NOT NULL DEFAULT '{}'` | Unlocked icon/avatar IDs |
| `active_theme` | `text` | `DEFAULT 'default'` | Currently equipped theme (match existing default) |
| `active_icon` | `text` | `DEFAULT 'default'` | Currently equipped icon/avatar |
| `created_at` | `timestamptz` | `DEFAULT now()` | Account creation timestamp |
| `updated_at` | `timestamptz` | `DEFAULT now()` | Last update timestamp (auto-update trigger) |

*(If Firebase is chosen instead, mirror this structure in a Firestore `users/{uid}` collection with strict Firestore Security Rules blocking client-side writes to `role`.)*

### 1.3 Database Security Requirements (RLS & Triggers)
* **Automatic Profile Creation:** Database trigger on new Auth user signup (initializing `role = 'user'`).
* **`role` Protection:** No user may `INSERT` or `UPDATE` the `role` column via client SDK or API. Setting `role = 'admin'` must **only be possible manually** via the Database Dashboard (Table Editor).
* **Data Isolation:** Standard users (`role = 'user'`) can only read and update their own row (`auth.uid() = id`).
* **Secure Username Login (if implemented):** Use a `SECURITY DEFINER` RPC function that resolves a `username` for sign-in without exposing the full list of user emails publicly.

---

## 2. Auth, Regex & Admin Scope (What Changes)

### 2.1 New Files to Create
1. **Backend Client & Env:**
   * `src/lib/supabaseClient.js` (or `src/lib/firebase.js`) using environment variables (`VITE_...`) plus a `.env.example` file (no hardcoded secrets).
2. **Shared Validation Helper (`src/utils/authValidators.js`):**
   * Single source of truth for Sign Up and Log In validation, enforcing these **exact regex patterns** with clear error messages:
     * **Username:** `/^[a-zA-Z0-9_]{3,20}$/` (3–20 characters, Latin letters, numbers, and underscore only; no spaces).
     * **Email:** `/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/` (standard valid email format).
     * **Password:** `/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&.#_-])[A-Za-z\d@$!%*?&.#_-]{8,}$/` (minimum 8 characters, at least 1 uppercase, 1 lowercase, 1 number, and 1 special character).
3. **Hidden Admin Debug/Testing Panel (`src/components/AdminDebugPanel.jsx`):**
   * Mounted and rendered **exclusively** when `currentUser?.role === 'admin'`.
   * Completely invisible and inaccessible to regular users (enforced at both UI and backend/RLS levels).
   * Discreet UI integration (e.g., a small floating corner button or Navbar badge that opens a drawer/modal without altering the existing layout).
   * Real-time testing controls (persisted to the database and synced immediately to state):
     * Add / subtract / set test `tickets` (e.g., `+100`, `+500`, `-100`, custom amount).
     * Instant Lock / Unlock toggles for any game, theme, or icon/avatar (reading IDs from existing static catalogues).
     * Quick reset for unlocks/tickets during testing.

### 2.2 Existing Files to Modify (Strictly Within Scope)
1. **`src/context/PlayerContext.jsx`:**
   * Replace `localStorage` logic with real backend auth session management (`signUp`, `logIn`, `logOut`, auth state listener, loading state).
   * Fetch and sync the user profile (`username`, `role`, `tickets`, `unlockedGames`, `unlockedThemes`, `unlockedIcons`, active theme/icon) from the database.
   * Map database `snake_case` columns to the `camelCase` properties expected by existing components so **no game or menu breaks**.
   * Preserve all existing context methods (`buyGame`, `unlockGame`, ticket updates, theme/icon purchases and equips) with backend persistence.
2. **Authentication Forms (`/login` / Sign Up / Auth component):**
   * **Sign Up:** Require **Username**, **Email**, and **Password** validated via `authValidators.js`.
   * **Email Verification:** Enforce mandatory verification email (link/code) before the account is fully activated. Show a clear verification-pending message (with resend option).
   * **Log In:** Support **Email + Password** (and optionally **Username + Password** if implemented cleanly and securely), validated via `authValidators.js`, preserving a smooth user flow.
   * **Logout:** Cleanly terminate the backend session and reset local state.
3. **Root / Layout Wiring (`App.jsx` / `Navbar`):**
   * Minimal wiring only: auth loading state, email verification callback route (if needed), and conditional rendering of `<AdminDebugPanel />` for `role === 'admin'`.

---

## 3. Strict Do-Not-Touch Boundary (Must Remain 100% Untouched)

Any modification to the following is strictly prohibited:

* **All Games & Gameplay Logic:**
  * `BrainGlitch` (`/trivia`)
  * `Otaku Eye` (`/anime`)
  * `ShadowDex` (`/pokemon` — including PokeAPI integration)
  * `Westeros Mapper` (`/westeros-map`)
  * `Wisdom of Middle-earth` (`/lotr`)
  * `Blur Reveal` (`/vip-blur`)
  * `VIPGameWrapper.jsx` (if present)
* **Scoring & Rewards:** No changes to point calculations, timers, questions, character/quote arrays, or ticket reward amounts.
* **Static Catalogues:** Available themes, games, avatars/icons, their names, prices, and local assets (`/avatars/...`).
* **UI Layout, Styling & Design Language:**
  * No redesigns or layout changes to `MainMenu.jsx`, `GameSuggestions.jsx`, or `Shop`.
  * No changes to Tailwind config, custom CSS, `arcade-font`, `MedievalSharp`, dark/cyberpunk themes, grid layouts, borders, badges (`VIP` / `LOCKED`), or animations.
* *(Zero-visual-footprint rule: If `Shop`, `MainMenu.jsx`, or `GameSuggestions.jsx` require compatibility with async context calls, handle it inside `PlayerContext.jsx` so those UI files remain untouched.)*