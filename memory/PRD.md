# CMMS Sistem - Product Requirements Document

## Original Problem Statement
CMMS sistemini yarat, prosedurları oxu. real sistem hazırla yalnız HTML üzərindən. sistem full avtomatlaşdırılmış işləsin.

## Architecture
- **Backend:** FastAPI + MongoDB (Motor) + JWT httpOnly cookies + APScheduler + WebSockets
- **Frontend:** React + i18next (AZ/EN/RU) + Tailwind + Phosphor Icons + Recharts + Sonner
- **Design:** Industrial Tactical theme (zinc-950 / yellow-400 / sharp edges)
- **Integrations:** Emergent Object Storage (S3), Resend (Email mock), QR Code generation

## User Personas / 8 Roles
Admin, Manager, Supervisor, Planner, Engineer, Technician, HR, Viewer
- Full role × module × permission matrix (16 modules × 7 permissions)

## Iteration 9 Status (30 June 2026) — Spec Sections 2-7 Closure (210/210 backend)

### What's New
- **Auto-fill on select (Section 2):** New `/api/lookup/{asset|employee|project|part}/{id}` endpoints return canonical fields. WO modal auto-fills description/manufacturer/model/serial/area/discipline when first asset is selected (clears when last unselected). Employees modal auto-fills project_name/client on project_wbs selection. Parts modal auto-fills area/manufacturer on parent_asset_id selection.
- **Outlook integration (Section 4):** Per-user `calendar_token` issued via `POST /api/expiry/calendar-token`. `GET /api/expiry/calendar.ics?token=...` returns valid VCALENDAR feed with VEVENT for every PAT/Training/Tool due date, VALARM TRIGGER:-P7D for 7-day Outlook reminder. Users subscribe in Outlook → Add Calendar → From Internet. Past items beyond -365d filtered out.
- **Configurable lead time (Section 4):** Admin sets days_warning + days_critical via Settings → Branding → Expiry Lead Time. Saved in `settings.expiry_lead_time`.
- **Due / Expiring page (Section 4):** Dedicated sidebar item (Hourglass icon) at `/expiring`. Consolidated view: 4 KPI cards (overdue/due≤7d/expiring 8-30d/upcoming>30d), 5 type filter chips (PAT/Training/Tool/Calibration/All), horizon selector (7/14/30/60/90/365 days), sortable table.
- **Unified status taxonomy:** `OVERDUE` / `DUE SOON` / `EXPIRING` / `UPCOMING` across all expiry types (was inconsistent).
- **Excel template download (Section 3):** `GET /api/reports/{resource}/template.xlsx` returns blank xlsx with canonical column headers for 10 modules.
- **Pagination on ALL list routes (Section 7):** parts, employees, projects, tools, training, pat_tests now support `?paged=1&skip&limit&q` envelope while keeping backward-compatible flat-array response for legacy clients.
- **Management KPIs endpoint (Section 6):** `GET /api/dashboard/management-kpis?project_wbs=&start_date=&end_date=&discipline=&area=` returns 16 KPIs (total/open/closed/overdue WO, on_time_rate, backlog_hours, costs, asset_count, critical_assets, low_stock_parts, pat_overdue, pat_due, training_expired, training_expiring, tool_overdue) + 4 breakdowns (by_type, by_priority, by_discipline, by_status). `/api/dashboard/overdue-work-orders` returns list with days_overdue field.

### Endpoints Added
- `GET /api/lookup/{asset|employee|project|part}/{id}`
- `GET /api/expiry/upcoming?days=N`, `POST /api/expiry/calendar-token`, `GET /api/expiry/calendar.ics?token=`, `PUT /api/expiry/lead-time`
- `GET /api/reports/{resource}/template.xlsx`
- `GET /api/dashboard/management-kpis`, `GET /api/dashboard/overdue-work-orders`
- Pagination on parts, employees, projects, tools, training, pat_tests list endpoints

### Test Coverage
- 210/210 backend (171 regression preserved + 39 new iter9 tests in `test_iteration9_features.py`)
- Frontend 100%: Due/Expiring page (4 KPI cards, horizon select, 5 filter chips), Settings Branding tab embeds Expiry Lead Time + Outlook Calendar Subscription, WO asset checkbox triggers /api/lookup/asset, Employees project dropdown triggers /api/lookup/project, Parts parent_asset_id dropdown triggers /api/lookup/asset.

### Still Pending (out of this iteration's scope)
- "Add new menu / remove menu" (custom menus pointing to existing modules) — UI work
- Hide/rename BUILT-IN columns from Settings (Custom Fields only adds new)
- Mapping wizard UI for Excel import (current header-based auto-match works for canonical templates)
- react-window virtualization for tables (only relevant at 1000+ rows; pagination covers most cases)
- Dashboard frontend page refactor to use new /management-kpis filter endpoint

### What's New
- **Dynamic Custom Fields designer** (`/api/custom-fields/{resource_type}` CRUD + reorder):
  - Admin can add/edit/delete/reorder fields per module: asset, work_order, part, employee, project, tool, pat_test, training, order_tracking
  - Field types: text, number, date, select (with options), textarea, checkbox, url
  - Stored separately; field VALUES persist transparently on each resource (Pydantic `extra="allow"` already configured)
  - Validation: snake_case names, reserved names blocked (_id/id/timestamps/reorder), unique per (resource_type, field_name)
  - Frontend: Settings → Custom Fields tab + `CustomFieldsInputs` renders dynamic inputs in Assets/Parts/Employees/Projects/WorkOrders edit modals
- **Performance Phase 3**:
  - Backend pagination + search: `GET /api/assets|/api/work-orders?paged=1&skip=N&limit=M&q=search` returns `{items,total,skip,limit}` envelope; flat array kept for backward compatibility when no params
  - q clamped to 64 chars (regex DoS prevention)
  - Frontend: `Pagination` footer + `useDebounce(350ms)` search input on Assets and WorkOrders pages — server-side filtering
  - Image `loading="lazy"` on login/sidebar logo
- **Chat enhancements**:
  - `GET /api/chat/search?q=...&thread_id=...` — case-insensitive search across visible threads
  - `POST /api/chat/send` now accepts `file_id`, `file_name`, `file_type` (uses existing /api/files/upload S3 storage)
  - `@mention` regex parser extracts emails and roles → creates `chat_mention` notifications + WS push
  - Frontend ChatWidget: global search input in threads view, paperclip attach button, mention autocomplete dropdown with roles + DM contacts, downloadable file pill in message bubbles

### Endpoints Added
- `GET|POST /api/custom-fields/{resource_type}`, `PUT|DELETE /{resource_type}/{field_name}`, `POST /{resource_type}/reorder`, `GET /api/custom-fields` (grouped)
- `GET /api/chat/search?q=&thread_id=`
- `GET /api/assets?paged=1&skip&limit&q` / `GET /api/work-orders?paged=1&skip&limit&q` (backward-compatible envelope)

### Test Coverage
- 171/171 backend (141 regression + 30 new iter8 tests in `test_iteration8_features.py`)
- Frontend: 100% — Settings Custom Fields CRUD UI, dynamic field render in Asset modal, pagination + debounced search on Assets/WO, chat search + @mention dropdown + file attach + file pill in message — all verified end-to-end

### What's New
- **Internal Chat (replaced email integration per user request)**:
  - 1-on-1 direct messages between users; broadcast to a Role (#Admin, #Manager, ...)
  - Real-time delivery via existing WebSocket (`event: chat_message`) + 15s polling fallback
  - Read tracking (auto-marked when thread opened)
  - System messages: SYSTEM avatar, yellow-bordered bubbles, special `is_system` flag
  - Floating widget in `Layout.js` mounted globally (unread badge, contacts panel with role chips + DM list, threads list, conversation view, composer)
  - Body length limit 4000 chars; validation for empty body / missing recipient
- **Cross-linking UI**:
  - `RelatedItems` component renders per-entity related lists: Asset → (Work Orders, Parts, Child Assets, PAT Tests, Calibration); Part → (Parent Asset, Order History); Employee → (Project, Assigned WOs, Trainings); Project → (Employees, Assets, Work Orders)
  - Backend `cross_links.py` returns aggregated related data: `/api/links/asset/{id}`, `/api/links/part/{pn}`, `/api/links/employee/{id}`, `/api/links/project/{wbs}`
  - **Form dropdowns** with existing entity lookup: Parts.parent_asset_id ← assets, Employees.project_wbs ← projects (Asset.parent_asset_id was already dropdown)
- **Expiry alerts as internal chat**: scheduler's daily run now sends a system chat message to the assigned owner email (PAT.owner/test_engineer, Training.employee_email, Tool.responsible_person) when status transitions to OVERDUE/DUE SOON/Expired

### Endpoints Added
- `GET /api/chat/threads` — list user's threads with last message + unread count
- `GET /api/chat/thread/{thread_id}/messages` — fetch + auto mark read
- `POST /api/chat/send` — send DM or role broadcast
- `POST /api/chat/mark-read` — mark thread read
- `GET /api/chat/contacts` — users available for chat
- `GET /api/chat/unread-count` — total unread across all threads
- `GET /api/links/{asset|part|employee|project}/{id}` — related items

### Test Coverage
- 141/141 backend (122 regression preserved + 19 new iter7 tests in `test_iteration7_features.py`)
- Frontend: 100% — chat widget, DM + role broadcast, scrolling messages, RelatedItems on all 4 entity types, dropdowns populated, scheduler PAT-OVERDUE auto chat verified

### What's New
- **Branding & Login customization** (Admin only): site_name, company_name, logo, tagline, primary_color, login title/subtitle, login background, default-credentials toggle. Live preview in sidebar and login page.
- **Menu Ordering**: Admin can reorder/hide sidebar menu items via Settings → Menu Order. Persisted in `settings` collection. Settings menu always visible to Admin.
- **Excel Import** for 10 modules: `POST /api/reports/{resource}/import-xlsx` (multipart .xlsx). Upserts by unique key per collection. Returns `{inserted, updated, skipped, total, errors}`. Admin/Manager only.
- **Extended schemas** (extra="allow" + explicit optional fields):
  - Employees: 30 fields (cost_center, project_wbs, ppe_size, boot_size, alternate_email, cv_file, timesheet_folder_path, etc.)
  - Project Info (renamed from Projects in UI): added document_folder_path
  - Assets: 15 fields (asset_sub_type_id, part_number, area_location_service, asset_image_path, document_file, cost, etc.)
  - Work Orders: 36 fields (request_no, discipline, permit_no, isolation_no, materials, tools, report_file, etc.)
  - Parts: 37 fields (mmid, eol_date, eos_date, ltb_date, obsolescence_risk, etc.)
  - PAT Tests: pat_id, location, owner, test_methodology, certificate_scan_file, etc.
  - Tools: 20 fields (category, condition, calibration_vendor, certificate_scan_file, handover_to, record_status). Auto-computed next_calibration_date.
  - Training: 13 fields (employee_id, full_name, category, trainer_company, duration_hours, score, certificate_file). Now full CRUD.
  - Order Tracking: cost, mail_attachment, comments.
- **Login UI**: Empty placeholders (no autofill text). Title/subtitle/logo driven by BrandingContext (fetched before auth).
- **Performance**: 
  - React.lazy + Suspense for 13 routes → faster initial bundle
  - 20+ new MongoDB indexes (status, criticality, asset_ids, wo_status, priority, target_date, parent_asset_id, project_wbs, etc.)
- **i18n**: Added branding, menuOrder, excelImport, projectInfo keys in AZ/EN/RU.

### Endpoints Added
- `GET /api/settings/branding` (no auth — Login page can read pre-login)
- `PUT /api/settings/branding` (Admin only)
- `GET /api/settings/menu-order` (auth)
- `PUT /api/settings/menu-order` (Admin only)
- `POST /api/reports/{resource}/import-xlsx` (Admin/Manager only)

### Test Coverage
- 122/122 backend (105 regression preserved + 17 new iter6 tests in `test_iteration6_features.py`)
- Frontend: 100% — all 8 settings tabs, 13 lazy routes, branding live update, empty placeholders verified

### Backend (105/105 tests PASS)
- JWT Auth (login/logout/refresh/me/register/forgot/reset) + brute-force protection
- CRUD APIs: Assets (+hierarchy), Work Orders (multi-asset), Parts, Tools, Calibration, Training, Employees, Projects, PAT Tests, Order Tracking (MSR→PR→PO→Delivered)
- User Management + Role × Module permission matrix
- Lists Management (16 system lists)
- Audit Log (all write actions)
- Reliability (MTBF/MTTR/Availability)
- Dashboard stats + 4 chart endpoints
- Reports: CSV / XLSX / PDF (21 endpoints)
- **Background jobs (APScheduler):** daily PM/PdM auto-WO, daily low-stock/PAT/training alerts
- **Auto-MSR (Iteration 4):** stock transition → Below Minimum auto-creates MSR-YYYY-NNNNN in order_tracking with idempotency check (no duplicate while MSR/PR/PO open)
- **Approval workflows:** multi-level, /api/approvals/* (request/action/action-by-resource)
- **QR codes:** /api/qr/asset|work-order|part/{id} PNG generation
- **File uploads:** S3 via Emergent Object Storage (25MB limit)
- **Realtime:** /api/ws WebSocket + ws-token issuance
- **DB Backup/Restore:** /api/backup/export ZIP + /api/backup/import (merge/replace)
- Email service: Resend integration (mock fallback)
- Auto WO numbering (PRM/PRD/CRM)
- Auto MSR/PR/PO numbering

### Frontend (15 routes, all tested)
- Login, Dashboard (8 KPIs + 4 Recharts), Assets (list/tree toggle), Work Orders (list/kanban + multi-asset checkboxes), Parts, Tools, Employees, Projects, Order Tracking, PAT Tests, Calibration, Training, Approvals, Reliability, Reports, Settings (4 tabs: Users / Permissions / Lists / Audit Log + Backup)
- QR Code button on every Asset/WO row → modal with PNG + Print
- File Attachments inside edit modals (asset/work_order resourceType)
- Real-time notifications dropdown with WebSocket + 30s polling fallback
- Multi-language switcher (AZ/EN/RU)
- Mobile responsive (sidebar drawer, mobile-menu-btn)
- Full data-testid coverage for automated testing

### Sample Data
- 6 Assets (4 base + 2 multi-asset test), 7 Work Orders (PRM/PRD/CRM, including 3 multi-asset), 4 Parts (2 low-stock)
- Default Admin: admin@glensol.com / Admin@123

### Automation Chains (SAP/Maximo parity)
1. **PM/PdM cycle:** WO closed → daily cron checks frequency → auto-generates next WO if next_date ≤ 7d window
2. **Low stock:** PUT /parts qty drop → stock_status update → notify Planner+Manager+Admin → **auto-create MSR** (if no open MSR) with reorder qty = max(reorder*2 - on_hand, minimum)
3. **PAT/Training expiry:** daily cron updates status (OK/DUE SOON/OVERDUE/Expiring/Expired) + sends notifications
4. **Approval flow:** WO Closed request → multi-approver → all approve → WO auto-Closed + notification
5. **Failure report:** WO with failure flag → auto-create Corrective WO with Critical priority

## Test Results
- iteration_1.json: initial backend (passing)
- iteration_2.json: 71/72 → 100% after CSV fix
- iteration_3.json: 98/98 backend, frontend 85% (3 testid gaps)
- iteration_4.json: **105/105 backend + 100% frontend** (all iter_3 gaps fixed, auto-MSR verified)

## Backlog / Future Enhancements (P2)
- Advanced reliability charts (Weibull, Pareto)
- Real Resend email integration (requires user API key)
- Mobile native app companion
- IoT sensor ingestion for PdM triggering
- Custom dashboard builder per user role
- AI-powered failure prediction (LLM integration)
- Vendor/supplier portal for PR/PO direct submission

## Test Credentials
- Email: admin@glensol.com
- Password: Admin@123
- Role: Admin (full permissions)
