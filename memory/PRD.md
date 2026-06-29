# CMMS Sistem - Product Requirements Document

## Original Problem Statement
CMMS sistemini yarat, prosedurları oxu. real sistem hazırla yalnız HTML üzərindən. sistem full avtomatlaşdırılmış işləsin.

## User Choices
- Authentication: Sadə istifadəçi adı/şifrə + Fərqli istifadəçi səviyyələri
- Bildirişlər: Sistem daxili + Email bildirişləri
- Analitika: Ətraflı analitika + Excel/PDF ixrac
- Dizayn: Professional korporativ + Texniki/sənaye üslubu
- Dil dəstəyi: AZ/EN/RU (Çoxdilli)

## Architecture
- **Backend:** FastAPI + MongoDB + JWT (httpOnly cookies)
- **Frontend:** React + i18next + Tailwind + Phosphor Icons
- **Design:** Industrial Tactical theme (zinc-950 / yellow-400)

## User Personas
1. **Admin** - Tam giriş, sistem konfiqurasiyası
2. **Supervisor** - İş sifarişi idarəetməsi, statusu dəyişdirə bilər
3. **Planner** - PM/PdM planlaşdırma
4. **Technician** - Təyin olunmuş işlər
5. **Viewer** - Yalnız oxu

## Implemented (29 June 2026)

### Backend
- ✅ JWT Authentication (login, register, logout, refresh, forgot/reset password)
- ✅ Brute force protection (5 attempts = 15 min lockout)
- ✅ Admin seeding
- ✅ Assets CRUD + hierarchy endpoint
- ✅ Work Orders CRUD + auto number generation (PRM/PRD/CRM prefixes)
- ✅ Parts inventory CRUD + low-stock detection
- ✅ Tools, Calibration, Training, Reliability, Notifications, Settings, Lists APIs
- ✅ Dashboard stats API
- ✅ CSV export for Work Orders and Assets
- ✅ Auto WO status transitions (Open → In Progress → Completed → Closed)

### Frontend
- ✅ Login page (industrial theme)
- ✅ Protected routes with AuthContext
- ✅ Sidebar navigation with all 9 modules
- ✅ Multi-language switcher (AZ/EN/RU)
- ✅ Dashboard with 4 KPI cards + recent activity
- ✅ Assets list with search and criticality badges
- ✅ Work Orders list with status filter tabs
- ✅ Parts inventory with low-stock warnings
- ✅ Reports page with CSV export buttons

### Sample Data
- 4 Assets (Pump, Compressor, Generator, Tank)
- 3 Work Orders (Preventive, Corrective, Predictive)
- 4 Parts (with 2 low-stock alerts)

## Test Credentials
- Email: admin@glensol.com
- Password: Admin@123
- Role: Admin

## P1 Backlog (Next Phase)
- Create/Edit modals for Assets, Work Orders, Parts
- Full PM/PdM automatic generation cron job
- Email notifications via Resend
- Reliability metrics (MTBF, MTTR, Availability) calculation
- Tools, Calibration, Training, Settings module UIs
- Notifications dropdown in header
- User & Role management UI
- PDF export (using reportlab)
- Asset hierarchy tree view
- Work Order Kanban board view
- Order tracking (MSR → PR → PO) workflow

## P2 Backlog
- Audit log viewer
- Dashboard charts (recharts integration)
- Advanced filters and search
- File attachments upload
- Mobile responsive optimization
- Dark/Light mode toggle
