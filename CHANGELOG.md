# Changelog

All notable changes to Naam Jaap will be documented in this file.

Format: `vX.Y.Z — YYYY-MM-DD`

## v1.1.1 — 2026-04-29

### Changed
- My Account settings cards:
  - Renamed card headers to `EXIT ACCOUNT`, `UPDATE EMAIL`, and `ERASE MY DATA`.
  - Updated layout to an “info-left / action-right” row for clearer separation.
- Share image layout polish:
  - Adjusted table header sizing and column widths for stable alignment.
  - Increased spacing for the `TOTAL JAAP TODAY` label.
  - Footer text size adjusted for better balance.

### Fixed
- Experience Silent Mode now acts as a true “master mute”:
  - When enabled, it suppresses tap bell and mala bell sounds (in addition to vibration).

## v1.1.0 — 2026-04-28

### Added
- Signed-in Account page restructure:
  - Added `My Account` section inside the Account panel (swap view).
  - Moved Logout / Change Email / Delete Account actions into `My Account`.
  - Added a Share card to the signed-in Account page.
- Share improvements:
  - New Share panel (Insights-style bottom sheet) for sharing a selected date (within last 30 days, only dates with data).
  - Share image redesigned (temple poster style) with centered watermark and improved typography.
  - High-resolution export for saved/shared images (6x output).
- Mantra lock toggle next to the mantra dropdown to prevent accidental mantra changes.

### Changed
- History: `Clear All History` button now appears only in `By Mantra` view (not `By Date`).
- Guest Account panel copy and button labels refined (e.g., `Welcome Back` / `Get Started`).

### Fixed
- History infinite scrolling now appends new date cards without list rebuilds (smoother scrolling).
- Cloud polling + resume logic refined to reduce unnecessary work (visible + online only).

## v1.0.0 — 2026-04-26

### Added
- Day/Night theme toggle (default Night) with improved Day-theme contrast.
- Infinite scroll paging for History (By Date): loads latest 30 days, then fetches older history in 10-day chunks as you scroll.
- Mantra filter for History (By Date) to focus the date cards on selected mantras.
- Confetti + celebration when reaching the daily target (fires once per day when crossing the target).
- Better Guest-mode Account panel layout (stacked “Sign In” and “Create Account” cards with clearer copy).

### Changed
- History (By Date) renders newest → oldest and appends pages smoothly (no “Load Older Days” button).
- Cloud polling now runs only when the app is visible + online (stops when hidden/offline) to reduce reads/battery.
- Resume behavior avoids duplicate rendering: guest reloads local state; signed-in users pull cloud state.
- Button typography: increased action-button font weight for clearer hierarchy.

### Fixed
- Reduced jank when loading more history entries by appending new cards instead of rebuilding the entire list.
- Multiple small UI state inconsistencies across panels/tabs (grouped tab backgrounds, visibility rules, etc.).

