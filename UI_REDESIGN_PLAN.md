# IWMS UI Redesign — Implementation Plan (phase-by-phase, resumable)

This file is the instruction set for any coding agent working on the IWMS frontend redesign in `iwms-frontend`. It is resumable: before starting, read **§2 Resume protocol** and the **Progress tracker** at the bottom; when stopping, update the tracker.

The design is no longer a proposal. The user approved it on the Ward pilot (2026-12-01), and **§3 Approved design** below is the spec. The old teal prototype (`https://claude.ai/artifact/CdmAFvyfuhL3hknRvTT9pt`) is superseded wherever it differs from §3.

---

## 0. Context

`iwms-frontend` is React 19 + TypeScript + Vite, using Tailwind v4, shadcn/ui + Radix, `framer-motion`, `sonner`, PrimeReact (`DataTable`/`Column`), `react-i18next`, `react-router-dom` and `lucide-react`.

**Palette — "Iris + sky" (user decision, 2026-12-01).**
- Primary is iris `#5b4ee0` (hover `#4b3fc6`; dark mode `#9a8ef7`). The accent is sky `#0284c7` (dark `#38bdf8`). Neutrals are a cool lavender-gray, and the font is Poppins.
- Tailwind `green`/`emerald`/`teal` classes are remapped to the iris ramp, and `indigo`/`cyan` to sky. Brand classes such as `bg-green-600` are therefore iris. Use `success-*` (a real green) for semantic success and active states.
- The tokens live in `src/index.css` (`@theme`, `:root`, `.dark`) and in `src/contexts/ThemeContext.tsx` (`--admin-*`, set at runtime). The PrimeReact base theme is `lara-light-indigo`.
- **Do not introduce another palette, and do not edit these files without the user's say-so.**

## 1. Ground rules (every phase, every agent)

- **Do not commit or push (user decision, 2026-12-01).** Every change stays an uncommitted local edit so it shows in VS Code's Source Control "Changes" view.
- **This is a visual/interaction change, not a rewrite.** Keep data fetching, API calls, payloads, validation rules, routing, permissions (`Can`, `useScreenAccess`, `useFieldVisibility`) and i18n behaviour as they are. A field or column that is permission-hidden today stays hidden, both in the row and in the expand panel.
- **Reuse the kit** (§4). Don't build a parallel component, and don't copy-paste kit internals into pages.
- **Strings:** every new user-facing string goes through `t("module.key", "English default")`, with the English default inline so the string renders before the key exists. Follow the module's existing key prefix.
- **Responsive at every width.** Phones (≥360px) get stacked cards for table rows, a full-screen drawer, and full-width header buttons. Desktop never shows a horizontal table scrollbar.
- **Keep the routed form pages working.** Bookmarks and links to `/…/new` and `/…/:id/edit` must keep rendering the form as a page.
- **Verify every page:** `npx tsc -b` has no errors in your files, ESLint on your files adds no new findings versus `git show HEAD:<file>`, and `npm run build` passes. Repo-wide `npm run lint` already fails on about 800 errors that predate this work; that is waived, but don't add new ones.

## 2. Resume protocol

1. Read the **Progress tracker**. Pick a module that is `NOT STARTED`, or continue one marked `IN PROGRESS` from its "Left off at" line.
2. Before stopping for any reason, make sure the app still builds, then set the module's tracker line: `DONE`, or `IN PROGRESS` plus a "Left off at" line naming the exact next step (file and what to do).

## 3. Approved design (the spec)

### 3.1 List page anatomy (top to bottom)

1. **`PageHeader`:** title (the module's nav label) and a one-line subtitle on the left. On the right, an **Export ▾** menu slot (`ExportSlot`) and a compact **+ Add …** button (`AddButton`, wrapped in `<Can action="add">`). On phones the actions sit side by side at full width.
2. **`StatGrid` with 4 `StatCard`s** where they mean something. Compute them client-side from data already loaded. When the list is server-paginated, label page-only counts with "On this page" and use `totalRecords` for totals. Never add a backend endpoint for stats. Skip stats on pure lookup/config pages where no number would be meaningful (e.g. screen-permission tables, audits); say so in the tracker.
3. **Modern toolbar** (`toolbar="modern"`, the default in `ExpandableDataTable`): a search box (the page's `FilterBar`) on the left. On the right: **Filter** (toggles the inline filter row), any `toolbarExtras` (compact `ColumnVisibilityMenu`), **Refresh** (`onRefresh` → the page's own reload), and **Fullscreen** (in-page; Esc exits).
4. **Inline filter row** (opens under the toolbar): "Filters", then one-line **dropdowns** for every filter, then **Apply** and **Clear All**.
   - Filters come from `combineFilters(...)` of `useCompanyProjectFilter`, `useStatusFilter`, `useOptionFilter` and `useDateRangeFilter`. These are already dropdowns.
   - Convert any hand-built filter (chip buttons, native `<select>`, PrimeReact `Dropdown` in a header) into a `useOptionFilter` part or a `FormSelect`. Any filter that is a choice list is a dropdown.
5. **Table card**: `ExpandableDataTable` with **5–6 priority columns**, typically S.No, the record's name/identity, one or two key attributes, status switch and actions.
   - Everything else goes into `detailFields` (the expand panel), grouped with `group` and respecting permissions via `hidden`.
   - Optional columns go through `useColumnVisibility` + `ColumnVisibilityMenu compact`. A hidden optional column must appear in the panel (`hidden: columnState.isVisible(key)`).
   - Status values use `StatusBadge` (`success`, `warning`, `danger`, `info`, `neutral`).
   - The footer is "1–10 of N" plus a rows selector on the left and page links on the right. It's automatic.
6. **Row actions**: keep `ActionMenu` (the ⋮ kebab). Edit opens the drawer (§3.2). Delete keeps `confirmDeleteWithReason` + `withDeleteReason` exactly as before.
7. **Feedback**: success and error paths use `Notify.fire` (toasts). A status toggle gets a success toast (`t("common.updated_success")`).

### 3.2 Add/Edit forms

**Drawer by default.**
- Give the form component props `{ variant?: "page" | "drawer"; open?; recordId?; initialCompanyId?; initialProjectId?; onCancel?; onSaved? }`, following `src/pages/admin/modules/masters/ward/WardForm.tsx`, which is the reference implementation.
- In drawer mode, `id` comes from `recordId` instead of `useParams`, the company/project route state comes from the initial props (memoised with `useMemo`), and after a save the form calls `onSaved()` instead of `navigate(list)`. Cancel/✕ calls `onCancel()`.
- Render it in `FormDrawer` (`width="lg"` for two-column forms, `"md"` for short ones) with `onSubmit={handleSubmit}` and the Cancel/Save buttons as `footer`.
- On the list, keep the drawer in state as `{ open, id, key }`. Lazy-load the form (`lazy(() => import("./XForm"))` + `<Suspense>`). Mount it only after the first open, and keep it mounted while closed so the slide-out animation plays.
- Add and Edit open it. `onSaved` closes the drawer and reloads the current page.

**Page instead of drawer** when the form is genuinely large or complex. Signs: about 35KB+, maps or route editors, editable sub-tables, multi-step flows, or 25+ fields. Examples are tripPlan, dailyTripAssignment, customerCreation, staffCreation, staffAccessConfig and collectionPoint. Keep these as routed pages, but still apply the section and validation language below. Record the decision in the tracker.

**Inside every form, drawer or page:**
- Group fields into numbered `FormSection`s (1, 2, 3 …) with a title and a one-line description; `columns={2}` is typical.
- Every field sits in `ValidatedField`, which gives the small label, a red `*` for required fields, an inline error message and a shake on error. Wire `error={fieldErrors.x || undefined}`, and bump a `submitAttempts` counter on failed validation (`shakeSignal`).
- A section containing an error gets `hasError`.
- Buttons are Cancel (outline) and Save (primary, spinner while saving). In page mode they sit in a sticky bar on phones.

### 3.3 Read-only / report pages

Audits, reports and log lists with no create flow get §3.1 without the Add button and the drawer: `PageHeader`, the modern toolbar (`toolbar="modern"` directly on `DataTable`, or `ExpandableDataTable` when the rows have more fields than fit), dropdown filters, and Export.

### 3.4 Never

- No horizontal table scroll on desktop.
- No hidden `<Column>`s (they break the expand-row width).
- No new palette or hardcoded hex colours; use the Tailwind brand classes and tokens.
- Don't edit the kit, `index.css`, `SafeDataTable` or the locale files from a page task. Report the need instead.

## 4. The kit (`src/components/common/kit.ts`)

| Export | What it is |
|---|---|
| `PageHeader`, `ExportSlot`, `AddButton` | List header; `ExportSlot slotRef={setExportSlot}` + `documentsSlot={exportSlot}` on the table move the Documents menu into the header as "Export". |
| `ExpandableDataTable` | `SafeDataTable` plus chevron expand. Props: `detailFields`, `renderDetail`, `detailFooter`, `canExpand`, plus all SafeDataTable props (`toolbarExtras`, `onRefresh`, `documentsSlot`, `filterPanel`, `documentActions`, `exportRows`, `lazy` …). |
| `DetailField<T>` | `{ key, label, value: row => node, group?, tone?, full?, hidden? }` |
| `ColumnVisibilityMenu` + `useColumnVisibility(storageKey, columns)` | Optional columns, remembered per viewer. |
| `StatCard`, `StatGrid` | Count-up stat cards (`tone`: primary/amber/red/secondary/blue/neutral). |
| `StatusBadge` | Status pill with dot (`pulse` for live states). |
| `FormDrawer`, `FormSection`, `ValidatedField`, `useShake` | Forms (§3.2). |
| `NotificationBell` | Already in the admin header. |

Also already in place:
- `Notify.fire` toasts with accent border and progress bar.
- The restyled confirm dialog.
- The `ActionMenu` kebab.
- Phone card layout for every stack-mode table.
- Filter dropdowns via `useOptionFilter`.

Layering, lowest to highest:

| Layer | z-index |
|---|---|
| App header/sidebar | ≤70 |
| Fullscreen table | 72 |
| Form drawer | 76/77 |
| shadcn Dialog | 78 |
| Popovers | 80 |
| Confirm dialog | 90 |

## 5. Per-page recipe (checklist)

1. Read the list, the form, `types.ts` and any helpers in full. Note every column and field and its permission key.
2. List page: complete §3.1 steps 1–7.
3. Form: drawer or page (§3.2); sections + `ValidatedField`; keep the routed page working.
4. Convert filters to dropdowns (§3.1.4).
5. Run `npx tsc -b`, ESLint on your files (no new findings versus HEAD), and `npm run build`.
6. Update the tracker line, and record any new i18n keys (key and English text) in your report.

---

## Progress tracker

Status values: `NOT STARTED`, `IN PROGRESS`, `DONE`. "DONE" means built and lint-clean per §1, but not yet authenticated-QA'd by the user, because there are no credentials in the agent sessions.

### Phase 0 — Kit, theme, pilot — DONE (2026-12-01)
- Kit (§4); toasts; confirm dialog; notification bell (real `schedule-operations/staff-notifications` API); ActionMenu; app-wide phone card layout fix (PrimeReact 10 never applied its own stack CSS); "Iris + sky" theme; dropdown filters app-wide; dropdown list width bug fixed (`w-[var(--radix-popover-trigger-width)]`).
- Ward pilot (list + drawer form) approved by the user. It's the reference for §3.

### Phase 1 — Vehicle master — DONE (2026-12-02)
- Done: expandable list (stats, columns menu, insurance-expiry badges, history buttons in the panel); form sectioned with ValidatedField and dropzones.
- Done: Vehicle now uses the Ward reference layout exactly: PageHeader with export slot and Add button, compact columns toolbar, refresh action, and a lazy-loaded `width="lg"` Add/Edit drawer. It retains the existing full-page form for direct routes.
- Done: Vehicle list/form scoped lint, production build, and `git diff --check` pass. The Trip Delay record type was made compatible with `ExpandableDataTable` so the production build is green.
- Authenticated QA still required: add/edit (including both uploads), delete, status toggle, export/import, document history, and maintenance history.

### Phase 2 — Schedule setup (tripPlan, collectionPoint, staffTemplate, alternativeStaffTemplate) — DONE (2026-12-02)
- Trip Plan list now follows Ward/Vehicle anatomy: PageHeader, header export slot, compact column menu, stat cards, refresh, and expandable details. Add/Edit now opens in the same right-side `FormDrawer` flow as Staff Template (with the direct routed form retained as a fallback); it has numbered Route & assignment, Collection stops, and Scheduling sections.
- Collection Point list now uses the same PageHeader, export slot, stats, columns menu, refresh and expandable details. Its form is intentionally a full page and now groups location, coordinates, and bin configuration in a numbered section.
- Staff Template already uses the shared right-side drawer; its form and list are part of the phase baseline.
- Alternative Staff Template now uses the shared right-side Add/Edit drawer and list anatomy.
- Authenticated QA remains required across the phase.
### Phase 3 — Daily operations — DONE (2026-12-02)
- All lists (trip log + report page, trip assignment, weighment, breakdown, retrip, delay report, bin collection event, trip collection point, household collection) on the §3.1 anatomy. Every Add/Edit form opens in the right-hand sheet (Daily Trip Assignment and Weighment use `width="full"`).

### Phase 4 — Remaining modules — DONE (2026-12-02)
- [x] Location masters: city, district, zone, panchayat, plant
- [x] Transport masters: fuel, spareCategory, spareIssue, spareItem, spareStock (+summary), vehicleService, vehicleRepair, vehicleType
- [x] Waste / customer / leader masters (Customer form opens in the sheet: step 1 property picker, then the full form, `width="full"`)
- [x] Superadmin masters & staff (Staff Creation and the tabbed Staff Access Config open in `width="full"` sheets)
- [x] Screen management + audits (User Screen Permission opens in a sheet)
- [x] Complaint management (Add Ticket wizard in a sheet; "Open ticket" stays the read-only detail page)
- [x] Reports & others: trip summary, monthly distance (31 day columns moved into the expand panel), waste summary, workforce day/date reports, base collection, waste collected data (+ form in sheet), attendance

### Columns menu + forms-as-sheets (user request, 2026-12-02) — DONE
- `ExpandableDataTable` builds the Columns menu from its own columns on every list (S.No / Actions locked, in any language); unticked columns leave the row and render in the expand panel (same cell content); remembered per page (`iwms.columns.auto.<path>`). A page's own `ColumnVisibilityMenu` in `toolbarExtras` is folded into the same single menu. The chevron only shows when a row has something to expand.
- Every list page uses `ExpandableDataTable` (the six former plain `toolbar="modern"` tables were converted).
- Every Add/Edit form opens as the right-hand sheet: `useDrawerForm(props, listPath)` (id/route state from props in the sheet, `finish()` / `cancel()`), `useFormDrawerState()` on lists, `FormDrawer width="full"` (≤1180px) for large forms; a form's own sticky action bar is pinned to the sheet bottom (CSS `[data-form-drawer] form > .sticky.bottom-0`). Routed new/edit pages still work.
- i18n: 539 labels added by the redesign live in `src/locales/redesign/{en,hi,ta}.ts`, merged by `loadLocale` (existing keys always win).
- Verified: `tsc` clean, `npm run build` passes, touched files add no lint findings vs HEAD. Not yet verified with a real login.

### Phase 5 — System-wide polish — DONE (2026-12-03), except authenticated QA
- i18n merged (locales/redesign, en/hi/ta).
- Fixed pre-existing bugs: spare category / item / issue / stock and vehicle-service lists now page correctly (page = first/rows+1, server total → "1–10 of N", onPage handles page links + rows-per-page) and their Add button is gated by `<Can action="add">`.
- Teal leftovers: LoadingCard dark surface moved to iris; remaining teal literals are data colours (glass waste type, a ward map fill) and stay.
- Accessibility: Filter toggle has `aria-controls` → labelled "Filters" region; expand panel is a labelled region; Fullscreen moves focus into the table (labelled region, Esc exits) and restores focus on exit. Already in place: labelled icon buttons, `aria-expanded` on chevrons/sections, Radix focus traps in sheets/dialogs, reduced-motion support.
- Performance: 200 rows on one page — ExpandableDataTable 36–66 ms mount vs 32–48 ms for the plain table (noise), ~20 ms re-render after hiding a column. Row animation is CSS-only, capped to the first 10 rows; no virtualization needed.
- Removed unused imports left by the table conversions.
- Remaining: authenticated QA by the user (no credentials in agent sessions). Repo-wide `npm run lint` still reports ~800 errors that pre-date the redesign (not part of this plan).

### Admin Dashboard redesign — DONE (2026-12-03)
- `/admin` rebuilt from scratch as a one-screen overview: header with greeting and compact filters, "Needs attention" chips, 4 headline KPIs with rings, collection trend (Waste/Trips/Issues tabs) beside a live notifications feed, then Complaints (with the 3 latest tickets), Vehicles, Staff, Collections, Top performers and Projects at a glance (only when there are several projects). Each card links to its module, and links are hidden when the viewer lacks the screen permission.
- Removed from this page: master data counts, the date-wise detail table, status-pill walls and the project comparison table (that detail belongs in the modules and Reports).
- New code lives in `src/pages/admin/dashboards/admin/`; `shared.tsx` is unchanged (the Superadmin dashboard still uses it). Colours are theme classes and `--admin-*` tokens only. Same API (`dashboards/admin/`) plus the existing notifications and complaint-ticket endpoints.
- Authenticated QA still required.
- 2026-12-03 (rev 2, user request): the dashboard is project-focused. It opens on the main project: the ★-pinned one (localStorage `iwms.adminDashboard.mainProject`), else `DEFAULT_MAIN_PROJECT_NAME` = "Palakkad BP" in `admin/mainProject.ts`, else the profile's project, else the busiest. A project pill switcher has an "All projects" option. Added a "Today's vehicles" table (fleet-status endpoint, shown with vehicle-status-dashboard view), 6 KPIs, and detailed Trips, Collections, Complaints, Breakdowns & delays, Staff, Fleet health, Top performers and Project setup cards.

### Superadmin Dashboard redesign — DONE (2026-12-03)
- `/admin/superadmin-dashboard` rebuilt from scratch in the same style as the Admin Dashboard: header, needs-attention chips, 6 KPIs, operations trend + sign-in activity, company tiles (click → Admin Dashboard for that company), projects list (sort by waste/completion/issues, integration icons, click → that project), operations snapshot, staff, permissions (changes, staff without access, screen coverage per company), platform setup, notifications, and master data by group.
- Neither dashboard imports `shared.tsx` any more; filters live in `admin/controls.tsx`. `shared.tsx` is still used by the Vehicle Status dashboard.
- Dropped from the old page: the permission explorer matrix and the big sortable tables (staff grants, staff by company/project/role, per-company master counts).

### Vehicle Status redesign + Vehicle Creation link + shared.tsx removal — DONE (2026-12-03)
- `/admin/vehicle-status` rebuilt: header with "Live" indicator, project pills (main ★ first), status chips (filter map + list), day summary strip, map beside a searchable vehicle list (phones: List/Map tabs), CSV export. A vehicle opens in `VehicleDrawer` (right sheet): map/location, today's numbers, supervisor/driver call buttons, Trips (timeline) / Crew / Waste / Issues tabs, footer "Edit vehicle" (transport-masters/vehicle-creation edit) and "Open live status" (when opened elsewhere). `?vehicle=<id>&project=<id>` opens a vehicle directly.
- Vehicle Creation's expand panel shows a "Today" strip (`VehicleTodaySummary`, only for vehicle-status viewers, only active vehicles, fetched on expand) linking to the live page.
- Admin Dashboard "Today's vehicles" rows open the same drawer.
- Deleted `dashboards/shared.tsx` and `vehicleStatus/VehicleDetail.tsx`; pruned unused styling exports from `dashboardUtils.ts`. Silent detail fetch: `useVehicleDetail` in `vehicleStatus/vsShared.ts`.
- 2026-12-03 (rev 2): restored every field the old Vehicle Status page and detail view showed: alternative-staff count, remaining/missed totals, map legend, per-vehicle type/operator/trip type/status/scheduled→actual start/GPS moving+speed/supervisor+phone/remaining/MTD kg, fuller CSV; drawer: condition, GPS update time + "not reported by GPS", late starts, remaining/missed/carried, today's breakdowns/delays/re-trips, trip status filter, trip ID/supervisor/regular crew/stop numbers per trip, stops by waste type, collection × waste weight, chart date labels, breakdown replacement crew/approval/trip IDs, re-trip IDs/reviewed time, delay trip ID, issues CSV export.
