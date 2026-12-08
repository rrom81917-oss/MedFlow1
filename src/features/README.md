# features/

One folder per domain module. Each folder:

    features/<name>/
      index.js        <- the ONLY public entry point (export the page + anything other modules may use)
      views/          <- page-level components (one per tab/screen)
      components/     <- pieces used only inside this feature
      hooks/          <- feature logic (useXxx)
      documents/      <- print/PDF HTML builders (pure functions)
      __tests__/

Rules
1. Import another feature only through its `index.js` (never `features/lab/hooks/...`).
2. Features may import from: `providers/`, `shared/`, `domain/`, `services/`. Never the reverse.
3. State used by one tab lives in that feature (useState inside the page/hook). Global state comes from providers.
4. No `fetch` / `supabase` in a feature: call a function from `services/`.

Done so far: settings, pharmacy, lab, billing, blood-bank (hook), nursing (OPD + IPD pages), ipd (orders hook), reception. Next: doctor OPD, IPD doctor, discharge.

Tab pages are mounted through `<TabPane id="x" activeTab={activeTab}>` (app/layout/TabPane.jsx): mounted on first visit, then kept
mounted but hidden, so typed-in drafts survive tab switches exactly like they did when all state lived in App.jsx.
