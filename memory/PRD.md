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

## Iteration 4 Status (29 June 2026) — Production-ready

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
