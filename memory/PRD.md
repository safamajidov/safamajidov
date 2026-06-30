# Glensol CMMS – Product Requirements Document

## Original Problem Statement
Build a fully-automated CMMS for industrial maintenance teams. After a HARD RESET the user demanded:
- 10 modules with the canonical "Project Info" template (CRUD + per-column filters + Excel import/export/template).
- An expiry tracking + notifications layer over PAT, Training and Tool calibration.
- A Management Dashboard driven by real data.
- A fully-automated Work Order lifecycle (atomic numbering, machine-readable frequency, auto-regen on closure for PM/PdM, release window, daily scheduler, chat alerts).

## User Preferences
- Language: **Azerbaijani (az)** — agent must reply in Azerbaijani.
- Strict scope discipline; do not invent unrelated modules.

## Sidebar (13 menus)
Dashboard · Project Info · Employees · Assets · Work Orders · Parts · Order Tracking · PAT Test · Tools · Training Plan · Reliability · Due / Expiring · Settings.

## Modules (iter 10)
All 10 data modules share the reusable `frontend/src/components/DataModule.jsx` pattern: paginated table, debounced global search, per-column filters, CRUD modal with text / textarea / date / number / boolean / select / linked-dropdown (with auto-fill) / file / computed fields, status colour badges, Excel template/export/import buttons, file uploads via `/api/files/upload`. Reliability is read-only and computed from Work Orders.

## Auto-calculated fields
- Employees: `full_name` = `first_name + " " + last_name`.
- PAT Test: `re_test_due_date` = `test_date + re_test_interval_months`.
- Tools: `next_calibration_date` = `last_calibration_date + calibration_interval_months`.
- Reliability: MTBF/MTTR/Availability derived from Work Orders.

## Expiry Tracking + Notification Bell (iter 11)
- 3-tier taxonomy: **Valid / Expiring Soon / Expired**; 4-tier severity ok/notice/warning/critical.
- Configurable lead times (default 30/14/7 days) persisted in `settings` collection key `expiry_lead_time`, editable by Admin via PUT `/api/expiry/lead-time` (accepts 3-tier and legacy 2-tier keys).
- Endpoint `GET /api/expiry/upcoming?days=N&lead_warning=&lead_notice=&lead_critical=` aggregates PAT, Training, Tools and returns `{ items, counts, by_module, lead_time }`.
- Frontend: `pages/Expiring.js` sortable consolidated page + `components/NotificationBell.jsx` (polls every 60 s in top bar).

## Management Dashboard (iter 11)
- Filter bar: Project (WBS), From/To Date, Discipline, Area.
- 5 KPI cards: Total / Open / In Progress / Closed / Overdue WO.
- 4 charts (recharts): Maintenance Type pie, Priority bar, Status bar, Discipline bar.
- 4 secondary KPI cards: On-Time Rate, Backlog (count + man-hours), Maintenance Cost, PO Value.
- Lists: Overdue WOs, Low-Stock Parts (≤ reorder_point), Upcoming Expiries, Critical-Asset Reliability table.
- Expiry overview triplet (PAT / Training / Tools) with Valid/Expiring/Expired counts.
- Asset Criticality pie + side stats.
- Endpoints: `/api/dashboard/management-kpis`, `/filter-options`, `/low-stock-parts`, `/reliability-kpis`, `/overdue-work-orders`.

## Work Order Full Automation (iter 12) — NEW
1. **Atomic per-type counter** in MongoDB `counters` collection.
   - Preventive → `PRM-####`, Predictive → `PRD-####`, Corrective → `CRM-####`.
   - `next_wo_no(db, maintenance_type)` uses `findOneAndUpdate({$inc:{seq:1}}, upsert)` with `ReturnDocument.AFTER` — safe under concurrency, NEVER reuses numbers, even after deletion. Seeded once from any pre-existing max number.
   - `GET /api/work-orders/counters/status` returns `{ <Type>: { prefix, current, next } }` for UI.
2. **Frequency value + unit** (machine-readable). `parse_frequency()` accepts explicit `frequency_value` + `frequency_unit` or legacy text (Daily / Weekly / Bi-Weekly / Monthly / Quarterly / Semi-Annual / Annual / N Months …) and normalises to `{value, unit, label}`. Units: Days / Weeks / Months / Years.
3. **Auto-regen on closure** (PM / PdM only). When `wo_status` transitions to Completed or Closed: `auto_regenerate(db, wo_no)` creates EXACTLY ONE next-cycle WO with `wo_status='Scheduled'`, `target_date = work_completion_date + interval`, copies the spec'd fields, resets man_hours/start_date/etc., sets `requested_by='System (Auto)'`, sets `generated_from_wo_no=<parent>` and flags the parent with `next_generated=True` + `next_wo_no=<child>`. Idempotency guard inside `auto_regenerate` prevents duplicates. Corrective never regenerates. Self-heal path: if a parent is already terminal but never regenerated (e.g. legacy import), the next PUT touching its status fires the regen.
4. **Release window**. `release_due_scheduled_wos(db, window_days=30)` promotes Scheduled PM/PdM WOs whose `target_date ≤ today+30d` to Open and sends an in-app chat message to `assigned_to` + their `reporting_manager` (looked up via `employees`) + discipline owner (employees whose `job_title` matches discipline). Also drops a notification row for the bell.
5. **Daily scheduler**. `apscheduler` cron job at 00:30 UTC runs `run_wo_automation_daily(db)` (release + overdue flag). `mark_overdue_wos(db)` sets `is_overdue=True` for non-Closed WOs with past `target_date`. Admin/Management can trigger manually via `POST /api/work-orders/run-automation`.
6. **GET tabs**. `GET /api/work-orders?view=active` (default) excludes Scheduled. `?view=scheduled` returns only Scheduled. `?view=all` returns everything.
7. **UI**. `WorkOrders.js` shows 3 tabs (Active / Scheduled-Upcoming / All), a "Next numbers" counter strip, a "Run Daily Automation" button for admins, and a banner on the Scheduled tab. Frequency value+unit form fields with a computed Frequency label. `DataModule.jsx` extended with `extraQuery` prop. `Layout.js` now mounts the global `ChatWidget` for in-app messaging.

## What's Implemented (timeline)
- iter 10 (2026-02-XX): All 10 modules + DataModule (49/49 backend PASS).
- iter 11 (2026-02-XX): Expiry tracking, NotificationBell, Management Dashboard (10 new + 49 regression PASS).
- iter 12 (2026-06-30): Work Order full automation — atomic numbers, frequency normalisation, auto-regen, release window, daily scheduler, chat alerts, view tabs (28/28 PASS, 0 bugs).

## Backlog / P1
- Gate the "Scheduled" status select to PM/PdM only in the UI (Corrective Scheduled would otherwise never release).
- Server-side per-column filtering across all modules.
- WebSocket push for the notification bell instead of 60 s polling.

## Backlog / P2
- Email digest of due/expiring items.
- Bulk delete, saved filter presets, inline edit, audit-log viewer per record.
- Multi-tenant workspaces.

## Credentials
See `/app/memory/test_credentials.md` (Admin: `admin@glensol.com` / `Admin@123`).
