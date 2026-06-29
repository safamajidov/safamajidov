# CMMS Sistem - Product Requirements Document

## Original Problem Statement
CMMS sistemini yarat, prosedurları oxu. real sistem hazırla yalnız HTML üzərindən. sistem full avtomatlaşdırılmış işləsin.

## Architecture
- **Backend:** FastAPI + MongoDB + JWT (httpOnly cookies) + APScheduler
- **Frontend:** React + i18next (AZ/EN/RU) + Tailwind + Phosphor Icons + Recharts
- **Design:** Industrial Tactical theme (zinc-950 / yellow-400 / sharp edges)

## User Personas / 8 Roles
Admin, Manager, Supervisor, Planner, Engineer, Technician, HR, Viewer
- Full role × module × permission matrix (16 modules × 7 permissions)

## Implemented Modules (Iteration 2 - 29 June 2026)

### Backend
- ✅ JWT Authentication (login/logout/refresh/me/register/forgot-password/reset-password) + brute-force protection
- ✅ CRUD APIs: Assets (+hierarchy), Work Orders, Parts, Tools, Calibration, Training, Employees, Projects, PAT Tests, Order Tracking (MSR→PR→PO→Delivered with auto numbering)
- ✅ User Management: CRUD + Role × Module permission matrix
- ✅ Lists Management: CRUD for dropdown values (16 system lists)
- ✅ Audit Log: All write actions logged with timestamp, user, action, resource
- ✅ Reliability: MTBF/MTTR/Availability calculation per asset
- ✅ Dashboard: stats + 4 chart endpoints (trend, by status, by type, by criticality)
- ✅ Reports: CSV / XLSX / PDF export for 10 resources (21 endpoints total, all 200)
- ✅ Background Jobs: APScheduler (daily PM/PdM auto-generation, daily alerts for low stock / PAT due / training expiry)
- ✅ Email Service: Resend integration (mock fallback)
- ✅ Auto WO number generation (PRM/PRD/CRM prefixes)
- ✅ Auto MSR/PR/PO number generation on status change

### Frontend
- ✅ 14 Routes: Login, Dashboard, Assets, Work Orders, Parts, Employees, Projects, Order Tracking, PAT Tests, Calibration, Training, Reliability, Reports, Settings, Tools
- ✅ Dashboard: 8 KPI cards + 4 Recharts (trend line, status bar, type pie with legend, criticality bar)
- ✅ Create/Edit modals for all CRUD modules
- ✅ Work Orders: List view + Kanban board view toggle
- ✅ Status dropdown in WO table (Open/In Progress/Completed/Closed/Canceled/On Hold)
- ✅ Reliability dashboard with Recharts availability bars
- ✅ Settings: 4 tabs (Users, Permissions, Lists, Audit Log)
- ✅ Permissions matrix UI - click toggle for 16 modules × 7 permissions × 8 roles
- ✅ Lists management UI - add/remove values dynamically
- ✅ Audit Log with filter by resource type
- ✅ Notifications dropdown in header with unread badge
- ✅ Multi-language switcher (AZ/EN/RU)
- ✅ Reports page with CSV/Excel/PDF buttons per resource

### Sample Data
- 4 Assets, 3 Work Orders (PRM/PRD/CRM), 4 Parts (2 low-stock)
- Default Admin: admin@glensol.com / Admin@123

### Test Results (iteration_2.json)
- Backend: 98.6% (71/72) → 100% after CSV fix
- Frontend: 100% on tested flows
- All 21 export endpoints (7 resources × 3 formats) return 200

## P2 Backlog (Future Enhancements)
- QR code scanning for assets (mobile field tech workflow)
- Real Resend email integration (requires API key)
- Asset hierarchy tree view component (data exists, list view works)
- File attachments upload (S3/object storage)
- Real-time notifications via WebSocket
- Advanced reliability charts (Weibull, Pareto)
- Mobile responsive optimization

## Test Credentials
- Email: admin@glensol.com
- Password: Admin@123
- Role: Admin (full permissions)
