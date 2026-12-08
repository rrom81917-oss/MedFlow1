# MedFlow AI – source layout

`App.jsx` is only the composition root (12 lines). Everything else is below. Dependencies point DOWN this list:

    App.jsx
    app/          AppShell (sidebar + tab panes), TabPane (keep-alive), Providers (provider order), SidebarItem
    features/     one folder per domain module (see below); each exposes ONLY its index.js
    providers/    global/cross-tab state: Toast, Auth, HospitalSettings, Workspace, Inventory, Patients
    shared/       ui (VoiceField, pickers, toast), documents (print/PDF hook), hooks, print, constants, utils
    domain/       pure business rules (no React, no I/O) – unit tested
    services/     ALL network / database access: services/supabase (repos), services/ai (Groq/Gemini/Grok)

## Features
| folder | what it owns |
|---|---|
| auth | AuthGate: **UnifiedLogin** (Hospital Code + User ID + Password, first-time PIN -> set password, THO/CDHO/RDD authority login -> AuthorityDashboard) with the classic Hospital-ID -> role picker kept as fallback / Switch Role; session save/restore, logout |
| reception | ReceptionPage (thin) + page-scoped `ReceptionProvider` (state/handlers) + components: OpdEmergencyDesk, RegisterPatientModal, ReceptionDashboard, AdmissionDesk, WardAssignmentModal |
| nursing | NursingPage (OPD station: triage, vitals, send to doctor) + IpdNursingPage (ward vitals log, meds given) |
| doctor | **Doctor's Desk = 2 screens.** `DoctorPage` (thin switch) -> `DoctorQueueView` (tabs OPD / Emergency / Referral / TeCHO+ Alert, [ Rx ]) or `ConsultationWindow` (patient+vitals strip, horizontal 5-step stepper, active step, Referrals box only on Diagnosis). `components/` (DoctorDeptSelect for the app header, QueueRow, PatientVitalsStrip, ConsultStepper, ReferralsBox), `steps/` (History, Exams, Findings, Diagnosis, Plan, Referral*, TechoAlertQueue, AdmissionRequestModal), DischargeWizard, **ConsultationProvider** (doctor workspace state + handlers shared by Doctor/IPD/Discharge). Pure queue rules: `domain/doctorQueue.js`; TeCHO+ lookup: `services/bridge/techoAlerts.js` |
| ipd | IpdPage (doctor, thin) + components: IpdPatientDetails, IpdDayOrders, IpdReferrals, IpdDeliveryNote + `useIpdOrders` hook; **IpdWardDesk** (ward nursing desk) - see `supabase/migrations/20261206_ipd_ward_desk.sql` |
| lab | Laboratory Desk (Routine / Urgent / IPD / Add Pt / Settings: triage accept-reject, result entry, walk-in orders, analyzer + test availability) - see `supabase/migrations/20261206_lab_desk.sql` |
| pharmacy | Pharmacy desk (OPD / IPD / Urgent / Inventory tabs) |
| billing | ReviewPage (MO final review: print, edit, discharge, delete) + `useBillingActions` hook |
| blood-bank | `useBloodRequests` hook (raised by nursing, issued by lab) |
| settings | SettingsPage (hospital info, wards, labs, departments/doctors/duty slots, role users) + `StaffPinManager` (staff logins with temporary PIN) |
| pmjay | `PmjayProvider` (open claim + save) + PmjayClaimModal / PmjayClaimsList (IPD Doctor card button, Admission Desk list) |
| icu | `IcuProvider` (beds + latest vitals + realtime, doctor roles only) + IcuMonitor (IPD Doctor tab), IcuAlertBanner (top of every doctor tab), IcuQuickGrid, public IcuShareView (`?icu_share=token`, no login), Pi 5 bridge script |

## Rules (please keep them)
1. A feature is imported ONLY through its `index.js` (never `features/lab/views/...`).
2. Features may import `providers/`, `shared/`, `domain/`, `services/` – never the reverse. `domain/` and `services/` never import React or features.
3. No `fetch` / `supabase` in features or providers' UI code: add a function to `services/` and call it.
4. State used by one page lives in that page. State two pages share lives in a provider (`Workspace` for filters/selection, `Consultation` for the doctor workspace).
5. Pages are mounted with `<TabPane>`: mounted on first visit, then kept (hidden) so drafts survive tab switches.
6. New pure logic -> `domain/` with a unit test. New provider -> add to `providers/index.js` AND `app/Providers.jsx` (order matters: everything below Auth reads `currentRole.hospitalId`).

Provider order: Toast > Auth > HospitalSettings > Workspace > Inventory > Patients > Pmjay > Icu > Consultation.
The public tele-ICU link (`?icu_share=token`) is handled in `App.jsx` before any provider is mounted.

## Tests
`npm test` (Vitest). `domain/` and `services/` have unit tests; every provider and every feature page has tests with the Supabase repos mocked;
`app/__tests__/App.tabs.test.jsx` mounts the whole app once per tab. Dev deps: `vitest jsdom @testing-library/react`.

## Optional: enforce rule 1 and 2 with lint (oxlint / eslint `no-restricted-imports`)
    patterns: ["**/features/*/views/*", "**/features/*/hooks/*", "**/features/*/state/*", "**/features/*/components/*"]   // outside the feature itself
    + in domain/** and services/**: forbid imports of 'react', '**/features/**', '**/providers/**'

## Known follow-ups (nothing here changes behaviour)
- Biggest files left: ConsultationProvider (~2,000 lines) and ReceptionProvider (~1,260): split into hooks by concern (symptoms/exam, AI, prescription, referral, discharge / registration, billing).
- PharmacyPage (~1,100) and LabPage (~1,100) can be split the same way as Reception (page-scoped provider + components).
- Turn the remaining `render*()` helpers (inside the providers) into components; delete the hidden legacy "Add Medicine" block in PharmacyPage.
- Move AI/Groq/Gemini keys behind the existing `supabase/functions/groq-proxy` edge function (one file: `services/ai/groqClient.js`).
- Two pre-existing quirks left as `it.todo` tests: `reviewBillOk` only applies to the empty-state check; two billing writes in the same tick overwrite each other.
