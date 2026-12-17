# Audit Report — Module 10: Public Pages & Shared UI Kit / Assets

## Findings Table

| ID | Severity | File:Line | Problem | How It Happens | Suggested Fix | Status |
|---|---|---|---|---|---|---|
| M10-01 | High | `frontend/src/components/ResyncLogo.jsx:11`, `frontend/src/pages/Start.jsx:18-20`, `frontend/src/components/Navbar.jsx:10-12`, `frontend/src/pages/Login.jsx:91-93`, `frontend/src/pages/Register.jsx:72-74`, `frontend/src/pages/ForgotPassword.jsx:44-46`, `frontend/src/pages/ResetPassword.jsx:65-67` | Nested `<a>` inside `<a>` across all `<ResyncLogo />` usages | `ResyncLogo` renders `<Link to="/">`, and every single page/component using it (`Start`, `Navbar`, `Login`, `Register`, `ForgotPassword`, `ResetPassword`) also wraps `<ResyncLogo />` inside another `<Link to="/">`. Nested anchor tags are invalid HTML, trigger DOM parser warnings/repairs, and create duplicate focus stops. | Make `ResyncLogo` a purely visual brand component (without its own `<Link>`), OR remove the outer `<Link to="/">` wrappers at all 6 call sites. | CONFIRMED |
| M10-02 | High | `frontend/src/components/Footer.jsx:12-28`, `frontend/src/components/Navbar.jsx:1-42`, `frontend/src/layouts/PublicLayout.jsx:72-80` | Broken `#` links in `Footer` (`About`, `Privacy`, `Terms`) and unused `Navbar.jsx` leaving `/about` without top navigation | `Footer.jsx:12-20` uses dead `<a href="#">` links for `About`, `Privacy`, and `Terms` (`About` doesn't even route to `/about`, and `GitHub` links to generic `https://github.com/`). Meanwhile `Navbar.jsx` is never imported anywhere; `Start.jsx` duplicates its own navbar and `PublicLayout` renders no header, leaving `/about` without links back to `/`, `/login`, or `/register`. | Replace `<a href="#">About</a>` with `<Link to="/about">`, add Privacy/Terms routes or remove dead `#` anchors, update the GitHub link to the actual repository (if public), and render `Navbar` in `PublicLayout` (or reuse `Navbar` on `Start` and `About`). | CONFIRMED |
| M10-03 | High | `frontend/src/components/Sidebar.jsx:52-77`, `frontend/src/layouts/DashboardLayout.jsx:103-107`, `frontend/src/pages/Start.jsx:17-65, 89-101` | Mobile layout overflows and crushes page content (uncollapsible `w-64` sidebar, overflowing landing navbar & CTAs) | `DashboardLayout` places `<Sidebar />` directly beside `<main className="flex-1 ... p-8">` with no responsive drawer/breakpoint. `Sidebar` initializes `expanded = true` (`w-64` = `256px`), leaving only `64px–119px` for main page content on `320px–375px` phones. On `Start.jsx`, `<nav>` (`px-6`, `gap-8`, non-wrapping links) and Hero CTAs (`w-48` + `w-32` without `flex-wrap`) overflow horizontally on `<390px` screens, and `Start.jsx:90` (`left-1/4 w-full`) / `69` (`-mr-8`) clip awkwardly. | Add a mobile top bar + slide-over drawer (`md:relative md:flex`) in `Sidebar`/`DashboardLayout` (collapsing automatically on `< md`), add responsive padding/wrapping (`flex-wrap`, `px-4 sm:px-6`, responsive widths) in `Start.jsx` navbar and CTA buttons. | CONFIRMED |
| M10-04 | High | `frontend/src/components/Sidebar.jsx:71-132`, `frontend/src/components/Card.jsx:24-28`, `frontend/src/components/Input.jsx:3-16`, `frontend/src/pages/Start.jsx:54-63, 96-100` | Keyboard, screen-reader, and dark-mode focus contrast defects across `Sidebar`, `Card`, `Input`, and `Start` | `Sidebar` toggle `<button>` (`71-76`) has no `aria-label`, `aria-expanded`, or `title`; collapsed `<NavLink>`s rely only on `title` without `aria-label`, and Theme/Logout buttons (`110-132`) lose their labels completely when collapsed. `Start.jsx` wraps `<Button>` (`<button>`) inside `<Link>` (`<a>`), nesting interactive controls (`<a><button>...</button></a>`). `Card.jsx:25` attaches `onClick` to a plain `<div>` without `role="button"`, `tabIndex`, or `onKeyDown`. `Input.jsx` omits `aria-invalid`/`aria-describedby` for `error`, uses `outline-none` without a `focus-visible` ring, and uses `focus:bg-white` which pairs white background with light `--color-foreground: #F9FAFB` text in `.dark` mode. | Add `aria-label` + `aria-expanded` to `Sidebar` toggle and `aria-label` to collapsed buttons/links; style `<Link>` directly as buttons in `Start.jsx` instead of nesting `<button>` inside `<Link>`; render semantic `<button>` or keyboard-accessible `role="button"`/`tabIndex={0}`/`onKeyDown` in `Card` when `onClick` is set; replace `focus:bg-white` with `focus:bg-background` and add `aria-invalid`/`aria-describedby` + `focus-visible` rings in `Input`/`Button`. | CONFIRMED |
| M10-05 | Medium | `frontend/src/components/StreakFire.jsx:2, 20-26`, `frontend/src/components/MascotWidget.jsx:3, 64-69`, `frontend/src/pages/Onboarding.jsx:8-9, 105-110`, `frontend/vite.config.js` | Lottie runtime fetches WASM from external `cdn.jsdelivr.net`, lacks load-error fallback, and ignores `prefers-reduced-motion` | `@lottiefiles/dotlottie-react` (`@lottiefiles/dotlottie-web`) defaults WASM loading to `https://cdn.jsdelivr.net/npm/.../dist/dotlottie-player.wasm` because `setWasmUrl` is never configured with a bundled local `.wasm`. Offline users, strict CSP setups, or CDN failures get blank containers with no error boundary/fallback image. Neither `.lottie` players nor `.logo-rotate` (`index.css:76`) pause under `prefers-reduced-motion`. | Copy/serve `dotlottie-player.wasm` locally via `setWasmUrl("/dotlottie-player.wasm")` (or `new URL(..., import.meta.url)`), wrap `DotLottieReact` in a lightweight fallback wrapper (`try/catch`/error boundary + static fallback icon), and respect `prefers-reduced-motion` (`motion-reduce:animate-none` + disabling `autoplay` when reduced motion is preferred). | CONFIRMED |
| M10-06 | Medium | `frontend/src/components/ResyncLogo.jsx:4-8, 17, 21`, `frontend/src/components/Button.jsx:5-20`, `frontend/src/components/Card.jsx:10, 18-27`, `frontend/src/pages/Start.jsx:55, 97`, `frontend/src/components/Sidebar.jsx:1` | Fragile prop fallbacks, missing default `type="button"`, dark-mode contrast inversions, and unused import | `ResyncLogo.jsx` returns `undefined` classes if an unsupported `size` prop is passed and extracts font size by brittle `.split(" ")[2]` indexing on `"w-8 h-8 text-base"` (also putting `text-base` onto `<img>`). `Card.jsx` defaults `bgColor = "bg-white"` (invisible light text in dark mode) and outputs `"undefined"` on unknown `variant`. `Button.jsx` defaults `<button>` `type` to browser-default `"submit"` instead of `"button"`, and `Start.jsx:97` (`bg-foreground text-white`) becomes white-on-white in `.dark` mode (`--color-foreground: #F9FAFB`). `Sidebar.jsx:1` also has an unused `Link` import masked by `eslint.config.js`'s `varsIgnorePattern: '^[A-Z_]'`. | Separate icon/text size maps with safe defaults in `ResyncLogo`; default `bgColor = "bg-background"` and `variants[variant] || variants.default` in `Card`; default `type = "button"` in `Button`; use explicit `bg-slate-900 text-white` (or fixed surface token) for `Start.jsx:97`; remove unused `Link` import in `Sidebar.jsx`. | CONFIRMED |
| M10-07 | Low | `frontend/public/vite.svg`, `frontend/src/assets/react.svg` | Unused Vite/React starter assets left in repository | `frontend/public/vite.svg` (`1,497` B) and `frontend/src/assets/react.svg` (`4,126` B) have zero references across `frontend/index.html` and `frontend/src/`. (`/Icon.png`, `/lakshya.jpeg`, `fire.lottie`, `HappyM.lottie`, and `TalkingM.lottie` are all actively used.) | Delete unused `frontend/public/vite.svg` and `frontend/src/assets/react.svg`. | CONFIRMED |

---

## Files Read & Skipped

### Files Fully Read
- **Module 10 Pages:**
  - `frontend/src/pages/Start.jsx`
  - `frontend/src/pages/About.jsx`
- **Module 10 Navigation & Layout Components:**
  - `frontend/src/components/Navbar.jsx`
  - `frontend/src/components/Sidebar.jsx`
  - `frontend/src/components/Footer.jsx`
  - `frontend/src/components/ResyncLogo.jsx`
- **Module 10 Reusable UI Primitives:**
  - `frontend/src/components/Button.jsx`
  - `frontend/src/components/Card.jsx`
  - `frontend/src/components/Input.jsx`
- **Module 10 Assets (verified on disk via `Get-ChildItem`):**
  - `frontend/public/Icon.png`
  - `frontend/public/lakshya.jpeg`
  - `frontend/public/vite.svg`
  - `frontend/src/assets/fire.lottie`
  - `frontend/src/assets/HappyM.lottie`
  - `frontend/src/assets/react.svg`
  - `frontend/src/assets/TalkingM.lottie`
- **External files imported, called, or called by Module 10:**
  - `frontend/index.html`
  - `frontend/package.json`
  - `frontend/vite.config.js`
  - `frontend/eslint.config.js`
  - `frontend/src/index.css`
  - `frontend/src/main.jsx`
  - `frontend/src/layouts/PublicLayout.jsx`
  - `frontend/src/layouts/DashboardLayout.jsx`
  - `frontend/src/components/StreakFire.jsx`
  - `frontend/src/components/MascotWidget.jsx`
  - `frontend/src/pages/Onboarding.jsx`
  - `frontend/src/pages/Login.jsx`
  - `frontend/src/pages/Register.jsx`
  - `frontend/src/pages/ForgotPassword.jsx`
  - `frontend/src/pages/Settings.jsx`

### Files Skipped
- None in Module 10. (Note: `ResetPassword.jsx` wrapper lines `64-68` were verified via `Select-String -Context 2,2` rather than full-file read since Module 2 already covered `ResetPassword.jsx`.)

---

## Commands Run & Results

1. **Asset inventory (`Get-ChildItem -Path frontend/public,frontend/src/assets -Recurse -File`):**
   - Verified all 7 asset files exist on disk (`Icon.png`, `lakshya.jpeg`, `vite.svg`, `fire.lottie`, `HappyM.lottie`, `react.svg`, `TalkingM.lottie`).
2. **Asset, component, and prop usage search (`Select-String` across `frontend/src`, `frontend/index.html`):**
   - Confirmed `Navbar.jsx` has zero callers; `vite.svg` and `react.svg` have zero references; all 6 `<ResyncLogo />` call sites wrap it in an extra `<Link to="/">`.
3. **dotLottie WASM URL inspection (`Select-String` on `frontend/node_modules/@lottiefiles/dotlottie-web/dist/*.js`):**
   - Confirmed default runtime WASM fetch points to `https://cdn.jsdelivr.net/npm/${d}@${u}/dist/dotlottie-player.wasm`.
4. **Frontend ESLint & production build (`npm run lint` and `npm run build` in `frontend/`):**
   - `eslint .`: **Passed** (`0` errors, `0` warnings; note `varsIgnorePattern: '^[A-Z_]'` masks unused `Link` in `Sidebar.jsx`).
   - `vite build`: **Passed** (built in `6.67s`, `1843` modules transformed).

---

## Problems That May Affect Other Modules

- **Module 2 (`Login.jsx`, `Register.jsx`, `ForgotPassword.jsx`, `ResetPassword.jsx`, `Settings.jsx`):** Auth pages inherit nested `<Link><ResyncLogo /></Link>` (`M10-01`), and `Input` dark-mode `focus:bg-white` (`M10-04`) affects every form input across auth and settings.
- **Modules 3–9 (All authenticated pages inside `DashboardLayout`):** Every logged-in page suffers from the uncollapsible `w-64` `Sidebar` on mobile (`M10-03`), and `Onboarding`, `Dashboard`, and `MascotWidget` share the unguarded external CDN Lottie WASM dependency (`M10-05`).
