# Glensol CMMS – Product Requirements Document

## Original Problem Statement
Build a fully-automated CMMS (Computerized Maintenance Management System) for industrial maintenance teams. After multiple over-engineered iterations the user demanded a **HARD RESET** to a minimal foundation, then asked for every module to be built using the **Project Info** module as the *exact* template.

## User Preferences
- **Language**: Azerbaijani (az) — agent must reply in Azerbaijani.
- Strict scope discipline; do not invent unrelated modules.

## Roles & Auth
- Email + Password login. No placeholders in inputs.
- 8 roles: Admin, Management, Planner, Supervisor, Technician, Storekeeper, HR-Training, Viewer.

## Sidebar (13 menus)
Dashboard · Project Info · Employees · Assets · Work Orders · Parts · Order Tracking · PAT Test · Tools · Training Plan · Reliability · Due / Expiring · Settings.

## Canonical Module Pattern (DataModule.jsx)
- Server-paged data table (skip/limit 25), debounced global search, per-column filter row.
- Status badge colours; add/edit modal with text / textarea / date / number / boolean / select / linked-dropdown / file-upload / computed (read-only) fields.
- Linked dropdowns can auto-fill other fields from the source record.
- Blank Template / Export / Import buttons hit `/api/reports/{resource}/{template.xlsx|xlsx|import-xlsx}`.
- File upload hits `/api/files/upload` (Emergent object storage).

## Auto-calculated fields
- **Employees**: full_name = first_name + " " + last_name.
- **PAT Test**: re_test_due_date = test_date + re_test_interval_months.
- **Tools**: next_calibration_date = last_calibration_date + calibration_interval_months.
- **Reliability**: MTBF = total_operation_hours / failures; MTTR = total_downtime_hours / failures; Availability % = total_operation_hours / (total_operation_hours + total_downtime_hours) × 100.

## Expiry Tracking (NEW – iter 11)
- 3-tier taxonomy: **Valid / Expiring Soon / Expired**, plus 4-tier severity: `ok / notice / warning / critical`.
- Configurable lead times (default 30 / 14 / 7 days): `lead_warning`, `lead_notice`, `lead_critical`. Persisted in `settings` collection, key `expiry_lead_time`. Editable by Admin via `PUT /api/expiry/lead-time` (accepts legacy 2-tier keys as fallback).
- Endpoints:
  - `GET /api/expiry/upcoming?days=N&lead_warning=&lead_notice=&lead_critical=` → `{ items[], counts{}, by_module{}, lead_time{} }`. Aggregates PAT (re_test_due_date), Training (expiry_date), Tools (next_calibration_date).
- Frontend:
  - `/due-expiring` page — sortable table, horizon selector (30/60/90/180/365), module + status filters, admin-only lead-time editor.
  - Top-bar **NotificationBell** in Layout.js polls every 60 s, shows badge with total expired+expiring count, dropdown lists the first 12 with deep-link to module.

## Management Dashboard (NEW – iter 11)
- Filter bar: Project (WBS), From Date, To Date, Discipline, Area/Location.
- 5 KPI cards: Total / Open / In Progress / Closed / Overdue work orders.
- 4 charts (recharts): By Maintenance Type (pie), By Priority (bar), By Status (bar), By Discipline (bar).
- 4 secondary KPI cards: On-Time Rate %, Backlog (WOs + man-hours), Maintenance Cost, PO Value.
- Lists: Overdue Work Orders, Low-Stock Parts (≤ reorder_point), Upcoming Expiries.
- Expiry overview triplet (PAT Test / Training / Tool Calibration) with Valid/Expiring/Expired counts.
- Reliability table for top critical assets (Failures, MTBF, MTTR, Availability).
- Asset Criticality pie + side stats (Total Assets, Critical Assets, Low Stock Parts, Upcoming Expiries).
- New backend endpoints:
  - `GET /api/dashboard/management-kpis?project_wbs=&start_date=&end_date=&discipline=&area=` – kpis + by_* arrays + expiry_overview.
  - `GET /api/dashboard/filter-options` – distinct projects/disciplines/areas.
  - `GET /api/dashboard/low-stock-parts?limit=N`.
  - `GET /api/dashboard/reliability-kpis?top=N`.
  - `GET /api/dashboard/overdue-work-orders` (pre-existing).

## What's Implemented
- **iter 0–9** (pre-hard-reset): legacy complex iterations (ignored).
- **iter 10** (2026-02-XX): all 10 module pages + reusable DataModule; backend resource routers + reports.py template columns. Backend 49/49 PASS, frontend 100%.
- **iter 11** (2026-02-XX): Expiry tracking + NotificationBell + full Management Dashboard. Backend 10/10 new + 49/49 regression PASS; one HIGH bug (PUT /lead-time used legacy 2-tier keys) caught & fixed; minor cosmetic testid mismatches left as-is.

## Backlog / P1
- Server-side per-column filtering across modules (currently filters the visible page only).
- Expand the dashboard's expiry_overview with severity sub-counts (critical/warning/notice) per module.
- Reliability xlsx export endpoint to share the standard `/api/reports/<resource>/*` pipeline.

## Backlog / P2
- Bulk delete, saved filter presets, inline edit, audit log viewer per record.
- WebSocket-pushed notifications instead of 60-s polling for the bell.
- Email digest of due/expiring items via the existing notification subsystem.

## Credentials
See `/app/memory/test_credentials.md` (Admin: `admin@glensol.com` / `Admin@123`).
