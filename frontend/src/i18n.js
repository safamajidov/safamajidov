import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const resources = {
  az: {
    translation: {
      // Auth
      "login": "Giriş",
      "logout": "Çıxış",
      "email": "E-poçt",
      "password": "Şifrə",
      "firstName": "Ad",
      "lastName": "Soyad",
      "register": "Qeydiyyat",
      "forgotPassword": "Şifrəni unutmusunuz?",
      
      // Navigation
      "dashboard": "Dashboard",
      "assets": "Avadanlıqlar",
      "workOrders": "İş Sifarişləri",
      "parts": "Ehtiyat Hissələri",
      "tools": "Alətlər",
      "calibration": "Kalibrasiya",
      "training": "Təlimlər",
      "reports": "Hesabatlar",
      "settings": "Tənzimləmələr",
      "reliability": "Etibarlılıq",
      "notifications": "Bildirişlər",
      
      // Dashboard
      "totalWorkOrders": "Ümumi İş Sifarişləri",
      "openWorkOrders": "Açıq İş Sifarişləri",
      "inProgressWorkOrders": "Davam Edən İşlər",
      "completedWorkOrders": "Tamamlanmış İşlər",
      "lowStockParts": "Az Stoklu Hissələr",
      "criticalAssets": "Kritik Avadanlıqlar",
      "recentActivity": "Son Fəaliyyətlər",
      
      // Work Orders
      "createWorkOrder": "İş Sifarişi Yarat",
      "workOrderNumber": "İş Sifarişi №",
      "workTitle": "İş Başlığı",
      "maintenanceType": "Texniki Xidmət Növü",
      "workType": "İş Növü",
      "priority": "Prioritet",
      "status": "Status",
      "assignedTo": "Təyin Edildi",
      "targetDate": "Hədəf Tarix",
      "preventive": "Profilaktik",
      "predictive": "Proqnozlaşdırılan",
      "corrective": "Düzəldici",
      
      // Assets
      "assetId": "Avadanlıq ID",
      "description": "Təsvir",
      "category": "Kateqoriya",
      "criticality": "Kritiklik",
      "location": "Yerləşmə",
      "manufacturer": "İstehsalçı",
      "model": "Model",
      "serialNumber": "Seriya Nömrəsi",
      
      // Parts
      "partNumber": "Hissə Nömrəsi",
      "stockLocation": "Anbar Yeri",
      "onHandQuantity": "Əldə Olan Miqdar",
      "minimumStock": "Minimum Stok",
      "reorderPoint": "Sifariş Nöqtəsi",
      "unitCost": "Vahid Qiymət",
      
      // Common
      "save": "Yadda Saxla",
      "cancel": "Ləğv Et",
      "delete": "Sil",
      "edit": "Redaktə Et",
      "create": "Yarat",
      "search": "Axtar",
      "filter": "Filtr",
      "export": "İxrac",
      "actions": "Əməliyyatlar",
      "loading": "Yüklənir...",
      "noData": "Məlumat yoxdur"
    }
  },
  en: {
    translation: {
      // Auth
      "login": "Login",
      "logout": "Logout",
      "email": "Email",
      "password": "Password",
      "firstName": "First Name",
      "lastName": "Last Name",
      "register": "Register",
      "forgotPassword": "Forgot Password?",
      
      // Navigation
      "dashboard": "Dashboard",
      "assets": "Assets",
      "workOrders": "Work Orders",
      "parts": "Parts",
      "tools": "Tools",
      "calibration": "Calibration",
      "training": "Training",
      "reports": "Reports",
      "settings": "Settings",
      "reliability": "Reliability",
      "notifications": "Notifications",
      
      // Dashboard
      "totalWorkOrders": "Total Work Orders",
      "openWorkOrders": "Open Work Orders",
      "inProgressWorkOrders": "In Progress",
      "completedWorkOrders": "Completed",
      "lowStockParts": "Low Stock Parts",
      "criticalAssets": "Critical Assets",
      "recentActivity": "Recent Activity",
      
      // Work Orders
      "createWorkOrder": "Create Work Order",
      "workOrderNumber": "WO Number",
      "workTitle": "Work Title",
      "maintenanceType": "Maintenance Type",
      "workType": "Work Type",
      "priority": "Priority",
      "status": "Status",
      "assignedTo": "Assigned To",
      "targetDate": "Target Date",
      "preventive": "Preventive",
      "predictive": "Predictive",
      "corrective": "Corrective",
      
      // Assets
      "assetId": "Asset ID",
      "description": "Description",
      "category": "Category",
      "criticality": "Criticality",
      "location": "Location",
      "manufacturer": "Manufacturer",
      "model": "Model",
      "serialNumber": "Serial Number",
      
      // Parts
      "partNumber": "Part Number",
      "stockLocation": "Stock Location",
      "onHandQuantity": "On Hand Quantity",
      "minimumStock": "Minimum Stock",
      "reorderPoint": "Reorder Point",
      "unitCost": "Unit Cost",
      
      // Common
      "save": "Save",
      "cancel": "Cancel",
      "delete": "Delete",
      "edit": "Edit",
      "create": "Create",
      "search": "Search",
      "filter": "Filter",
      "export": "Export",
      "actions": "Actions",
      "loading": "Loading...",
      "noData": "No data available"
    }
  },
  ru: {
    translation: {
      // Auth
      "login": "Вход",
      "logout": "Выход",
      "email": "Эл. почта",
      "password": "Пароль",
      "firstName": "Имя",
      "lastName": "Фамилия",
      "register": "Регистрация",
      "forgotPassword": "Забыли пароль?",
      
      // Navigation
      "dashboard": "Панель",
      "assets": "Активы",
      "workOrders": "Рабочие заказы",
      "parts": "Запчасти",
      "tools": "Инструменты",
      "calibration": "Калибровка",
      "training": "Обучение",
      "reports": "Отчёты",
      "settings": "Настройки",
      "reliability": "Надёжность",
      "notifications": "Уведомления",
      
      // Dashboard
      "totalWorkOrders": "Всего заказов",
      "openWorkOrders": "Открытые заказы",
      "inProgressWorkOrders": "В процессе",
      "completedWorkOrders": "Завершённые",
      "lowStockParts": "Детали с низким запасом",
      "criticalAssets": "Критические активы",
      "recentActivity": "Последняя активность",
      
      // Work Orders
      "createWorkOrder": "Создать заказ",
      "workOrderNumber": "Номер заказа",
      "workTitle": "Название работы",
      "maintenanceType": "Тип обслуживания",
      "workType": "Тип работы",
      "priority": "Приоритет",
      "status": "Статус",
      "assignedTo": "Назначен",
      "targetDate": "Целевая дата",
      "preventive": "Профилактика",
      "predictive": "Прогнозируемая",
      "corrective": "Корректирующая",
      
      // Assets
      "assetId": "ID актива",
      "description": "Описание",
      "category": "Категория",
      "criticality": "Критичность",
      "location": "Местоположение",
      "manufacturer": "Производитель",
      "model": "Модель",
      "serialNumber": "Серийный номер",
      
      // Parts
      "partNumber": "Номер детали",
      "stockLocation": "Место хранения",
      "onHandQuantity": "Количество на складе",
      "minimumStock": "Минимальный запас",
      "reorderPoint": "Точка заказа",
      "unitCost": "Стоимость единицы",
      
      // Common
      "save": "Сохранить",
      "cancel": "Отмена",
      "delete": "Удалить",
      "edit": "Редактировать",
      "create": "Создать",
      "search": "Поиск",
      "filter": "Фильтр",
      "export": "Экспорт",
      "actions": "Действия",
      "loading": "Загрузка...",
      "noData": "Нет данных"
    }
  }
};

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: 'az',
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false
    }
  });

export default i18n;
