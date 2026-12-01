# План реализации UI/UX-редизайна платформы AiAdvisor (SDU University)

> **Статус документа:** Утверждённое детальное техническое задание на поэтапную реализацию редизайна фронтенда (`web/`)  
> **Визуальный эталон (`1:1` Blueprint):** [`UI_DESIGN_PROTOTYPE.html`](./UI_DESIGN_PROTOTYPE.html)  
> **Охват функционала:** Все **7 спринтов (US1–US35)** для ролей `Student`, `Advisor`, `Administrator` + экраны `Login / 2FA`  
> **Новые внешние UI-зависимости:** **`0`** (чистая дизайн-система на CSS Custom Properties + шрифт `Inter` + кастомные SVG)  
> **Изменения в Backend / БД / SDU-скрапере / Zustand-сторах:** **`0 строк diff`**

---

## 1. Цели редизайна и решаемые проблемы текущего интерфейса

Платформа развивалась итеративно на протяжении 7 спринтов, из-за чего ранние модули (`HomePage`, `Curriculum`, `CoursePage`, `SectionTable`, `ScheduleGrid`, `Login`) оформлены табличными стилями старого портала SDU в `web/src/styles.css`, а модули спринтов 2–7 (`ProgressPage`, `RecommendationsPage`, `RoadmapPage`, `SimulationPage`, `MessagesPage`, `AiAssistantChat`, `AdminPage`) написаны разрозненными карточками с сотнями inline-стилей и разными оттенками цветов.

### Что именно решает редизайн (по утверждённому `UI_DESIGN_PROTOTYPE.html`):
1. **Навигация в левом SDU Navy Sidebar вместо перегруженного TopBar:** все разделы переносятся в фиксированную левую панель `#0C2338` шириной `244px` (`height: 100vh`, `position: sticky`), верхний горизонтальный хедер полностью убирается, профиль и выход переносятся в нижний блок сайдбара.
2. **Полная ширина рабочей области (Fluid Full-Width Workspace):** снимаются узкие ограничения `max-width: 1120px / 1200px` и `maxWidth: 680px` — все карточки, таблицы и графики растягиваются на `100%` доступной ширины рабочей зоны с аккуратными боковыми отступами `26px 32px`.
3. **Строго ОДНА цветовая палитра без визуального шума и «ИИ-выкрутасов»:** убираются разнобой цветов по компонентам, цветные `border-left: 4px solid ...` у карточек, градиенты, свечения (`box-shadow` glow), звёздочки-спарклы и эмодзи в заголовках (`🛒`, `📝`, `🎓`, `🕒`, `✨`).
4. **Строго ОДНА типографика (`Inter`):** во всём интерфейсе используется единый веб-стандарт `Inter` (`400`, `500`, `600`) с табличными цифрами (`font-variant-numeric: tabular-nums`). Полностью исключаются вторые/моноширинные шрифты, курсив (`<i>` / `font-style: italic`), тяжёлые веса `700/800` и кричащие `UPPERCASE`-подписи.
5. **Снижение когнитивной нагрузки:** убираются лишние поясняющие абзацы-подсказки (например, блок *«Use one of three ways to pick a course...»* заменяется лаконичным хедером страницы со строкой поиска справа), убирается нумерация `1..9` в разделах админки.
6. **Утверждённая вертикальная компоновка ключевых экранов:**
   - На главной (`Courses & Schedule`): карточка **`Course Basket`** располагается вертикально на полную ширину **ВЫШЕ** карточки **`My Plan`**, ниже идёт полный список **`Program Curriculum`** сразу по всем семестрам (без скрытия за табами отдельных семестров).
   - В профиле (`My Profile`): карточка **`My Profile`** располагается вертикально на полную ширину **ВЫШЕ** карточки **`My Academic Advisor`** (или **`Advisor Office Hours & Availability`** для эдвайзера).
7. **Единый брендинг `AiAdvisor`:** все видимые пользователю упоминания `ZeMe` в интерфейсе и `<title>` заменяются на **`AiAdvisor`** / **`SDU · AiAdvisor`** (при 100% сохранении внутренних технических ключей `zeme_*` в коде для совместимости сессий и тестов).
8. **Декомпозиция монолитного `AdminPage.jsx` (`3076` строк) и починка UI-багов:** `AdminPage.jsx` разбивается на чистые модули вкладок, чинятся сломанные модалки админки (`.modal-backdrop`), устраняется наложение `Toast` на кнопку `AI Assistant`, добавляется шапка с бейджем `SIMULATION` и кнопкой `Exit Simulation` на странице симулятора.

---

## 2. Железные архитектурные ограничения (Zero-Regression & Session Freeze)

В соответствии с [`AI_rules.md`](./AI_rules.md) и [`.gemini/rules/session-management-freeze.md`](./.gemini/rules/session-management-freeze.md) на протяжении всех этапов действуют абсолютные ограничения:

### 2.1. Полная неприкосновенность Backend, SDU-клиента и Zustand-сторов (`0 строк diff`)
Категорически запрещено вносить любые изменения в следующие файлы и директории:
- Вся серверная часть: `server/**` (`db.mjs`, все `middlewares`, `controllers`, `services`, `repositories`, `routes`, `schemas`), `api/index.js`.
- Весь модуль интеграции с порталом SDU: `src/sdu/**` (`client.js` и все парсеры `src/sdu/parsers/*`).
- Сетевой и расчётный слой фронтенда:
  - `web/src/api.js`
  - `web/src/schedule.js` (экспорты `DAYS`, `DAY_NAMES`, `SLOT_COUNT`, `slotStartLabel`, `slotEndLabel`, `slotIndexOf`, `cellsOf`, `markConflicts` покрыты `test/schedule.test.mjs`)
  - `web/src/stores/authStore.js`
  - `web/src/stores/scheduleStore.js` (покрыт `test/schedule-store.test.mjs`)
  - `web/src/stores/planStore.js` (покрыт `test/schedule-store.test.mjs`)
  - `web/src/stores/messagesStore.js`

### 2.2. Неприкосновенность логики авторизации, кэша и отказоустойчивости в UI-компонентах
1. **Auth Gate в `web/src/App.jsx`:** логика `checkAuth()`, условный рендеринг `stage === 'boot' | 'login' | '2fa'`, пропсы `<Login onLogin={login} notice={loginNotice} />`, `<TwoFa onSubmit={submit2fa} />` и все маршруты `<Route path="..." />` остаются **неизменными**. Меняется только DOM-обёртка авторизованного приложения (`<div className="app-shell">`).
2. **`web/src/components/Login.jsx` и `web/src/components/TwoFa.jsx`:** вся логика стейта, `submit`, `onLogin(username, password)`, проверка `r?.status === '2fa_required' || r?.needs2fa` и `onSubmit(code)` **не трогается ни на символ**. В JSX меняется исключительно текстовый логотип `SDU · ZeMe` → бейдж `A` + `SDU · AiAdvisor`, а визуальный редизайн выполняется через CSS-классы `.auth-wrap`, `.auth-card`, `.auth-logo`, `.auth-sub`, `.code-input`, `.auth-error`, `.auth-note` в `web/src/styles.css`.
3. **Никаких ложных разлогинов (`No False Logouts`):** ни один компонент во всём `web/src/` ни при каких ошибках API не вызывает `handleAuthError`. Строка `'handleAuthError'` вообще не должна встречаться в компонентах и страницах (проверяется автотестом `test/sprint7-health-regression.test.mjs`).
4. **Сохранение скрытых межкомпонентных контрактов:**
   - **Технические ключи `zeme_*`:** cookie `zeme_session`, ключи `localStorage` (`zeme_curriculum_cache_v1`, `zeme_courses_cache_v1`, `zeme_plan_v1`, `zeme_ai_draft_*`) и имена браузерных событий **НЕ переименовываются** (переименовывается только видимый текст в UI).
   - **`window` CustomEvent `'zeme:plan-updated'`:** генерируется в `AiAssistantChat.jsx` и `RecommendationsPage.jsx`, слушается в `RecommendationsPage.jsx` для мгновенной синхронизации утверждённого учебного плана.
   - **`window` CustomEvent `'zeme:assistant-reply'`:** генерируется в `AiAssistantChat.jsx`, когда ответ ИИ приходит при свёрнутом окне чата, и **обязан** слушаться в `Navbar.jsx` (левом сайдбаре) с вызовом `recordAssistantReply(content)` и `toast.info(...)`.
   - **Адаптивный поллинг сообщений в `Navbar.jsx`:** интервал `2000 мс` на `/messages` и `15000 мс` на остальных страницах + слушатель `document.visibilityState === 'visible'` для ролей `Student` и `Advisor` (кроме `me?.demo`) переносится в обновлённый компонент левого сайдбара **один в один без изменений логики**.
   - **Именованный экспорт `export function clearRecommendationsCache()`** из `web/src/pages/RecommendationsPage.jsx` сохраняется на прежнем месте (импортируется в `ProgressPage.jsx`, `AdminPage.jsx` и `AdminCoursesPrereqsTab.jsx`).
5. **Совместимость с CSP (`server/middlewares/security.middleware.mjs`) и автотестами Sprint 7:**
   - CSP разрешает шрифты только с `https://fonts.googleapis.com` и `https://fonts.gstatic.com`, скрипты и стили — `'self'` + `'unsafe-inline'`. Никаких сторонних CDN не подключать.
   - Файлы `web/src/components/AdminAnalyticsTab.jsx`, `web/src/components/AdminReportsAuditTab.jsx` и `web/src/components/AdminCoursesPrereqsTab.jsx` **остаются по своим точным путям** и, как и весь обновлённый код в `web/src/`, содержат **строго `0` кириллических символов** (`/[а-яёА-ЯЁ]/ === false`, включая комментарии в коде!).

---

## 3. Спецификация единой дизайн-системы AiAdvisor

Все токены и базовые классы переносятся `1:1` из [`UI_DESIGN_PROTOTYPE.html`](./UI_DESIGN_PROTOTYPE.html) в `web/src/styles.css`.

### 3.1. Единая цветовая палитра (`:root` CSS Custom Properties)

| Группа | CSS-переменная | HEX | Назначение |
|---|---|---|---|
| **Surfaces (Фоны)** | `--bg-canvas` | `#F5F7FA` | Основной спокойный фон рабочей области (`body` / `#workspace`) |
| | `--bg-surface` | `#FFFFFF` | Поверхность карточек, таблиц, инпутов, модальных окон |
| | `--bg-subtle` | `#F8FAFC` | Шапки таблиц (`th`), строки итогов, вторичные подложки |
| | `--bg-muted` | `#F1F5F9` | Подложка сегментированных переключателей (`.seg`), нейтральных пилюль |
| **Borders (Границы)** | `--border` | `#E2E8F0` | Тонкая `1px` граница карточек, разделителей секций и строк таблиц |
| | `--border-strong` | `#CBD5E1` | Граница интерактивных контролов (кнопок `.btn`, полей `.inp`, `.sel`) |
| **Typography (Текст)** | `--text-primary` | `#111827` | Основной высококонтрастный цвет всех заголовков, таблиц и текста |
| | `--text-secondary` | `#64748B` | Единственный вторичный цвет для подписей, лейблов и метаданных |
| **SDU Navy Sidebar** | `--sb-bg` | `#0C2338` | Фон левой навигационной панели и шапки окна `AI Assistant` |
| | `--sb-border` | `#18344E` | Разделители внутри левого сайдбара |
| | `--sb-text` | `#9FB3C8` | Неактивные пункты меню в сайдбаре |
| | `--sb-muted` | `#6E87A2` | Подписи групп навигации (`People & Access` и др.) и семестр под логотипом |
| | `--sb-hover` | `#132E48` | Hover-состояние пункта меню в сайдбаре |
| | `--sb-active-bg` | `#193B5C` | Активный пункт меню в сайдбаре |
| | `--sb-active-text` | `#FFFFFF` | Текст и иконка активного пункта меню |
| **Single Brand Accent** | `--accent` | `#0F4C81` | **Единственный** акцентный цвет интерактивных действий (`.btn-primary`, ссылки кодов курсов, активный фокус инпутов, выбранный слот) |
| | `--accent-hover` | `#0B3B66` | Hover для `.btn-primary` |
| | `--accent-soft` | `#EFF5FB` | Мягкая подложка `.pill-accent`, `.alert-info`, чипов плана на сетке |
| | `--accent-border` | `#C5D9ED` | Граница инфо-блоков и чипов плана |
| **Semantic Status (3 тона)** | `--ok-text` / `--ok-bg` / `--ok-border` / `--ok-dot` | `#166534` / `#F0FDF4` / `#BBF7D0` / `#16A34A` | Статусы `Passed`, `Eligible`, `Approved`, `Online`, `Active`, `In Basket` |
| | `--warn-text` / `--warn-bg` / `--warn-border` / `--warn-dot` | `#92400E` / `#FFFBEB` / `#FDE68A` / `#D97706` | Статусы `In Progress`, `Corequisite`, `Away`, `Simulation`, предупреждения |
| | `--err-text` / `--err-bg` / `--err-border` / `--err-dot` | `#991B1B` / `#FEF2F2` / `#FECACA` / `#DC2626` | Статусы `Failed`, `Not eligible`, `Blocked`, `Conflict`, `.btn-danger` |

### 3.2. Единая типографическая шкала (`Inter` `400 / 500 / 600`)
- Подключение в `web/index.html`: `https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap`.
- Глобальные правила:
  - `font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;`
  - `font-size: 13.5px; line-height: 20px; font-weight: 400;`
  - `font-variant-numeric: tabular-nums; font-style: normal;` (никакого `monospace` для кодов курсов — выравнивание цифр и кодов обеспечивается `tabular-nums`, никакого курсива).
- Строгая система типографических классов:
  - `.t-page` — `20px / 28px`, `font-weight: 600`, `letter-spacing: -0.02em` (главный заголовок экрана).
  - `.t-section` — `15px / 22px`, `font-weight: 600`, `letter-spacing: -0.01em` (подзаголовок крупной секции).
  - `.t-card-title` — `14px / 20px`, `font-weight: 600` (заголовок внутри `.card-head`).
  - `.t-kpi` — `24px / 30px`, `font-weight: 600`, `letter-spacing: -0.02em` (крупная цифра метрики GPA / ECTS / DAU).
  - `.t-meta` — `12px / 16px`, `font-weight: 400`, `color: var(--text-secondary)` (вторичная подпись).
  - `.t-label` — `12px / 16px`, `font-weight: 500`, `color: var(--text-secondary)`, `margin-bottom: 5px` (лейбл поля формы).

### 3.3. Каркас приложения (App Shell) и адаптивность
- **Desktop (`> 900px`):**
  - `.app-shell`: `display: flex; width: 100%; min-height: 100vh; background: var(--bg-canvas);`
  - `.sidebar`: `width: 244px; flex-shrink: 0; position: sticky; top: 0; height: 100vh; overflow-y: auto; background: var(--sb-bg); border-right: 1px solid var(--sb-border); padding: 16px 12px; display: flex; flex-direction: column; justify-content: space-between;`
  - `.app-workspace`: `flex: 1; min-width: 0; width: 100%; padding: 26px 32px 72px;` (**никакого `max-width`!**).
  - `.page-head`: `display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; margin-bottom: 18px;`
- **Tablet / Mobile (`<= 900px`):**
  - Верхняя компактная мобильная полоса `52px` в цвете `#0C2338` с логотипом `AiAdvisor` и кнопкой-гамбургером открытия выдвижного сайдбара (`drawer` + полупрозрачный backdrop, автоматическое закрытие при переходе по маршруту), а `.app-workspace` получает `padding: 18px 16px 72px;`.

### 3.4. Унифицированные UI-примитивы в `web/src/styles.css`
- **Карточки:** `.card` (`width: 100%; background: #FFFFFF; border: 1px solid var(--border); border-radius: 10px;`), `.card-head` (`padding: 13px 18px; border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;`), `.card-body` (`padding: 18px;`).
- **Кнопки:** `.btn` (`height: 34px; padding: 0 14px; border-radius: 7px; font-size: 13px; font-weight: 500;`), `.btn-sm` (`height: 28px; padding: 0 10px; font-size: 12px; border-radius: 6px;`), `.btn-primary`, `.btn-danger`.
- **Поля ввода:** `.inp`, `.sel`, `.txt` (`height: 34px; padding: 0 11px; border-radius: 7px; border: 1px solid var(--border-strong);` с `:focus { border-color: var(--accent); }` и чистым стилем `:disabled { background: var(--bg-subtle); color: var(--text-secondary); }`).
- **Переключатели и статусы:** `.seg` + `.seg-btn` (`.active`), `.pill` (`.pill-neutral`, `.pill-accent`, `.pill-ok`, `.pill-warn`, `.pill-err`), `.dot`, `.alert` (`.alert-info`, `.alert-ok`, `.alert-warn`, `.alert-err`).
- **Таблицы:** `.tbl-wrap` (`width: 100%; overflow-x: auto;`) + `.tbl` (`width: 100%; border-collapse: collapse;`, чистые `th` на `--bg-subtle` без `UPPERCASE`, строки `td` с `padding: 11px 16px` и мягким hover `#FAFBFD`, итоговая строка `.row-total`).
- **Сетка расписания:** `.sched-grid`, `.sched-time`, `.sched-chip`, `.chip-basket`, `.chip-plan`, `.chip-draft`, `.chip-conflict`.
- **Универсальные модальные окна:** `.modal-backdrop` (`position: fixed; inset: 0; background: rgba(15, 23, 42, 0.38); z-index: 120; display: flex; align-items: center; justify-content: center; padding: 16px;`) + `.modal-card` (`width: 100%; max-width: 560px; max-height: 90vh; overflow-y: auto; padding: 22px;`, модификатор `.modal-card-lg` `max-width: 760px` для предпросмотра куррикулума и снимка студента).

---

## 4. Матрица соответствия экранов: Прототип ↔ Файлы `web/src/`

| Роль / Режим | Экран в `UI_DESIGN_PROTOTYPE.html` | Маршрут React Router | Целевые файлы в `web/src/` |
|---|---|---|---|
| **Auth** | `viewLogin()` (Login & 2FA) | Gate `stage === 'login' \| '2fa'` | `components/Login.jsx`, `components/TwoFa.jsx`, `styles.css` |
| **Global Shell** | `#sidebar` + `#toasts` + `#modal-bg` | Все авторизованные маршруты | `App.jsx`, `shared/ui/Navbar.jsx`, `shared/ui/Toast.jsx`, `shared/ui/ConfirmModal.jsx` |
| **Student** | `viewHome()` (`Courses & Schedule`) | `/` | `pages/HomePage.jsx`, `components/Basket.jsx`, `components/Curriculum.jsx` |
| **Student** | `viewCoursePage()` (Eligible / Locked / SDU Sync) | `/courses/:code` | `pages/CoursePage.jsx`, `components/SectionTable.jsx`, `components/ScheduleGrid.jsx`, `components/PrerequisitePanel.jsx`, `shared/ui/EligibilityBadge.jsx` |
| **Student** | `viewElectivesPage()` | `/electives/:code` | `pages/ElectivesPage.jsx` |
| **Student** | `viewProgress()` (Dashboard + Transcript PDF/Manual) | `/progress`, `/transcript` | `pages/ProgressPage.jsx` |
| **Student** | `viewRecommendations()` (Study Plan + Courses) | `/recommendations` | `pages/RecommendationsPage.jsx` |
| **Student** | `viewRoadmap()` (8-Semester Grid + Course Modal) | `/roadmap` | `pages/RoadmapPage.jsx` |
| **Student** | `viewSimulation()` (`SIMULATION` + Slider + Cards) | `/simulation` | `pages/SimulationPage.jsx` |
| **Student / Advisor** | `viewStudentMessages()` & `viewAdvisorInbox()` + Snapshot Modal | `/messages` | `pages/MessagesPage.jsx` |
| **All Roles** | `viewProfile()` (Vertical `My Profile` + `My Academic Advisor` / `Office Hours`) | `/profile` | `pages/ProfilePage.jsx`, `components/MyAdvisorCard.jsx` |
| **All Roles** | `#chat-btn` + `#chat-box` (`AI Academic Assistant`) | Плавающий виджет поверх всех страниц | `components/AiAssistantChat.jsx` |
| **Administrator** | `viewAdmin()` — 9 разделов без цифр `1..9` в сайдбаре | `/admin` (`?tab=...`) | `pages/AdminPage.jsx` + `components/admin/*` + `components/AdminCoursesPrereqsTab.jsx` + `components/AdminAnalyticsTab.jsx` + `components/AdminReportsAuditTab.jsx` |

---

## 5. Граф этапов реализации и стратегия нулевого даунтайма

Реализация разбита на **6 последовательных, атомарных этапов**. После завершения **каждого** этапа обязательно выполняются `npm run web:build` и `npm test` (`27/27` тест-наборов, `160/160` тестов `PASS`), чтобы приложение оставалось на 100% рабочим на каждом шаге.

> **Важный технический приём для бесшовной поэтапной миграции:** на **Этапе 1** в `web/src/styles.css` вместе с новой дизайн-системой сохраняются тонкие алиасы совместимости для старых классов (`.page`, `.banner-warn`, `.banner-error`, `.btn-mini`, `.btn-ghost`, `.muted`, `.small`, `.code`), отображающие их уже в новой палитре, а на **Этапе 6** после перевода последнего компонента проводится финальная зачистка неиспользуемых правил.

```mermaid
flowchart TD
    P0["Эталон закреплён:<br/>UI_DESIGN_PROTOTYPE.html"]
    S1["Этап 1: Дизайн-система в styles.css, шрифт Inter в index.html,<br/>App Shell + левый SDU Navy Sidebar (Navbar.jsx),<br/>Toast (top-right), ConfirmModal, EligibilityBadge, EnglishDatePicker, брендинг Login/TwoFa"]
    S2["Этап 2: Планировщик расписания (Schedule Core)<br/>HomePage (Basket вертикально выше My Plan + полный Curriculum),<br/>CoursePage (split-view + ScheduleGrid 14 слотов), SectionTable, PrerequisitePanel, ElectivesPage"]
    S3["Этап 3: Академический прогресс и траектория<br/>ProgressPage (GPA SVG + Transcript Upload/Manual),<br/>RecommendationsPage (Study Plan + курсы), RoadmapPage (8 семестров + модалка),<br/>SimulationPage (шапка SIMULATION + Exit + расчёт)"]
    S4["Этап 4: Профиль, Коммуникации и AI Assistant<br/>ProfilePage (вертикальный стек My Profile -> MyAdvisorCard / Office Hours),<br/>MessagesPage (Student Direct/Announcements + Advisor Inbox/Snapshot),<br/>AiAssistantChat (лаконичный виджет без спарклов)"]
    S5["Этап 5: Декомпозиция и редизайн Admin Console (9 разделов без нумерации)<br/>Тонкий роутер AdminPage.jsx (?tab=...) + 6 модулей в web/src/components/admin/*<br/>+ рестайлинг AdminCoursesPrereqsTab, AdminAnalyticsTab, AdminReportsAuditTab + фикс 5 модалок"]
    S6["Этап 6: Финальная зачистка CSS, аудит 0 кириллицы / 0 ZeMe в UI,<br/>проверка 0 diff в защищённых файлах, web:build и полный прогон 160/160 тестов"]

    P0 --> S1 --> S2 --> S3 --> S4 --> S5 --> S6
```

---

## 6. Детальная пофайловая декомпозиция по этапам

---

### ЭТАП 1. Фундамент дизайн-системы, типографика `Inter`, App Shell с левым SDU Navy Sidebar и базовые UI-примитивы

#### 1.1. [`web/index.html`](./web/index.html)
- Заменить `<title>ZeMe — SDU AI Academic Advisor</title>` на `<title>AiAdvisor — SDU Academic Advisor</title>`.
- Подключить шрифт `Inter` (`400;500;600`) из Google Fonts с `preconnect` к `https://fonts.googleapis.com` и `https://fonts.gstatic.com` (полностью разрешено текущим CSP в `server/middlewares/security.middleware.mjs`).

#### 1.2. [`web/src/styles.css`](./web/src/styles.css)
Полная переработка таблицы стилей на базе `UI_DESIGN_PROTOTYPE.html`:
- Все CSS-переменные единой палитры (`:root`), глобальный сброс `box-sizing: border-box`, единый шрифт `Inter` + `font-variant-numeric: tabular-nums`, запрет `italic` по умолчанию.
- Каркас `.app-shell`, `.sidebar`, `.sidebar-mobile-bar`, `.sidebar-backdrop`, `.app-workspace` (`flex: 1; min-width: 0; width: 100%; padding: 26px 32px 72px;`), `.page-head`, адаптивный стек `.stack-v` (`display: flex; flex-direction: column; gap: 16px; width: 100%;`).
- Типографика (`.t-page`, `.t-section`, `.t-card-title`, `.t-kpi`, `.t-meta`, `.t-label`), карточки (`.card`, `.card-head`, `.card-body`), кнопки (`.btn`, `.btn-sm`, `.btn-primary`, `.btn-danger`), поля (`.inp`, `.sel`, `.txt`), сегменты (`.seg`, `.seg-btn`), пилюли и точки (`.pill-*`, `.dot`), алерты (`.alert-*`), таблицы (`.tbl-wrap`, `.tbl`, `.row-total`), модалки (`.modal-backdrop`, `.modal-card`, `.modal-card-lg`).
- Сетка расписания (`.sched-grid`, `.sched-time`, `.sched-chip`, `.chip-basket`, `.chip-plan`, `.chip-draft`, `.chip-conflict`, плюс маппинг классов `ScheduleGrid.jsx`: `.chip-avail`, `.chip-sel`, `.chip-unavail`).
- Экран входа и 2FA (`.auth-wrap`, `.auth-card`, `.auth-logo`, `.auth-sub`, `.code-input`, `.auth-error`, `.auth-note`, `.boot`) точно по макету `viewLogin()` из прототипа: чистая белая карточка `max-width: 396px`, `border: 1px solid var(--border)`, `border-radius: 10px`, `padding: 28px` на фоне `--bg-canvas` (`#F5F7FA`).
- Стили сообщений (`.msg-*`) и плавающего виджета ИИ (`.ai-chat-*`), приведённые к единой палитре SDU Navy / Classic Blue без градиентов и свечений.

#### 1.3. [`web/src/App.jsx`](./web/src/App.jsx)
- **Неприкосновенно:** строки `21–38` (`useAuthStore`, `checkAuth`, `stage === 'boot' | 'login' | '2fa'`) и список всех `<Route>` внутри `<Routes>`.
- **Изменение обёртки авторизованного режима:**
  - Вместо вертикального `<div className="app"><Navbar />...</div>` рендерится горизонтальный flex-каркас:
    ```jsx
    <div className="app-shell">
      <Navbar />
      <div className="app-workspace">
        {error && (
          <div className="alert alert-err" style={{ marginBottom: 16, cursor: 'pointer' }} onClick={() => setError(null)}>
            <span>{error}</span>
            <span>✕</span>
          </div>
        )}
        <Routes>...</Routes>
      </div>
      <AiAssistantChat />
    </div>
    ```

#### 1.4. [`web/src/shared/ui/Navbar.jsx`](./web/src/shared/ui/Navbar.jsx) (трансформация в левый SDU Navy Sidebar)
Файл остаётся на своём пути `web/src/shared/ui/Navbar.jsx` (чтобы не ломать импорты), но рендерит `<aside className="sidebar">` + мобильную шапку с drawer-меню для экранов `<= 900px`:
- **Сохраняемая на 100% бизнес-логика:**
  - Подписки на `useAuthStore()` (`me`, `profile`, `logout`) и `useMessagesStore()` (`unreadTotal`, `initForUser`, `resetStore`, `syncNow`, `recordAssistantReply`).
  - `handleIncomingNotification` (подавление дублей direct-тостов на `/messages`).
  - Адаптивный поллинг `2000ms` / `15000ms` + `document.addEventListener('visibilitychange', ...)`.
  - Слушатель `window.addEventListener('zeme:assistant-reply', ...)` с тостом.
  - `handleSignOut` (`resetStore()`, `await logout()`, `navigate('/')`).
- **Новая структура SDU Navy Sidebar (по прототипу):**
  1. **Шапка бренда:** белый квадратный бейдж `26×26` с буквой `A` (`color: #0C2338`) + заголовок **`AiAdvisor`** + подпись текущего семестра `{me?.term || 'SDU Portal'}` (и компактный `.pill` `Demo`, если `me?.demo === true`). Клик ведёт на `/` (или `/messages` для эдвайзера, `/admin` для админа).
  2. **Ролевое меню с лаконичными линейными SVG-иконками (`16×16`, `strokeWidth="1.8"`):**
     - **Роль `Student` (`activeRole === 'Student'`):**
       - `Courses & Schedule` → `/` (активен на `/`, `/courses/*`, `/electives/*`)
       - `My Progress` → `/progress` (активен на `/progress`, `/transcript`)
       - `Recommendations` → `/recommendations`
       - `Roadmap` → `/roadmap`
       - `What-If Simulator` → `/simulation`
       - `Messages` → `/messages` (с круглым бейджем `unreadTotal` справа, если `> 0`)
       - `My Profile` → `/profile`
     - **Роль `Advisor` (`activeRole === 'Advisor'`):**
       - `Advisor Inbox` → `/messages` (с бейджем `unreadTotal`)
       - `Courses & Catalog` → `/` (активен на `/`, `/courses/*`, `/electives/*`)
       - `Profile & Office Hours` → `/profile`
     - **Роль `Administrator` (`activeRole === 'Administrator'`):**
       - **3 группы администрирования без цифр `1..9`** (каждый пункт ведёт на `/admin?tab=<id>` и подсвечивается активным по текущему `searchParams.get('tab') || 'users'` на `/admin`):
         - Группа `People & Access`: `Users Management` (`?tab=users`), `Groups & Advisors` (`?tab=groups`)
         - Группа `Academic Structure`: `Curriculums` (`?tab=curriculums`), `Courses & Prereqs` (`?tab=courses`)
         - Группа `AI, Analytics & Audit`: `Recommendation Engine` (`?tab=recommendations`), `AI Guardrails` (`?tab=guardrails`), `Assistant Logs` (`?tab=logs`), `Analytics` (`?tab=analytics`), `Reports & Audit` (`?tab=reports`)
       - **Группа `Academic Workspace`** ниже разделителя (`Courses & Schedule` `/`, `My Progress` `/progress`, `Recommendations` `/recommendations`, `Roadmap` `/roadmap`, `What-If Simulator` `/simulation`, `My Profile` `/profile`), чтобы аккаунт с повышенной ролью `Administrator` сохранял доступ в 1 клик ко всем академическим разделам ровно так же, как в текущем `Navbar.jsx`.
  3. **Нижний блок пользователя (`#sb-user`):** аватар (`profile.avatar_url` или инициал в круге `30×30`), имя (`profile.display_name || profile.username`), подпись `{username} · {role}` (клик открывает `/profile`) и иконочная кнопка выхода `Sign out` справа.

#### 1.5. Атомарные общие компоненты и брендинг экрана входа
- [`web/src/shared/ui/Toast.jsx`](./web/src/shared/ui/Toast.jsx):
  - Перенос контейнера уведомлений из `bottom: 24px; right: 24px` в **верхний правый угол (`top: 20px; right: 24px; z-index: 130;`)**, чтобы тосты никогда не перекрывали кнопку `AI Assistant` в правом нижнем углу.
  - Оформление тостов в строгом стиле прототипа (`#0C2338` для `info`, `--ok-dot`/`--warn-dot`/`--err-dot` индикатор + чистая карточка без кричащих кислотных заливок). Удаление русского комментария на строке 10.
- [`web/src/shared/ui/ConfirmModal.jsx`](./web/src/shared/ui/ConfirmModal.jsx):
  - Перевод на классы `.modal-backdrop` и `.modal-card` (`max-width: 440px`), типографика `.t-section` и `.t-meta`, сохранение всех пропсов (`isOpen`, `title`, `message`, `confirmText`, `cancelText`, `isDanger`, `onConfirm`, `onCancel`).
- [`web/src/shared/ui/EligibilityBadge.jsx`](./web/src/shared/ui/EligibilityBadge.jsx):
  - Перевод на единый компонент `.pill` + `.dot` из прототипа:
    - `eligible` → `<span className="pill pill-ok"><span className="dot" style={{ background: 'var(--ok-dot)' }} />Eligible</span>`
    - `corequisite` → `<span className="pill pill-warn"><span className="dot" style={{ background: 'var(--warn-dot)' }} />Corequisite</span>`
    - `not_eligible` → `<span className="pill pill-err"><span className="dot" style={{ background: 'var(--err-dot)' }} />Not eligible{missingCount > 0 ? ` (${missingCount})` : ''}</span>`
  - Удаление русского JSDoc-комментария.
- [`web/src/shared/ui/EnglishDatePicker.jsx`](./web/src/shared/ui/EnglishDatePicker.jsx):
  - Приведение границ, скруглений (`7px`), высоты (`34px`) и акцентного цвета выбранного дня к переменным `--border-strong`, `--accent` (`#0F4C81`), `--text-primary` при полном сохранении пропсов `{ value, onChange, placeholder }`.
- [`web/src/components/Login.jsx`](./web/src/components/Login.jsx) и [`web/src/components/TwoFa.jsx`](./web/src/components/TwoFa.jsx):
  - Только замена видимого бренда `SDU · ZeMe` на бейдж `A` + `SDU · AiAdvisor` (строки `26` и `24`). Вся логика авторизации неприкосновенна.

**Проверка завершения Этапа 1:** `npm run web:build` + `npm test`.

---

### ЭТАП 2. Планировщик курсов, корзина, куррикулум и сетка расписания (Schedule Core — US1..US13)

#### 2.1. [`web/src/pages/HomePage.jsx`](./web/src/pages/HomePage.jsx)
Точное соответствие экрану `viewHome()` из `UI_DESIGN_PROTOTYPE.html`:
- **Шапка страницы (`.page-head`):**
  - Слева: заголовок `<h1 className="t-page">Courses & Schedule Planner</h1>` и лаконичная мета-строка `{me?.user?.name} · {me?.user?.program}` (если есть).
  - Справа: компактная форма поиска по коду курса (`<input className="inp" style={{ width: 260 }} placeholder="Search by course code, e.g. CSS 215" />` + `<button className="btn btn-primary">Search</button>`). Лишняя карточка с инструкцией *«Use one of three ways to pick a course...»* убирается.
- **Строго вертикальное расположение карточек на полную ширину (`.stack-v`):**
  1. **Первым (выше):** компонент `<Basket me={me} />` (`width: 100%`).
  2. **Вторым (ниже под `Course Basket`):** карточка `My Plan` (`width: 100%`):
     - `.card-head`: слева `<h2 className="t-card-title">My Plan</h2>`, справа `<span className="t-meta">Stored locally · Not submitted to SDU</span>`.
     - Если `plan.length === 0`: спокойное пустое состояние внутри `.card-body` (`No courses in your local plan yet. Choose sections from the curriculum below or search by course code.`).
     - Если курсы есть: чистая таблица/список на всю ширину с кликабельным кодом курса (`navigate('/courses/' + encodeURIComponent(p.code))`), названием, выбранными секциями `N` / `P` / `L` (преподаватель + слоты времени), кнопкой `Open` и кнопкой `Drop` (`.btn.btn-sm.btn-danger`, вызывает `dropFromPlan(p.code)`).
     - При `hasConflict === true`: блок `.alert.alert-warn` под списком без эмодзи.
  3. **Третьим (ниже на всю ширину):** полный список `<Curriculum curriculum={curriculum} onChoose={handleChoose} />` (со состояниями загрузки и кнопки `Load Curriculum`).

#### 2.2. [`web/src/components/Basket.jsx`](./web/src/components/Basket.jsx)
- Убирается эмодзи `🛒` и курсив `<i>` у номеров секций; убирается русский комментарий в шапке файла.
- Структура карточки `.card` на `100%` ширины:
  - `.card-head`: слева `Course Basket — {me?.term}` + бейдж `<span className="pill pill-ok">Approved</span>` (при `me?.isApproved`), справа компактная сводка квот `Granted: {granted} · Used: {used} · Left: {left}` (при `me?.user?.granted != null`).
  - `.tbl-wrap` > `.tbl`: колонки `#`, `Course`, `N`, `P`, `Course Name`, `Cr`, `ECTS`, `Status` (статус в `.pill.pill-ok`), клик по коду открывает `/courses/:code`, строка `Total` оформляется классом `.row-total`. Пустая корзина аккуратно показывает строку `No registered courses in your SDU basket for this term.`.

#### 2.3. [`web/src/components/Curriculum.jsx`](./web/src/components/Curriculum.jsx)
- Полный вертикальный список **всех семестров программы** (`curriculum.semesters.map(...)`) — без скрытия семестров в табы!
- Внешняя карточка `.card` программы:
  - `.card-head`: слева `{curriculum.program.title}` и подпись `{curriculum.program.track}`, справа лаконичная легенда из 4 точек (`.dot`): `Passed`, `In Progress`, `Failed`, `Not Taken`.
  - Внутри `.card-body` каждый семестр рендерится аккуратным суб-блоком с шапкой `Semester {sem.no}` слева и `Sum ECTS: {sumEcts}` справа, и полноширинной таблицей `.tbl`:
    - Колонки: `#`, `Course Code`, `Course Name`, `Theory`, `Practice`, `Cr`, `ECTS`, `Grade & Eligibility`, `Action`.
    - Вместо кислотной заливки фонов строк статус курса отображается аккуратной цветной точкой `.dot` перед кодом курса + пилюлей оценки (`Passed` / `In Progress` / `Failed`) и компонентом `<EligibilityBadge />`.
    - Элективные группы показывают спокойную мета-подпись `Elective group · N candidate courses`.
    - Кнопка `Choose` оформляется классом `.btn.btn-sm` (сохраняя `onClick={() => onChoose(course)}`).
- Удаляются все русские комментарии.

#### 2.4. [`web/src/pages/CoursePage.jsx`](./web/src/pages/CoursePage.jsx), [`SectionTable.jsx`](./web/src/components/SectionTable.jsx), [`ScheduleGrid.jsx`](./web/src/components/ScheduleGrid.jsx), [`PrerequisitePanel.jsx`](./web/src/components/PrerequisitePanel.jsx)
- **Неприкосновенность логики:** все вызовы `loadCourse(decodedCode, mufSqId)`, `clearOpenCourse()`, фильтрация связанных практик `theory.practiceIds`, обработка `XXX`-кодов, обработка `data.sectionsUnavailable` с кнопкой `Retry Loading Sections` (`loadCourse(decodedCode, mufSqId, true)`), блокировка `isNotEligible` и `addToPlan` сохраняются **без единого изменения алгоритмов**.
- **Визуальная раскладка по `viewCoursePage()` из прототипа:**
  1. Верхняя шапка `.page-head`: кнопка `← Back` (`navigate('/')`), заголовок `{openCourse.code} — {openCourse.name}`, мета-строка `Hours: [{data.course.hours}] · {data.course.ects} ECTS` и `<EligibilityBadge />`.
  2. `<PrerequisitePanel eligibility={courseEligibility} />` — переводится с inline-стилей и цветных левых бордюров на чистые семантические блоки `.alert.alert-ok`, `.alert.alert-warn` и структурированную карточку для `not_eligible` со списком недостающих пререквизитов и кнопками `View {m.code} →`.
  3. Предупреждение о конфликте расписания (`conflict === true`) рендерится как `.alert.alert-err` над двухколоночной рабочей зоной.
  4. **Двухколоночный Split-View на широких экранах (`display: grid; grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr); gap: 18px; align-items: start;`, на `< 1150px` — 1 колонка):**
     - **Левая колонка:**
       - При `data.sectionsUnavailable`: карточка с уведомлением `Live Section Quotas Temporarily Unavailable` и кнопкой `.btn.btn-primary` `Retry Loading Sections`.
       - В штатном режиме: карточка `Step 1 · Select Theory (Lecture)` (`SectionTable kind="N"`), карточка `Step 2 · Select Practice` (`SectionTable kind="P"`), при наличии лабораторных — карточка `Step 3 · Select Lab` (`SectionTable kind="L"`), и нижняя панель действия с кнопкой `Add Course to My Plan` (`.btn.btn-primary`, `disabled={!canAdd || isNotEligible}`).
       - Компактная сводка `<Basket me={me} />` располагается под выбором секций (или внизу страницы), чтобы таблицы секций и сетка расписания сразу попадали в первый экран без прокрутки!
     - **Правая колонка (`position: sticky; top: 20px;`):**
       - `<ScheduleGrid chips={chips} />` — все `14` слотов (`08:30–22:20`) × `6` дней (`Mon..Sat`), оформленные классами `.sched-grid`, `.sched-time`, `.sched-chip` с легендой `Basket`, `My Plan`, `Draft`, `Conflict` в `.card-head`.
  5. В `SectionTable.jsx`: радиокнопка, код секции, преподаватель, расписание, квота `{enrolled}/{quota}` (и `res.`), пилюля `Available` (`.pill-ok`) / `Quota Full` (`.pill-err`), мягкая подсветка выбранной строки `--accent-soft` без тёмно-синей заливки, ломающей читаемость текста. Удаляются русские комментарии в `SectionTable.jsx` и `ScheduleGrid.jsx`.

#### 2.5. [`web/src/pages/ElectivesPage.jsx`](./web/src/pages/ElectivesPage.jsx)
- Вся логика восстановления курса из `location.state?.course` или `curriculum`, вызова `api.electives(...)` и fallback на `candidateCodes` без вызова `handleAuthError` остаётся **неприкосновенной**.
- Оформление приводится к `viewElectivesPage()` из прототипа: `.page-head` с кнопкой `← Back`, заголовком `Elective Group — {groupName}`, полноширинная карточка `Available Candidate Courses ({list.length})` с чистой таблицей `.tbl` (`#`, `Course Code`, `Course Name`, `Cr`, `ECTS`, `Action` → `Choose Sections`) и `<Basket me={me} />` ниже. Все русские комментарии удаляются.

**Проверка завершения Этапа 2:** `npm run web:build` + `npm test`.

---

### ЭТАП 3. Академическая аналитика студента: Progress & Transcript, Recommendations, Roadmap и What-If Simulator (US15..US19, US21)

#### 3.1. [`web/src/pages/ProgressPage.jsx`](./web/src/pages/ProgressPage.jsx)
Точное соответствие экрану `viewProgress()` из `UI_DESIGN_PROTOTYPE.html`:
- Сохраняется проп `initialSection` (для маршрута `/transcript` → сразу открывает вкладку `Transcript & Manual Entry`) и вызов `clearRecommendationsCache()` после сохранения курсов транскрипта.
- **Шапка `.page-head`:** слева `<h1 className="t-page">Academic Progress</h1>`, справа сегментированный переключатель `.seg` из 2 режимов: `Progress Overview` и `Transcript & Manual Entry`.
- **Вкладка `Progress Overview`:**
  1. Сетка из 4 чистых KPI-карточек (`.card` без цветных боковых полос): `Cumulative GPA` (`.t-kpi`), `Degree Completion` (`completed / total ECTS` + тонкий прогресс-бар `6px` цвета `--accent` + процент), `Mandatory Courses` (`passed / total`), `Retakes Pending` (количество несданных курсов с `.pill-warn` / `.pill-ok`).
  2. Полноширинная карточка `GPA Trend by Semester`: чистый адаптивный SVG-график `SemesterGpaTrendSvg` (`width="100%"`, линия и точки цвета `#0F4C81`, пунктир среднего GPA `#94A3B8`, сетка `#E2E8F0`, подписи шрифтом `Inter`).
  3. Карточки разбивки прогресса по категориям и семестрам в едином табличном стиле `.tbl`.
- **Вкладка `Transcript & Manual Entry`:**
  1. Полноширинная карточка загрузки официального PDF-транскрипта SDU (`.inp` / dropzone + кнопка `Upload Transcript`), корректный рендеринг ошибки нечитаемого/сканированного PDF (`.alert.alert-err` с переключением фокуса на ручную форму) и таблица сопоставления распознанных курсов (`Matched` / `Unmatched` маппинг на коды куррикулума + кнопка подтверждения импорта).
  2. Полноширинная карточка `Manual Course Entry` (поля `Course Code`, `Course Title`, `ECTS`, `Semester`, `Grade`, кнопка `Save Entry`) и таблица сохранённых записей с редактированием и удалением через `<ConfirmModal />`.

#### 3.2. [`web/src/pages/RecommendationsPage.jsx`](./web/src/pages/RecommendationsPage.jsx)
Точное соответствие экрану `viewRecommendations()` из `UI_DESIGN_PROTOTYPE.html`:
- **Сохраняется** именованный экспорт `export function clearRecommendationsCache()`, SWR-кэш `globalRecCache`, слушатель и диспатчер `window.dispatchEvent(new CustomEvent('zeme:plan-updated', ...))`.
- **Шапка `.page-head`:** заголовок `Course Recommendations`, справа поиск `.inp` + селект сортировки `.sel` (`Sort: Priority Score / Semester / ECTS / Name`) и сегментированный фильтр `.seg` (`All`, `Retakes`, `Mandatory`, `Elective`, `Interested`).
- **Верхняя полноширинная карточка `Personalized Semester Study Plan` (US17):**
  - В `.card-head`: название целевого семестра, суммарные ECTS плана (`{totalEcts} ECTS`) и пилюля статуса (`Approved Plan` `.pill-ok` или `Draft Suggestion` `.pill-warn`), справа кнопки `Generate Optimal Plan`, `Approve Plan` и `Reset`.
  - Внутри — чистая таблица `.tbl` курсов плана с причиной включения и кнопками перехода к секциям.
- **Полноширинная таблица/список рекомендованных курсов (US16, US19):**
  - Без пёстрых карточек-радуг: структурированная таблица `.tbl` (или строгие горизонтальные строки внутри `.card`) с полями `Course` (код + название), `Category` (`.pill-err` `Retake`, `.pill-accent` `Mandatory`, `.pill-neutral` `Elective`), `Sem`, `ECTS`, `Why Recommended` (объяснение скоринга и сколько последующих курсов разблокирует), `Feedback` (аккуратные текстово-иконочные кнопки `Interested` / `Skip` без эмодзи-рук) и `Action` (`Choose Sections` → `/courses/:code`).

#### 3.3. [`web/src/pages/RoadmapPage.jsx`](./web/src/pages/RoadmapPage.jsx)
Точное соответствие экрану `viewRoadmap()` из `UI_DESIGN_PROTOTYPE.html`:
- **Шапка `.page-head`:** заголовок `Degree Roadmap`, справа селект выбора учебного плана `.sel` (если `roadmapList.length > 1`) и кнопка `Open What-If Simulator →` (`navigate('/simulation')`).
- **Верхняя карточка сводки прогресса диплома:** единая полоса прогресса (`Passed` `#16A34A` + `In Progress` `#0F4C81` на фоне `#E2E8F0`) + цифры `Completed ECTS`, `In Progress ECTS`, `Current Semester`, `Total Program ECTS` и компактная легенда статусов.
- **Сетка всех семестров программы (`grid-template-columns: repeat(4, minmax(0, 1fr))` на десктопе, адаптивно `2` и `1` колонка на узких экранах):**
  - Каждый семестр — чистая карточка `.card` (текущий семестр выделяется аккуратной рамкой `--accent` и пилюлей `Current` в `.card-head`, сумма ECTS справа).
  - Внутри семестра — компактные кликабельные карточки курсов с цветной точкой статуса, кодом, оценкой/статусом, названием и ECTS.
- **Модальное окно деталей курса (`selectedCourse`):** рендерится через `.modal-backdrop` + `.modal-card`, показывает код, название, семестр, кредиты/ECTS, статус `<EligibilityBadge />`, цепочку пререквизитов и пост-реквизитов (с кликабельным переходом между ними) и кнопку `Open Course Sections` (`navigate('/courses/' + encodeURIComponent(selectedCourse.code))`). Удаляются русские комментарии.

#### 3.4. [`web/src/pages/SimulationPage.jsx`](./web/src/pages/SimulationPage.jsx)
Точное соответствие экрану `viewSimulation()` из `UI_DESIGN_PROTOTYPE.html` + закрытие бага отсутствующей шапки:
- **Добавляется полноценная шапка `.page-head`:**
  - Слева: `<h1 className="t-page">What-If Academic Simulator</h1>` + заметный бейдж `<span className="pill pill-warn">SIMULATION — Not Saved</span>`.
  - Справа: кнопка `<button className="btn" onClick={handleExitSimulation}>Exit Simulation</button>` (возвращает на `/roadmap`, не затрагивая реальный план студента).
- **Полноширинная панель параметров симуляции (`.card`):**
  - Слайдер `input[type="range"].slider` (`10..40 ECTS`), выбор горизонта симуляции (`numSemesters`) и быстрые пресеты в `.seg`: `Light (12)`, `Reduced (15)`, `Standard (21)`, `Full (25)`, `Intensive (30)`.
- **Три полноширинные KPI-карточки прогноза** (без цветных `borderLeft`): `Projected Graduation` + пилюля задержки/графика, `Academic Overload Risk` + описание риска, `Curriculum Progress` (`completed / total ECTS`, `GPA`, прогресс-бар).
- **Карточки симулируемых семестров (`simulatedSemesters`):** полноширинная сетка `.card` по семестрам с таблицами распределённых курсов (`Code`, `Course Name`, пилюли `Retake` / `Mandatory` / `Elective`, `ECTS`).

**Проверка завершения Этапа 3:** `npm run web:build` + `npm test`.

---

### ЭТАП 4. Профиль, Коммуникации Student ↔ Advisor и плавающий AI Academic Assistant (US22, US23, US26..US30)

#### 4.1. [`web/src/pages/ProfilePage.jsx`](./web/src/pages/ProfilePage.jsx) и [`web/src/components/MyAdvisorCard.jsx`](./web/src/components/MyAdvisorCard.jsx)
Строгое выполнение утверждённого требования по вертикальной компоновке на полную ширину (`viewProfile()` в `UI_DESIGN_PROTOTYPE.html`):
- Снимается узкое ограничение `maxWidth: 680, margin: '2rem auto'` — страница растягивается на всю ширину `#workspace`.
- **Шапка `.page-head`:** слева `<h1 className="t-page">My Profile</h1>`, справа для роли `Advisor` — кнопка `.btn.btn-primary` `Open Advisor Inbox →` (`navigate('/messages')`).
- **Строго вертикальный стек `.stack-v` (`flex-direction: column; gap: 16px; width: 100%;`):**
  1. **Верхняя карточка — `Account & Profile Settings` (`.card` на `100%` ширины):**
     - Слева блок аватара (`84×84` круг цвета `#0F4C81` с инициалом или фото, скрытый `<input type="file" accept="image/*" />` с canvas-сжатием `250×250 JPEG 0.75`, кнопки `Upload photo` и `Remove photo`).
     - Справа на всю оставшуюся ширину поля: `SDU Login` (`.inp` `disabled`), `Role` (`.inp` `disabled`), `Display Name` (`.inp` редактируемое) и кнопка `Save Changes` (`.btn.btn-primary`).
  2. **Нижняя карточка (строго вертикально ПОД `My Profile`, на `100%` ширины):**
     - Для `Student` (`profile?.role !== 'Administrator'`): компонент `<MyAdvisorCard />` — отдельная карточка `.card` без эмодзи `🎓`, в `.card-head` заголовок `My Academic Advisor` и пилюля `Group: {group.name} · Year {group.study_year}`, в `.card-body` аватар эдвайзера, имя, статус присутствия (`.pill-ok` `Online` / `.pill-warn` `Away` / `.pill-neutral` `Offline` с поллингом каждые `20s`), часы консультаций `Office Hours`, среднее время ответа `Typical Response` и кнопка `Message Advisor →` (`navigate('/messages')`). Корректно обрабатываются состояния отсутствия группы или неназначенного эдвайзера.
     - Для `Advisor`: отдельная полноширинная карточка `.card` `Advisor Office Hours & Availability` (без эмодзи `🕒`) с пилюлей `Visible to your assigned groups`, полями `Office Hours` и `Typical Answer Time` и кнопкой `Save Availability`.

#### 4.2. [`web/src/pages/MessagesPage.jsx`](./web/src/pages/MessagesPage.jsx)
Точное соответствие экранам `viewStudentMessages()` и `viewAdvisorInbox()` из `UI_DESIGN_PROTOTYPE.html`:
- **Режим студента (`StudentMessagesView`):**
  - `.page-head`: заголовок `Advisor Messages` слева, переключатель `.seg` справа: `Direct Chat` (с бейджем `unreadDirect`) и `Group Announcements` (с бейджем `unreadAnnouncements`).
  - Карточка диалога на всю ширину: шапка с аватаром эдвайзера, именем, `<PresenceBadge />`, `Office Hours` и `Typical Response`; область переписки на спокойном фоне `--bg-canvas` (сообщения студента справа `--accent` `#0F4C81`, сообщения эдвайзера слева белые с рамкой `--border`, время `HH:mm` `tabular-nums`); нижняя форма отправки с `.inp` и `.btn.btn-primary` `Send` (без лишней панели эмодзи-мусора или с аккуратной опциональной кнопкой без визуального шума). Корректный показ `.alert.alert-err` при `403 Forbidden` (при попытке обращения к чужому `?advisor=...`) и пустого состояния при отсутствии назначенного эдвайзера.
  - Вкладка `Group Announcements`: полноширинный список карточек объявлений группы с заголовком, датой, автором и текстом.
- **Режим эдвайзера (`AdvisorMessagesView`):**
  - `.page-head`: заголовок `Advisor Workspace` слева, переключатель `.seg` справа: `Student Conversations` и `Group Announcements (Broadcast)`.
  - Вкладка `Student Conversations`: двухколоночная сетка на всю ширину (`310px` список студентов слева с фильтром по группе `.sel` и поиском `.inp`, индикаторами непрочитанных сообщений; справа полноразмерное окно чата с выбранным студентом и кнопкой **`Academic Snapshot`** в `.card-head`).
  - **Модальное окно `Student Academic Snapshot` (US27):** открывается в `.modal-backdrop` + `.modal-card.modal-card-lg`, отображает KPI студента (`GPA`, `Completed ECTS`, `Approved Basket`, `Alerts`), текущие курсы и проблемные предметы (`FX/F`).
  - Вкладка `Group Announcements (Broadcast)` (US29): полноширинная карточка создания объявления для выбранной курируемой группы (`Target Group`, `Subject`, `Message`, `Publish Announcement`) и история отправленных объявлений ниже.

#### 4.3. [`web/src/components/AiAssistantChat.jsx`](./web/src/components/AiAssistantChat.jsx)
Точное соответствие `#chat-btn` и `#chat-box` из `UI_DESIGN_PROTOTYPE.html`:
- **Никаких ИИ-клише:** убирается иконка звёздочки `SparkleIcon`, фиолетово-синие градиенты и свечения.
- **Кнопка запуска (в правом нижнем углу `bottom: 20px; right: 24px; z-index: 80`):** лаконичная прямоугольная кнопка со скруглением `8px` цвета SDU Navy `#0C2338`, линейной иконкой диалога и текстом `AI Assistant` (плюс индикатор непрочитанного ответа, если пришёл ответ в свёрнутом режиме).
- **Окно чата (`390×520px`, на мобильных адаптивно `calc(100vw - 24px)`):**
  - Шапка `#0C2338`: `AI Academic Assistant` / `SDU Curriculum & Study Advisor`, кнопки `Clear` (с встроенным подтверждением очистки истории) и `✕`.
  - Пустое состояние с 4 кликабельными быстрыми вопросами (`QUICK_PROMPTS`) в виде аккуратных кнопок `.btn`.
  - Форматированный вывод ответов (`renderFormattedText`), блок дисклеймера guardrails (если пришёл с сервера) и интерактивные карточки рекомендованных в ответе курсов (`Details →` открывает `/courses/:code`, `Add to plan` / `Remove from plan` обновляет план через API и диспатчит `'zeme:plan-updated'`).
  - Полное сохранение офлайн-черновика ввода в `localStorage` при сетевой ошибке и отправка события `'zeme:assistant-reply'`, если окно было свёрнуто во время получения ответа.

**Проверка завершения Этапа 4:** `npm run web:build` + `npm test`.

---

### ЭТАП 5. Декомпозиция и редизайн консоли администратора — все 9 разделов без нумерации и фикс модалок (US14, US20, US24, US25, US31..US35)

Сейчас `web/src/pages/AdminPage.jsx` весит **3076 строк**, рендерит внутри себя дублирующую панель из 9 кнопок с цифрами и содержит **5 сломанных модальных окон** (классы `modal-backdrop` и `modal-card` отсутствовали в `styles.css`, из-за чего модалки рендерились прямо внизу страницы).

#### 5.1. Архитектура декомпозиции `AdminPage`
1. **Навигация по всем 9 разделам переносится в левый SDU Navy Sidebar (`Navbar.jsx`) без цифр `1..9`** через URL-параметр `/admin?tab=<tabId>` (`users` по умолчанию). На самой странице `AdminPage.jsx` громоздкая полоса из 9 кнопок-табов убирается — страница сразу начинается с чистого `.page-head` выбранного раздела!
2. **Монолитный `web/src/pages/AdminPage.jsx` преобразуется в компактный координатор (~160 строк)**, который:
   - Проверяет доступ (`profile?.role === 'Administrator'`, иначе рендерит аккуратную карточку `Access Denied` с кнопкой возврата).
   - Синхронизирует активный раздел с `useSearchParams()` (`tab = searchParams.get('tab') || 'users'`), а также хранит `preselectedReportGroupId` для бесшовного перехода по кнопке `Export Report` из раздела `Groups & Advisors` прямо в `Reports & Audit` (`setSearchParams({ tab: 'reports' })`).
   - Подключает 9 изолированных компонентов разделов:

| `tab` query ID | Название в левом сайдбаре | Компонент | Статус файла |
|---|---|---|---|
| `users` | `Users Management` | `web/src/components/admin/AdminUsersTab.jsx` | Новый (выделяется из `AdminPage.jsx`) |
| `groups` | `Groups & Advisors` | `web/src/components/admin/AdminGroupsTab.jsx` | Новый (выделяется из `AdminPage.jsx`) |
| `curriculums` | `Curriculums` | `web/src/components/admin/AdminCurriculumsTab.jsx` | Новый (выделяется из `AdminPage.jsx`) |
| `courses` | `Courses & Prereqs` | `web/src/components/AdminCoursesPrereqsTab.jsx` | **Сохраняется путь**, рестайлинг под дизайн-систему |
| `recommendations` | `Recommendation Engine` | `web/src/components/admin/AdminRecEngineTab.jsx` | Новый (выделяется из `AdminPage.jsx`) |
| `guardrails` | `AI Guardrails` | `web/src/components/admin/AdminGuardrailsTab.jsx` | Новый (выделяется из `AdminPage.jsx`) |
| `logs` | `Assistant Logs` | `web/src/components/admin/AdminAssistantLogsTab.jsx` | Новый (выделяется из `AdminPage.jsx`) |
| `analytics` | `Analytics` | `web/src/components/AdminAnalyticsTab.jsx` | **Сохраняется путь** (проверяется тестом US35!), рестайлинг |
| `reports` | `Reports & Audit` | `web/src/components/AdminReportsAuditTab.jsx` | **Сохраняется путь** (проверяется тестом US35!), рестайлинг |

#### 5.2. Детализация каждого из 9 разделов админки (по `viewAdmin()` в `UI_DESIGN_PROTOTYPE.html`)
1. **`AdminUsersTab.jsx` (`Users Management`):**
   - `.page-head` с поиском `.inp` справа (`Search username or display name...`).
   - Полноширинная таблица `.tbl`: `Username`, `Display Name`, `Registration Date`, `Role` (селект `.sel` `Student / Advisor / Administrator` с подтверждением через `<ConfirmModal />` и защитой от снятия роли с самого себя), `Status` (`.pill-ok` `Active` / `.pill-err` `Blocked`), `Actions` (кнопка `Block` / `Unblock` через `<ConfirmModal />`).
2. **`AdminGroupsTab.jsx` (`Groups & Advisors`):**
   - `.page-head` с поиском `.inp` и кнопкой `+ Create Group` (`.btn.btn-primary`).
   - Таблица `.tbl` групп (`Group Name`, `Program`, `Study Year`, `Assigned Advisor` `.sel`, `Students` `.pill-neutral`, кнопки `Manage Students`, `Export Report`, `Delete`).
   - Исправленные модальные окна `.modal-backdrop` > `.modal-card`: **Create Academic Group** и **Manage Group Students** (с автодополнением логинов студентов, добавлением и отчислением из группы).
3. **`AdminCurriculumsTab.jsx` (`Curriculums` — US14):**
   - `.page-head` с поиском и кнопкой `+ Import Curriculum (XLSX / CSV)`.
   - Таблица импортированных учебных планов (`Title`, `Program`, `Admission Year`, `Courses / ECTS`, `Assigned Groups & Students`, действия `View`, `Assign Groups`, `Manage Students`, `Delete` + `clearRecommendationsCache()`).
   - Исправленные модалки `.modal-backdrop` > `.modal-card-lg`: **Import & Preview Curriculum**, **View Curriculum Structure** и **Assign Students to Curriculum**.
4. **`AdminCoursesPrereqsTab.jsx` (`Courses & Prereqs` — US12/US14):**
   - Остаётся строго в `web/src/components/AdminCoursesPrereqsTab.jsx`. Убираются старые inline-цвета и тяжёлые отступы, таблицы курсов, редактор пререквизитов/кореквизитов (с детекцией циклов DAG) и модалки приводятся к классам `.card`, `.tbl`, `.inp`, `.sel`, `.btn`, `.pill`, `.modal-backdrop`. Вызов `clearRecommendationsCache()` сохраняется.
5. **`AdminRecEngineTab.jsx` (`Recommendation Engine` — US20):**
   - Двухколоночная сетка карточек на всю ширину: слева форма параметров движка (`Min/Max ECTS`, слайдеры/поля весов `GPA Weight`, `Retake Priority Weight`, `Student Interest Weight`, чекбоксы отключения программ, кнопка `Save Engine Configuration` + `clearRecommendationsCache()`), справа таблица `Configuration Change History`.
6. **`AdminGuardrailsTab.jsx` (`AI Guardrails` — US24):**
   - Полноширинная карточка настроек безопасности ИИ: переключатели блокируемых тем (`Politics`, `Medical`, `Legal`, `Personal`), стоп-слова, тексты отказа (`EN` / `RU`), обязательный дисклеймер, дедлайны `Add/Drop` и `Registration` через `<EnglishDatePicker />`, правило пересдач, чекбокс редакции персональных данных (`PII Redaction`) и кнопка `Save Guardrails`.
7. **`AdminAssistantLogsTab.jsx` (`Assistant Logs` — US25):**
   - Фильтры по группе (`.sel`), периоду (`.seg`), статусу (`All / Flagged / Guardrail Refusals`), датам `<EnglishDatePicker />` и кнопка `Purge Old Logs (>90d)` через `<ConfirmModal />`.
   - Полноширинная таблица/лента анонимизированных диалогов с пометкой некорректных ответов (`Flag` + комментарий ревьюера).
8. **`AdminAnalyticsTab.jsx` (`Analytics` — US31):**
   - Остаётся строго в `web/src/components/AdminAnalyticsTab.jsx` (**`0` кириллицы, `0` `handleAuthError`**).
   - Фильтры периода (`7d / 30d / 90d` в `.seg`), программы и группы (`.sel`), KPI-карточки (`DAU`, `MAU`, `Retention`, `Registrations`, `AI Queries`, `Advisor Messages`), SVG-графики активности и таблица `.tbl` `Top-10 Planned Courses` оформляются строго в единой палитре `--accent` (`#0F4C81`) и `--border` (`#E2E8F0`).
9. **`AdminReportsAuditTab.jsx` (`Reports & Audit` — US32, US33, US35):**
   - Остаётся строго в `web/src/components/AdminReportsAuditTab.jsx` (**`0` кириллицы, `0` `handleAuthError`**).
   - Полноширинные карточки: `Export Group Progress Report` (выбор группы с поддержкой `preselectedGroupId`, предпросмотр таблицы успеваемости группы, скачивание `Export CSV` и `Export PDF`), `Administrative & Security Audit Logs` (фильтры по действию/статусу/актору + таблица `.tbl`), `System Health, Security Posture & Release Notes` (статус `/api/health`, политика хранения 365 дней + кнопка `Run Retention Cleanup`, сводка `Release Notes v1.7.0`).

**Проверка завершения Этапа 5:** `npm run web:build` + `npm test` (включая автоматическую проверку `test/sprint7-health-regression.test.mjs`!).

---

### ЭТАП 6. Финальная зачистка, аудит консистентности и сквозная регрессия

1. **Зачистка временных CSS-алиасов в `web/src/styles.css`:** проверка, что ни один компонент больше не опирается на устаревшие утилитарные селекторы старого портала, удаление мёртвого CSS.
2. **Автоматизированные проверки качества по всему `web/`:**
   - Проверка **брендинга**: поиск регистронезависимого `ZeMe` по `web/index.html` и всем видимым строкам `web/src/**` (должны остаться **только** технические идентификаторы `zeme_curriculum_cache_v1`, `zeme_courses_cache_v1`, `zeme_plan_v1`, `zeme_ai_draft_`, `zeme:plan-updated`, `zeme:assistant-reply`).
   - Проверка **100% English-only кода и UI**: регулярная проверка `/[а-яёА-ЯЁ]/` по всем изменённым и созданным файлам в `web/src/` — строго **`0` совпадений**.
   - Проверка **отсутствия ложных разлогинов**: поиск `handleAuthError` по всем компонентам и страницам (`web/src/pages/**`, `web/src/components/**`, `web/src/shared/**`) — строго **`0` совпадений**.
   - Проверка **неприкосновенности защищённого контура (`git status` / `git diff`)**: строго **`0` изменений** в `server/**`, `src/sdu/**`, `api/**`, `web/src/api.js`, `web/src/schedule.js` и во всех 4 файлах `web/src/stores/*.js`.
3. **Финальная сборка и прогон полного набора тестов:**
   - `npm run web:build` — чистая production-сборка Vite без ошибок и предупреждений.
   - `npm test` — **`27/27` тест-наборов, `160/160` тестов `PASS`**.

---

## 7. Сводный реестр багов текущего UI, закрываемых при редизайне

| № | Текущая проблема в `web/src/` | Где обнаружена | Решение в рамках плана |
|---|---|---|---|
| 1 | Все 5 модальных окон админки рендерятся inline внизу страницы вместо оверлея | `AdminPage.jsx` (классы `.modal-backdrop` и `.modal-card` отсутствовали в `styles.css`) | Добавление универсальных `.modal-backdrop`, `.modal-card`, `.modal-card-lg` в `styles.css` (Этап 1) и подключение во всех модалках (Этап 5) |
| 2 | Всплывающие уведомления `Toast` перекрывают плавающую кнопку `AI Assistant` | `Toast.jsx` и `.ai-chat-floating-btn` имели одинаковые координаты `bottom: 24px; right: 24px` | Перенос `Toast` в верхний правый угол `top: 20px; right: 24px` (Этап 1) |
| 3 | На странице симулятора отсутствует шапка режима симуляции и кнопка выхода (`handleExitSimulation` объявлена, но нигде не вызвана в JSX) | `SimulationPage.jsx` (строка 40) | Добавление `.page-head` с бейджем `SIMULATION — Not Saved` и кнопкой `Exit Simulation` (Этап 3) |
| 4 | Кириллические комментарии разбросаны по фронтенд-файлам (`Basket.jsx`, `Curriculum.jsx`, `SectionTable.jsx`, `ScheduleGrid.jsx`, `ElectivesPage.jsx`, `RoadmapPage.jsx`, `Toast.jsx`, `EligibilityBadge.jsx`) | Ранние модули спринтов 1–3 | Полная очистка всех комментариев на английский язык (`0` кириллицы во всём обновлённом фронтенде) |
| 5 | Узкие контейнеры (`max-width: 680px / 1120px / 1200px`) оставляют огромные пустые поля по бокам монитора | `styles.css`, `ProfilePage.jsx`, `SimulationPage.jsx`, `ProgressPage.jsx` | Единый резиновый `#workspace` на `100%` ширины с отступами `26px 32px` и карточки `width: 100%` (Этапы 1–5) |
| 6 | Монолитный файл `AdminPage.jsx` на `3076` строк сложен в поддержке и дублирует навигацию | `web/src/pages/AdminPage.jsx` | Вынос навигации в левый SDU Navy Sidebar (`?tab=...`) и декомпозиция на изолированные модули в `web/src/components/admin/*` (Этап 5) |

---

## 8. Критерии полной готовности (Definition of Done)

- [ ] Визуальное оформление, отступы, широкая вёрстка, палитра SDU Navy (`#0C2338`) + Classic Blue (`#0F4C81`) и единый шрифт `Inter` (`400/500/600` + `tabular-nums`) на 100% соответствуют эталону [`UI_DESIGN_PROTOTYPE.html`](./UI_DESIGN_PROTOTYPE.html).
- [ ] На главной странице `Course Basket` расположен вертикально на полную ширину выше `My Plan`, а `Program Curriculum` выведен полным списком по всем семестрам.
- [ ] На странице профиля `My Profile` расположен вертикально на полную ширину выше `My Academic Advisor` / `Advisor Office Hours`.
- [ ] Левый сайдбар для `Administrator` группирует все 9 разделов без нумерации `1..9`, ни один пункт меню не обрезается троеточием.
- [ ] Все видимые упоминания `ZeMe` заменены на `AiAdvisor` / `SDU · AiAdvisor`.
- [ ] Ни один защищённый файл (`server/**`, `src/sdu/**`, `api/**`, `web/src/api.js`, `web/src/schedule.js`, `web/src/stores/*`, Auth Gate в `App.jsx`, auth-логика в `Login.jsx` / `TwoFa.jsx`) не изменён.
- [ ] `npm run web:build` проходит без единой ошибки.
- [ ] `npm test` показывает **`27/27` тест-наборов, `160/160` тестов `PASS`**.
