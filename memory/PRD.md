# Glensol CMMS – Product Requirements Document

## Original Problem Statement
Fully-automated CMMS with auth (8 roles), 10 modules built from the canonical Project Info template, expiry tracking, management dashboard, fully-automated Work Order lifecycle, and a Settings page that genuinely controls menus / branding / login / per-module schema and inter-module relationships.

## User Preferences
- **Language**: Azerbaijani (az).
- Strict scope discipline; do not invent unrelated modules.

## Sidebar (13 menus, db-driven)
Dashboard · Project Info · Employees · Assets · Work Orders · Parts · Order Tracking · PAT Test · Tools · Training Plan · Reliability · Due / Expiring · Settings. **Loaded from `/api/settings/menu-order` via `MenuContext`**, with admin-saved order / labels / icons / hidden flags applied live.

## Modules (iter 10)
All 10 modules use the reusable `DataModule.jsx`: paged table, global search, per-column filters, CRUD modal (text / textarea / date / number / boolean / select / linked / computed / file), status badges, Excel template / export / import, file upload, linked-dropdown auto-fill, computed fields.

## Expiry Tracking + Notification Bell (iter 11)
- 3-tier status `Valid / Expiring Soon / Expired` + 4-tier severity. Lead times configurable (default 30/14/7) via `/api/expiry/lead-time`.
- `/due-expiring` consolidated page + top-bar `NotificationBell` polling `/api/expiry/upcoming` every 60 s.

## Management Dashboard (iter 11/13)
- **No filter bar** (removed in iter 13 — Block 5).
- 5 KPI cards (Total/Open/In Progress/Closed/Overdue), 4 charts (recharts), 4 secondary KPI cards (On-Time Rate, Backlog, Maint Cost, PO Value), lists (Overdue WOs / Low-Stock Parts / Upcoming Expiries), 3 expiry-overview tiles (PAT/Training/Tools), Reliability table for critical assets, Asset Criticality pie + side stats. All from real data.

## Work Order Full Automation (iter 12)
1. **Atomic per-type counter** `counters` collection — PRM/PRD/CRM-####, never reused.
2. **Machine-readable Frequency** `(value, unit)`; legacy text parsed.
3. **Auto-regen on closure** for PM/PdM — `auto_regenerate()` creates exactly one next-cycle WO (status=Scheduled, target = WCD + interval), copies/resets fields per spec, sets `requested_by='System (Auto)'`, flags parent `next_generated=True` (idempotent + self-heal). CRM never regenerates.
4. **Release window** — daily scheduler promotes Scheduled→Open when ≤ 30 days; sends in-app chat alerts to `assigned_to` + reporting manager + discipline owner; bumps bell.
5. **Daily scheduler** — APScheduler 00:30 UTC. Admin manual trigger via `POST /api/work-orders/run-automation`. Past-target non-Closed WOs flagged `is_overdue`.
6. **GET tabs** — `?view=active|scheduled|all`.

## Users ↔ Employees + Super-Admin (iter 13 – Block 1)
- Each user has `employee_id` linking to one Employee record. `/api/users` returns `user.employee` snapshot.
- One designated **Super-Admin** (`is_super_admin: true`). Only they can access Settings (menu hidden + route gated).
- Admin can create / edit / deactivate users, link them to Employees, assign role from 8 options, reset passwords.
- Endpoints:
  - `GET /api/users/employees-for-linking` — employees with `already_linked` flag for dropdown.
  - `POST /api/users/transfer-super-admin { target_user_id }` — atomic transfer; target gets `role=Admin` + `is_super_admin=true`.
- Safeguards: cannot demote / deactivate / delete the Super-Admin (must transfer first); cannot demote/deactivate/delete the last active Admin.
- Self-heal at first `GET /api/users` promotes first Admin to Super-Admin if none exists.

## Settings (iter 13 – Block 2)
- **Backend `/api/settings/menu-order`** stores `{ order, hidden, labels, icons, custom }` and returns a resolved `menus[]` consumed by `MenuContext`.
- **Menu Manager**: reorder (arrows), rename inline, change icon (Phosphor name dropdown), show/hide, reset.
- **Branding**: change app name + logo (header + login). Persisted via `/api/settings/branding`.
- **Login Screen Editor**: title, subtitle, logo URL, background URL through branding fields. Email/password inputs stay placeholder-free.
- **Settings is now Super-Admin only** (`_require_admin → is_super_admin gate`).
- All updates are **live** — `MenuContext.reload()` runs after Save and the sidebar refreshes without reloading the page.

## Work Orders – Sub Asset ID linked (iter 13 – Block 4)
- `asset_sub_type_id` is now a **linked dropdown** to Assets (like `parent_asset_id`).
- When a Parent Asset is selected, sub-options are filtered to its children if any exist; otherwise the full Assets list is shown (graceful fallback).
- Selecting a sub-asset auto-fills `asset_description`, `manufacturer`, `model`, `serial_number`, `area_location_service`.
- Powered by a new `linkedFilter(form, opts)` prop in `DataModule.jsx`.

## Auto-calculated fields (kept from earlier iters)
- Employees `full_name`, PAT `re_test_due_date`, Tools `next_calibration_date`, Reliability MTBF/MTTR/Availability.

## What's Implemented (timeline)
- iter 10 — 10 modules + DataModule (49/49 PASS).
- iter 11 — Expiry + NotificationBell + Dashboard (10/10 + 49 regression PASS).
- iter 12 — WO full automation (28/28 PASS).
- iter 13 — Blocks 1+2+4+5 (Users↔Employees + Super-Admin, Settings menu/branding live, WO sub-asset linked, Dashboard filter bar removed). **Backend 22/22 PASS · Frontend 14/14 PASS**. 1 CRITICAL Pydantic bug found and patched in-flight (`MenuOrderUpdate` missing fields).

## Backlog
- **Block 3 (deferred — explicitly noted by user as the hardest):**
  - 3.1 Field / Column Manager per module (add/rename/hide/reorder fields; reflect in table, form, Excel).
  - 3.2 Relationship Builder (configurable linked dropdowns between modules).
- (P1) Settings i18n consistency (tabs render in Azerbaijani while body is English).
- (P1) Replace MenuContext static fallback with a loader-state to avoid the brief flicker on first load.
- (P1) JWT claim for is_super_admin to remove the per-call `users.find_one`.
- (P1) `list_users` N+1 → single `$in` for employee lookup.
- (P2) Bulk delete, saved filter presets, inline edit, multi-tenant, WebSocket push for the bell, email digests.

## Credentials
See `/app/memory/test_credentials.md` (Admin / Super-Admin: `admin@glensol.com` / `Admin@123`).
