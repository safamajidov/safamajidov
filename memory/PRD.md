# Glensol CMMS – Product Requirements Document

## Original Problem Statement
Build a fully-automated CMMS (Computerized Maintenance Management System) for industrial maintenance teams. After multiple over-engineered iterations the user demanded a **HARD RESET** to a minimal foundation, then asked for every module to be built using the **Project Info** module as the *exact* template (data table with pagination + global search + per-column filters; Add/Edit/Delete form; Excel template/export/import; linked dropdowns for foreign-key fields with auto-fill of related fields; auto-calculated computed fields where applicable).

## User Preferences
- **Language**: Azerbaijani (az) — agent must reply in Azerbaijani.
- **Strict scope discipline**: build only what is asked; never invent unrelated modules.

## Roles & Auth
- Email + Password login. No placeholders in the input fields.
- 8 roles: Admin, Management, Planner, Supervisor, Technician, Storekeeper, HR-Training, Viewer.

## Sidebar (12 menus, all live)
1. Dashboard – placeholder
2. Project Info – `/projects`
3. Employees – `/employees`
4. Assets – `/assets`
5. Work Orders – `/work-orders`
6. Parts – `/parts`
7. Order Tracking – `/order-tracking`
8. PAT Test – `/pat-tests`
9. Tools – `/tools`
10. Training Plan – `/training`
11. Reliability – `/reliability` (read-only, computed)
12. Settings – `/settings`

## Canonical Module Pattern
All 10 data modules share the same UX, implemented via the reusable `frontend/src/components/DataModule.jsx` component:
- Server-paged data table (skip / limit 25).
- Global debounced search bar.
- Per-column filter row (toggleable via the **Filters** button).
- Status badge colours for select-type columns.
- Add/Edit modal with: text / textarea / date picker / number / boolean / select / linked-dropdown / file-upload / computed (read-only) fields.
- Linked dropdowns optionally auto-fill other fields from the source record (e.g. Training’s Employee dropdown fills full_name + job_title).
- **Blank Template** button → `/api/reports/{resource}/template.xlsx`.
- **Export** button → `/api/reports/{resource}/xlsx`.
- **Import** button → upload xlsx, upsert by unique key, summarised result (inserted/updated/skipped + per-row errors).
- File upload field → `/api/files/upload` (Emergent object storage).

## Auto-calculated fields
- **Employees**: `full_name` = `first_name + " " + last_name`.
- **PAT Test**: `re_test_due_date` = `test_date + re_test_interval_months`.
- **Tools**: `next_calibration_date` = `last_calibration_date + calibration_interval_months`.
- **Reliability**: per asset → `MTBF = total_operation_hours / failures`, `MTTR = total_downtime_hours / failures`, `Availability % = total_operation_hours / (total_operation_hours + total_downtime_hours) × 100`. `failures` and hour totals pulled from Work Orders.

## Backend (FastAPI + MongoDB)
- Routers: auth, projects, employees, assets, work_orders, parts, order_tracking, pat_tests, tools, training, reliability, reports, files, settings, users, audit_log, calibration, custom_fields, dashboard, lookup, notifications, approvals, backup, qr_codes, lists_router, ws.
- All resource routers expose CRUD + paged listing (`?paged=1&skip=&limit=&q=`).
- `routers/reports.py` owns Excel template / export / import; `TEMPLATE_COLUMNS` keeps the exact spec ordering per resource.
- All Pydantic models declare `ConfigDict(extra="allow")` so spec-only fields are accepted.

## What's Implemented (2026-02-XX – iter10)
- Hard reset → foundation only (auth, sidebar, EmptyPage).
- Project Info module fully built as the canonical template.
- All 10 modules wired with reusable `DataModule.jsx`:
  - ProjectInfo, Employees, Assets, WorkOrders, Parts, OrderTracking, PATTests, Tools, Training, Reliability.
- `App.js` routes the 12 sidebar paths to the right pages.
- `reports.py` TEMPLATE_COLUMNS rewritten to the exact field specs.
- WorkOrders’ `parent_asset_id` is marked required so the backend `asset_ids` contract is never violated.
- Verified via `testing_agent_v3_fork` iter10: **Backend 49/49 PASS**, **Frontend 100%** spec coverage.

## Backlog / P1
- (Optional) Add `/api/reports/reliability/{template,xlsx}` endpoints if user wants Reliability to share the standard export pipeline.
- (Optional) Server-side per-column filtering (currently filters the visible page only).
- (Optional) Dashboard page – right now placeholder.

## Backlog / P2
- Bulk delete from table.
- Saved filter presets per user.
- Inline edit (double-click cell).
- Audit log viewer per record (`RelatedItems` already exists).
- Notifications widget hookup (websocket router already exists).

## Known Spec Notes
- Order Tracking: backend requires `quantity` (defaulted to 1 via hidden formHidden column).
- Training: backend requires `employee_email` + `training_date` — both auto-populated by the Employee linked dropdown / fallback in `beforeSave`.
- Reliability: read-only (no CRUD/Import/Template) — exports via client-side CSV.

## Credentials
See `/app/memory/test_credentials.md`.
