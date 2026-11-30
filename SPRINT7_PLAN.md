# Sprint 7 Implementation Plan — Platform Analytics, Group Progress Reports (CSV/PDF), Audit Trail, Security Hardening & Final Release (US31–US35)

> **Статус документа:** Детальный декомпозированный технический план реализации 7-го (финального) спринта  
> **Охват фич:**  
> - **US31:** See the Platform Analytics (DAU/MAU, Registrations, Retention, Top-10 Courses, AI & Chat Metrics, Group/Program Filters)  
> - **US32:** Export Progress Reports (Group CSV & PDF Export with SDU Header, Deanery Whitelist, Audit Logging)  
> - **US33:** Track Administrative and Security Audit Logs *(согласованная бэкенд-фича вместо Password Recovery под архитектуру SDU SSO)*  
> - **US34:** Security Hardening and Data Privacy (10 req/min Auth Rate Limit, OWASP Top-10 Headers, CSV Formula Guard, Chat Privacy `403` Audit Logging, Password Policy Validator & Data Retention)  
> - **US35:** Final Integration Testing, Health Monitoring, Release Notes & Production Deployment  
> **Стоимость инфраструктуры:** **$0** (существующий Neon PostgreSQL + Vercel Hobby, **0 платных сервисов**, **0 новых npm-зависимостей**)

---

## 1. Железные архитектурные ограничения (Zero-Regression & Session Freeze)

Перед написанием любой строчки кода действуют абсолютные правила из `AI_rules.md` и `.gemini/rules/session-management-freeze.md`:

1. **ПОЛНАЯ НЕПРИКОСНОВЕННОСТЬ Session Management, Auth и DB Pool (`0 строк diff`):**
   - **КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО** изменять, рефакторить или оборачивать:
     - `server/middlewares/session.middleware.mjs`
     - `server/middlewares/auth.middleware.mjs`
     - `server/middlewares/error.middleware.mjs`
     - `server/controllers/auth.controller.mjs`
     - `server/routes/auth.routes.mjs`
     - `server/services/auth.service.mjs`
     - `server/services/schedule.service.mjs`
     - `server/repositories/session.repository.mjs`
     - `server/repositories/cache.repository.mjs`
     - `src/sdu/client.js` и все парсеры `src/sdu/parsers/*`
     - `web/src/stores/authStore.js`, `web/src/stores/scheduleStore.js`
     - `web/src/components/Login.jsx`, `web/src/components/TwoFa.jsx`
     - `web/src/App.jsx` (блок Auth Gate `stage === 'boot' | 'login' | '2fa'` и `checkAuth`)
   - **НЕ ТРОГАТЬ** `realPool`, `pool.query`, `isTransientConnectionError` и существующие таблицы в `server/db.mjs`. Разрешается **только дописать в самый конец `initDb()`** 2 новые таблицы 7-го спринта (`audit_logs` и `analytics_events`) и добавить их обработку в `memTables` / `handleMemQuery` для офлайн-тестов.
   - Идентификация пользователя во всех новых эндпоинтах читается **исключительно** из уже готовых `req.client.localUsername`, `req.client.localRole`, `req.session.username` после штатных `requireAuth` / `requireAdmin`.
2. **Никаких ложных разлогинов (No False Logouts):**
   - Ни один новый запрос аналитики, скачивания CSV/PDF, чтения аудит-логов или проверки `/api/health` на фронтенде **никогда** не вызывает `useAuthStore.getState().handleAuthError(err)`.
3. **Строгие правила UI (`AI_rules.md` §7):**
   - **100% English-Only UI**: все названия вкладок, графиков, фильтров, колонок CSV/PDF, кнопок, бейджей, тостов, ошибок (включая `429 Too Many Requests`) и Release Notes — строго на английском языке.
   - Высококонтрастная палитра SDU: `#002B49` (SDU Navy), `#0070BA` (Accent Blue), `#00A859` (Success Green), `#D9381E` (Danger Red).

---

## 2. Логическая цепочка зависимостей и хронология реализации

Фичи 7-го спринта связаны жёсткими межмодульными зависимостями:
- **US32** требует записывать каждый экспорт отчёта в `audit_logs` (**зависит от US33**) и сверять цифры с аналитикой группы (**зависит от агрегатора US31**).
- **US34** требует при каждой попытке несанкционированного чтения чужого диалога (`403 Forbidden`) делать запись в `audit_logs` (**зависит от US33**).
- **US35** требует готовности всех фич US1–US34, эндпоинта мониторинга здоровья системы и полного регрессионного набора тестов.

Поэтому реализация разбита на **9 строго последовательных итеративных этапов** (от фундамента БД и ядра аудита к безопасности, аналитике, генерации отчётов, UI и финальной регрессии):

```mermaid
flowchart TD
    BASE["База спринтов 1–6:<br/>US1–US30 (19 тест-наборов, 130 тестов PASS)"]
    S1["Этап 1: Схема БД (audit_logs + analytics_events в db.mjs)<br/>+ Zod-схемы валидации"]
    S2["Этап 2: US33 (Backend Core) — AuditRepository & AuditService<br/>+ хуки логирования админ-действий"]
    S3["Этап 3: US34 (Backend Security) — Rate Limit 10 req/min,<br/>OWASP Security Headers, Password Policy Utility,<br/>Chat 403 -> Audit Log Hook"]
    S4["Этап 4: US31 (Backend Analytics) — Единый агрегатор прогресса,<br/>трекинг событий, DAU/MAU без дублей, Top-10 курсов,<br/>фильтры Program / Group"]
    S5["Этап 5: US32 (Backend Reports) — Генератор CSV (Formula Guard)<br/>и чистого PDF 1.4 (SDU Header, Whitelist без чатов)<br/>+ запись экспорта в Audit Log"]
    S6["Этап 6: US35 (Backend Ops) + API Wiring — GET /api/health,<br/>маршруты admin.routes.mjs, контроллеры и Blob-клиент в api.js"]
    S7["Этап 7: Frontend UI (US31) — Модуль AdminAnalyticsTab.jsx<br/>(KPI, фильтры периода/группы/программы, SVG-графики)"]
    S8["Этап 8: Frontend UI (US32, US33, US35) — Модуль AdminReportsAuditTab.jsx<br/>(Экспорт CSV/PDF, таблица Audit Logs, Health & Release Notes)<br/>+ подключение вкладок в AdminPage.jsx + RELEASE_NOTES.md"]
    S9["Этап 9: Полное QAT и Регрессионное тестирование (US31–US35)<br/>4 новых тест-набора + прогон всех старых тестов + web:build"]

    BASE --> S1
    S1 --> S2
    S2 --> S3
    S2 --> S4
    S3 --> S5
    S4 --> S5
    S3 --> S6
    S4 --> S6
    S5 --> S6
    S6 --> S7
    S6 --> S8
    S7 --> S9
    S8 --> S9
```

### Обоснование хронологического порядка:
1. **Этап 1 → Этап 2 (сначала US33 Audit Core):** создаёт единую шину аудита (`auditService.log`), которая сразу нужна и в Этапе 3 (логирование `403` атак на приватность чатов по US34), и в Этапе 5 (логирование каждого выгруженного CSV/PDF отчёта по US32).
2. **Этап 3 (затем US34 Security Hardening):** закрывает периметр безопасности (rate-limit `10 req/min`, OWASP-заголовки, аудит `403` в чатах) до открытия новых административных и экспортных маршрутов.
3. **Этап 4 → Этап 5 (сначала US31 Analytics & Progress Aggregator, затем US32 Reports):** по требованию `UserStoryPM` данные в экспортируемом отчёте группы (US32) обязаны на 100% совпадать с расчётами аналитического дашборда (US31). Поэтому сначала строится единый детерминированный расчёт академических показателей группы, и поверх него делаются дашборд (Этап 4) и генератор CSV/PDF (Этап 5).
4. **Этап 6 → Этапы 7–8 → Этап 9:** после готовности и связки всех бэкенд-маршрутов собираются изолированные UI-компоненты вкладок админки (не раздувая `AdminPage.jsx`), добавляются Release Notes и запускается сквозная QAT-верификация.

---

## 3. Детальное проектирование каждого этапа

---

### ЭТАП 1. Расширение схемы БД и Zod-схем валидации

#### 1.1. Новые таблицы в конце `initDb()` (`server/db.mjs`)
Строго перед финальными `INSERT INTO` в конце `initDb()` дописываются **2 таблицы** с индексами:

```sql
CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  actor_username VARCHAR(255) NOT NULL,
  actor_role VARCHAR(50) DEFAULT 'System',
  action VARCHAR(100) NOT NULL,
  target_type VARCHAR(100) NOT NULL,
  target_id VARCHAR(255) DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'SUCCESS',
  ip_address VARCHAR(100) DEFAULT '',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_username, created_at DESC);

CREATE TABLE IF NOT EXISTS analytics_events (
  id SERIAL PRIMARY KEY,
  username VARCHAR(255) NOT NULL,
  event_type VARCHAR(64) NOT NULL,
  course_code VARCHAR(50),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_analytics_events_created ON analytics_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_events_user_day ON analytics_events(username, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_events_course ON analytics_events(course_code) WHERE course_code IS NOT NULL;
```

#### 1.2. Поддержка в `memTables` и `handleMemQuery` (`server/db.mjs`)
Для 100% прохождения тестов как с облачной БД Neon, так и без сети в in-memory режиме:
- В `memTables` добавляются `audit_logs: []` и `analytics_events: []` (+ счётчики `nextAuditLogId = 1`, `nextAnalyticsEventId = 1`).
- В `handleMemQuery` добавляются обработчики:
  - `INSERT INTO AUDIT_LOGS`, `SELECT ... FROM AUDIT_LOGS`, `DELETE FROM AUDIT_LOGS`;
  - `INSERT INTO ANALYTICS_EVENTS`, `SELECT ... FROM ANALYTICS_EVENTS`, `DELETE FROM ANALYTICS_EVENTS`;
  - Read-only выборки для аналитики по уже существующим таблицам (`SELECT USERNAME, CREATED_AT, UPDATED_AT FROM SESSIONS`, `SELECT * FROM USER_PRESENCE`, `SELECT * FROM RECOMMENDATION_FEEDBACK`, `SELECT * FROM STUDENT_SEMESTER_PLANS`, `SELECT * FROM ADVISOR_MESSAGES`, `SELECT * FROM GROUP_ANNOUNCEMENTS`), если какого-то общего `SELECT` без `WHERE` ещё нет в `handleMemQuery`.
  - Безопасный `SELECT 1 AS OK` для `/api/health` (`return { rows: [{ ok: 1 }], rowCount: 1 }`).

#### 1.3. Схемы валидации `server/schemas/sprint7.schema.mjs`
Создаётся единый файл Zod-схем для всех входных параметров 7-го спринта:
- `analyticsQuerySchema`:
  - `period`: `z.enum(['7d', '14d', '30d', '90d', 'semester']).optional().default('14d')`
  - `program`: `z.string().trim().max(200).optional().default('all')`
  - `group`: `z.string().trim().max(100).optional().default('all')`
- `exportReportQuerySchema`:
  - `format`: `z.enum(['csv', 'pdf']).default('csv')`
  - `semester`: `z.string().trim().max(50).optional().default('current')`
- `auditLogsQuerySchema`:
  - `action`: `z.string().trim().max(100).optional().default('all')`
  - `status`: `z.enum(['all', 'SUCCESS', 'DENIED', 'FAILURE']).optional().default('all')`
  - `actor`: `z.string().trim().max(255).optional().default('')`
  - `from`: `z.string().trim().max(40).optional().default('')`
  - `to`: `z.string().trim().max(40).optional().default('')`
  - `limit`: `z.coerce.number().int().min(1).max(500).optional().default(100)`

**Критерий завершения Этапа 1:** таблицы инициализируются без ошибок, существующие 130 тестов проходят.

---

### ЭТАП 2. US33 (Backend Core) — Централизованная система Audit Trail

#### 2.1. Репозиторий `server/repositories/audit.repository.mjs`
Методы:
- `insertLog({ actorUsername, actorRole, action, targetType, targetId, status, ipAddress, details, createdAt })` — вставляет запись в `audit_logs` и возвращает созданную строку.
- `listLogs({ limit = 300 })` — возвращает последние записи `ORDER BY created_at DESC, id DESC`.
- `purgeOlderThan(cutoffIso)` — удаляет устаревшие записи старше срока хранения (`RETENTION_DAYS = 365`), возвращая `deletedCount`.

#### 2.2. Сервис `server/services/audit.service.mjs`
Стандартизированные константы типов событий (`AUDIT_ACTIONS`):
- `REPORT_EXPORT_CSV` / `REPORT_EXPORT_PDF` (US32 — экспорт ведомости группы)
- `UNAUTHORIZED_CHAT_ACCESS` (US34 — отказ `403` при попытке чтения/отправки в чужой чат или канал группы)
- `USER_ROLE_UPDATED` (смена роли пользователя администратором)
- `USER_BLOCK_CHANGED` (блокировка / разблокировка пользователя)
- `GROUP_CREATED` / `GROUP_DELETED` / `GROUP_ADVISOR_ASSIGNED` (управление группами)
- `CURRICULUM_IMPORTED` / `CURRICULUM_PUBLISH_CHANGED` / `CURRICULUM_DELETED` (управление учебными планами)
- `GUARDRAIL_CONFIG_UPDATED` / `RECOMMENDATION_CONFIG_UPDATED` (изменение политик ИИ)
- `DATA_RETENTION_CLEANUP` (запуск очистки устаревших логов/кэша)

Ключевые принципы `auditService`:
1. **Sanitization & Privacy Guard:** метод `sanitizeDetails(details)` принудительно удаляет любые поля `password`, `token`, `cookie`, `sdu_jar`, `content`, `message` (чтобы приватные сообщения и секреты **никогда** не попадали в аудит-лог).
2. **Fail-Safe Non-Blocking Design:** метод `log(...)` оборачивает запись в `try / catch` с `console.warn`, чтобы сбой логирования никогда не ломал бизнес-операцию и не скрывал `403`/`400` ошибки.
3. **Фильтрация и сводка (`getAuditLogs(filters)`):** фильтрация по `action`, `status`, `actor` (поиск по подстроке), `from` / `to` датам + подсчёт агрегированных счётчиков (`total`, `securityDeniedCount`, `exportsCount`, `adminMutationsCount`).

#### 2.3. Подключение аудит-хуков в `server/controllers/admin.controller.mjs`
Аккуратное добавление вызовов `await auditService.logFromRequest(req, ...)` после успешного выполнения:
- `updateRole`, `blockUser`
- `createGroup`, `deleteGroup`, `assignAdvisor`
- `importCurriculum`, `setCurriculumPublished`, `deleteCurriculum`
- `updateRecommendationConfig`, `resetRecommendationConfig`
- `updateGuardrailConfig`, `resetGuardrailConfig`
- `purgeAssistantLogs`

**Критерий завершения Этапа 2:** любое критическое админ-действие автоматически создаёт неизменяемую запись в `audit_logs` с `actor_username`, `ip_address`, `action`, `target_id` и `created_at`.

---

### ЭТАП 3. US34 (Backend Security) — Security Hardening, Rate Limit & Chat Privacy Audit

#### 3.1. Извлечение клиентского IP и Rate Limiter `10 req/min` (`server/middlewares/rate-limit.middleware.mjs`)
Требование `UserStory34` и `UserStory34QAT` Scenario 1:
- **Лимит на auth-эндпоинтах:** строго **максимум `10` запросов в минуту с одного IP** (`MAX_AUTH_REQUESTS_PER_MIN = 10`, окно `60_000 мс`).
- При 11-м и последующих запросах в пределах 60 секунд сервер возвращает **`HTTP 429`** с английским JSON-ответом и заголовком `Retry-After`:
  ```json
  { "error": "Too many authentication attempts. Please try again in 1 minute." }
  ```
- **Корректное определение IP за прокси Vercel и в тестах:**
  ```js
  export function extractClientIp(req) {
    const xff = req.headers?.['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0].trim();
    }
    return req.ip || req.socket?.remoteAddress || 'default-ip';
  }
  ```
  *Почему это важно:* на Vercel реальный IP пользователя приходит первым в `x-forwarded-for`, а в QAT-тесте брутфорса (`20 запросов/мин`) тест сможет передать уникальный заголовок `X-Forwarded-For: 198.51.100.42`, не блокируя `127.0.0.1` для остальных параллельных тестов.
- Добавляются заголовки `X-RateLimit-Limit: 10` и `X-RateLimit-Remaining`, автоочистка старых ключей `Map` (защита от утечки памяти при DDoS) и экспорт `resetAuthRateLimiter()` для unit-тестов.
- *Замечание по защищённым файлам:* `auth.routes.mjs` **не трогается** — он уже подключает `router.use(authRateLimit)` на строке 10!

#### 3.2. OWASP Top-10 HTTP Security Headers (`server/middlewares/security.middleware.mjs`)
Создаётся лёгкий middleware (0 внешних зависимостей), подключаемый в `server/index.mjs` перед маршрутами:
1. `X-Content-Type-Options: nosniff` (защита от MIME-sniffing).
2. `X-Frame-Options: DENY` (защита от Clickjacking).
3. `Referrer-Policy: strict-origin-when-cross-origin` (защита от утечки URL-параметров).
4. `Permissions-Policy: camera=(), microphone=(), geolocation=()` (ограничение браузерных API).
5. `X-XSS-Protection: 0` + безопасный `Content-Security-Policy` (`default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`).
6. В production (`NODE_ENV === 'production' || process.env.VERCEL`): `Strict-Transport-Security: max-age=31536000; includeSubDomains` (принудительный HTTPS по требованию US34).
7. Удаление `X-Powered-By` (`app.disable('x-powered-by')`).

#### 3.3. Политика паролей и защита данных (`server/utils/security-policy.mjs`)
Требование `UserStory34`:
- Чистая функция валидации политики паролей университета `validatePasswordPolicy(password)`:
  - минимум **8 символов** (`length >= 8`), максимум 128;
  - содержит хотя бы **одну латинскую букву** (`/[A-Za-z]/`) и хотя бы **одну цифру** (`/\d/`);
  - отклоняет тривиальные/короткие пароли (покрывает QAT Fail Script US34: *"A password of 4 characters is accepted"* → возвращает `{ valid: false, reason: 'Password must be at least 8 characters long and include both letters and digits' }`).
  - **ВАЖНО:** эта функция **НЕ навешивается** на существующий SDU-логин `POST /api/auth/login` (чтобы не сломать вход реальным студентам SDU и не трогать замороженные файлы), а экспортируется как системный модуль политики безопасности платформы + доступна для проверки политики и автотестов US34.
- Функция защиты от CSV-инъекций `sanitizeCsvCell(value)`: экранирует кавычки и префиксирует опасные ведущие символы (`=`, `+`, `-`, `@`, `\t`, `\r`), если значение не является обычным отрицательным числом.

#### 3.4. Логирование нарушений приватности чатов `403` в `audit_logs` (QAT Scenario 2 US34)
В `server/controllers/messages.controller.mjs` передаём контекст `{ ipAddress: extractClientIp(req) }` (опциональным последним аргументом, сохраняя 100% обратную совместимость прямых вызовов сервиса в тестах Sprint 6!).
В `server/services/messages.service.mjs` и `server/services/presence.service.mjs` во всех точках отказа доступа `403 Forbidden`:
1. Студент запрашивает диалог, отправку сообщения или онлайн-статус **чужого эдвайзера** (`FORBIDDEN_ADVISOR_MSG`);
2. Студент или посторонний пользователь пытается вызвать эндпоинты эдвайзера (`/api/messages/advisor/*`);
3. Эдвайзер пытается открыть тред студента **чужой группы** (`assertAdvisorOwnsStudent`) или объявления **чужой группы** (`assertAdvisorOwnsGroup`).

Перед `throw HttpError.forbidden(...)` вызывается:
```js
await auditService.log({
  actorUsername: callerUsername,
  actorRole: callerRole,
  action: AUDIT_ACTIONS.UNAUTHORIZED_CHAT_ACCESS,
  targetType: 'advisor_chat',
  targetId: targetIdentifier,
  status: 'DENIED',
  ipAddress,
  details: { reason: errorMessage },
});
```
Все ответы `403` и тексты ошибок из Sprint 6 остаются **байт-в-байт прежними**!

**Критерий завершения Этапа 3:** 11-й запрос к `/api/auth/login` с одного IP даёт `429`, все ответы содержат OWASP-заголовки, любая попытка чужого доступа к диалогу возвращает `403` и мгновенно фиксируется в `audit_logs`, все тесты Sprint 6 зелёные.

---

### ЭТАП 4. US31 (Backend Analytics) — Единый агрегатор прогресса, событий и аналитики

#### 4.1. Единый расчёт академического прогресса группы (`server/services/academic-metrics.service.mjs`)
Выносим/обобщаем чистую read-only логику расчёта академических показателей студентов (чтобы **US31 Analytics** и **US32 Progress Reports** считали цифры одним и тем же кодом и гарантировали 100% совпадение):
- Вход: массив `usernames` (или `groupId` / `program`).
- Пакетно за один проход (`messagesRepository.getStudentsAcademicRawData(usernames)`) подтягивает `student_data_cache`, `curriculum_cache`, `student_semester_plans`, `recommendation_feedback`.
- Для каждого студента возвращает:
  - `username`, `displayName`, `groupName`, `program`, `studyYear`, `advisorUsername`;
  - `gpa` (число `0.00..4.00` взвешенное по ECTS закрытых курсов по шкале `GRADE_POINTS`, либо `null` / `'—'`);
  - `completedEcts` (сумма ECTS всех курсов со статусом `passed` / положительной оценкой);
  - `semesterLoadEcts` (`student_semester_plans.total_ects` для целевого/выбранного семестра, либо сумма ECTS курсов в `student_data_cache.approved_courses`, иначе `0`);
  - `plannedCourseCodes` (список кодов выбранных/утверждённых курсов для расчёта Top-10 популярных курсов).

#### 4.2. Неблокирующий сбор событий активности (`server/repositories/analytics.repository.mjs`)
- Метод `recordEvent({ username, eventType, courseCode = null, metadata = {} })` — fire-and-forget запись в `analytics_events`.
- Точки лёгкого подключения (в контроллерах `schedule.controller.mjs` и `chat.controller.mjs`, **не трогая** `schedule.service.mjs` и `auth.*`!):
  - `getMe` → `event_type = 'session_active'`
  - `getSections` / `search` → `event_type = 'course_view'`, `course_code = code.toUpperCase()`
  - `getRecommendations` → `event_type = 'ai_recommendation'`
  - `generatePlan` / `savePlan` → `event_type = 'study_plan_generated'`

#### 4.3. Аналитический движок `server/services/analytics.service.mjs` (`getPlatformAnalytics({ period, program, group })`)
1. **Определение временного окна (`period`):**
   - `'7d'` → последние 7 календарных дней (включая сегодня);
   - `'14d'` → последние 14 дней (сценарий по умолчанию из `UserStory31QAT`!);
   - `'30d'` → последние 30 дней;
   - `'90d'` → последние 90 дней;
   - `'semester'` → последние 120 дней (1 академический семестр).
2. **Фильтрация по `program` и `group` (`UserStory31QAT` Scenario 2):**
   - Загружаются все `student_groups`, `group_members` и `users`.
   - Если выбран конкретный `group` (например, `'CS-23-1'`): формируется множество `scopedUsers = Set(members of CS-23-1)`.
   - Если выбран конкретный `program` (например, `'Computer Science'`): выбираются все группы с нормализованным совпадением `isProgramMatching(g.program, program)` → `scopedUsers = Set(members of matching groups)`.
   - Если `group === 'all' && program === 'all'`: учитываются все пользователи платформы.
3. **Расчёт DAU / MAU без двойного учёта (`QAT Fail Prevention`):**
   - Собираются временные метки активности пользователей из всех достоверных таблиц БД (отфильтрованных по `scopedUsers`):
     - `analytics_events` (`username`, `created_at`)
     - `ai_chat_messages` (`username` где `sender = 'user'`, `created_at`)
     - `advisor_messages` (`sender_username`, `created_at`)
     - `student_semester_plans` (`username`, `updated_at`)
     - `recommendation_feedback` (`username`, `created_at`)
     - `user_presence` (`username`, `last_seen_at`)
     - `sessions` (только read-only `SELECT username, created_at, updated_at FROM sessions`)
   - Для каждого дня `YYYY-MM-DD` окна строится `dailySets.get(day).add(username.toLowerCase())`.
   - **Гарантия от дублей:** так как используется `Set<usernameLower>` на каждый день `YYYY-MM-DD`, один и тот же студент за сутки физически не может быть посчитан больше `1` раза (`dau = dailySet.size`).
   - **MAU (`monthlyActiveUsers`):** мощность `Set<usernameLower>` за последние 30 дней (с учётом `scopedUsers`).
   - **Registrations (`newRegistrations`):** количество пользователей в `users` (входящих в `scopedUsers`), у которых `created_at` попадает в выбранный период + разбивка по дням.
   - **Retention Rate (`retentionRate`):** доля активных пользователей периода, проявивших активность в `>= 2` различных днях периода (или вернувшихся после дня регистрации), в процентах `0..100%`.
4. **Top-10 Popular Courses (`topCourses`):**
   - Для студентов из `scopedUsers` агрегируются уникальные выборы и интересы по коду курса (`normalizeCourseCode`) из:
     - сохранённых планов `student_semester_plans.courses`;
     - корзины регистраций `student_data_cache.approved_courses`;
     - положительного фидбека `recommendation_feedback` (`is_interested = true`);
     - просмотров секций `analytics_events` (`event_type = 'course_view'`).
   - Обогащается названием и ECTS из `course_catalog`, сортируется по убыванию популярности (`studentCount`, затем `totalInteractions`), обрезается `.slice(0, 10)`.
5. **Метрики AI Usage & Chat Volume:**
   - `aiUsage`:
     - `assistantConversations` (количество ответов ассистента / пар вопрос-ответ в `ai_chat_messages` за период для `scopedUsers`);
     - `uniqueAssistantUsers` (уникальные студенты, общавшиеся с AI);
     - `recommendationsCount` (сумма сгенерированных/сохранённых планов в `student_semester_plans` + оценок в `recommendation_feedback` + событий `ai_recommendation` за период).
   - `chatVolume`:
     - `directMessagesCount` (сообщения в `advisor_messages` за период по `scopedUsers`);
     - `announcementsCount` (объявления в `group_announcements` по выбранным группам за период);
     - `totalMessages` (`directMessagesCount + announcementsCount`).
6. **Производительность:** все SQL-выборки выполняются параллельно через `Promise.all` — время ответа `< 100 мс` (при лимите SLA `< 5000 мс`).

**Критерий завершения Этапа 4:** `analyticsService.getPlatformAnalytics` возвращает точную аналитику без дублей DAU и мгновенно пересчитывает все ряды при фильтрации по группе `'CS-23-1'` или программе.

---

### ЭТАП 5. US32 (Backend Reports) — Генерация CSV и PDF отчётов + запись в Audit Log

#### 5.1. Чистый генератор PDF 1.4 без внешних пакетов (`server/utils/pdf-generator.mjs`)
Чтобы не тянуть тяжёлые библиотеки (`puppeteer`, `canvas`, `pdfkit`) и гарантировать мгновенную работу на Vercel Serverless:
- Пишется компактный детерминированный генератор стандарта **PDF 1.4** (~130 строк чистого JS, встроенные шрифты `/Helvetica` и `/Helvetica-Bold`, поддержка многостраничной разбивки по 28 студентов на страницу формата A4 Landscape/Portrait).
- Визуальная структура каждой страницы PDF:
  1. **Шапка университета (SDU Navy Banner `#002B49`):**
     - `SDU UNIVERSITY — OFFICIAL ACADEMIC PROGRESS REPORT`
     - `ZeMe AI-Powered Academic Advisor Platform | Deanery Summary`
  2. **Блок метаданных ведомости:**
     - `Group: CS-23-1` | `Program: Computer Science (Year 2)` | `Advisor: Dr. Advisor A`
     - `Semester: 2026 - 2027 Fall` | `Generated On: Nov 30, 2026, 19:00 UTC` | `Students: 25` | `Average GPA: 3.42`
  3. **Таблица студентов с чёткими границами и колонками:**
     - `#` | `Student Username` | `Full Name` | `Study Year` | `GPA` | `Completed ECTS` | `Semester Load ECTS`
  4. **Подвал страницы:** `Official Deanery Summary — Contains strictly approved academic progress fields (Confidentiality Policy Compliant) — Page X of Y`.
- **Важная деталь для автотестов QAT:** текстовые потоки PDF пишутся в читаемом PDF-синтаксисе (`(...) Tj`), поэтому файл одновременно:
  - открывается в любом браузере / Adobe Acrobat как настоящий PDF с таблицей и шапкой,
  - и легко проверяется в Supertest на наличие `SDU UNIVERSITY`, даты генерации, строк студентов и полное отсутствие любых текстов из чата!

#### 5.2. Сервис отчётов `server/services/reports.service.mjs`
Методы:
1. `buildGroupReportData(groupId, { semester = 'current' })`:
   - Проверяет существование группы `groupRepository.findGroupById(groupId)` (иначе `404 Group not found`).
   - Загружает участников группы `groupRepository.listGroupMembers(groupId)`.
   - Вызывает единый `academicMetricsService.computeForStudents(...)` (из Этапа 4 — **100% совпадение цифр с дашбордом US31!**).
   - **Строгий Whitelist полей деканата (QAT Constraint US32):** проецирует каждого студента **исключительно** в `{ index, username, fullName, program, studyYear, gpa, completedEcts, semesterLoadEcts }`. Никакие таблицы чатов (`advisor_messages`, `ai_chat_messages`) даже не импортируются в `reports.service.mjs`!
2. `exportGroupReport(groupId, { format, semester }, actorContext)`:
   - Собирает `reportData` (для 30 студентов занимает `< 50 мс` при SLA `< 10 сек`).
   - Если `format === 'csv'`:
     - Формирует UTF-8 BOM (`\uFEFF`) + шапку университета (`SDU University — Official Group Progress Report`, `Group`, `Program`, `Advisor`, `Semester`, `Generated At`) + строку заголовков таблицы + строки студентов через `sanitizeCsvCell`.
     - `mimeType = 'text/csv; charset=utf-8'`, `filename = 'SDU_Progress_Report_<GroupName>_<YYYY-MM-DD>.csv'`.
   - Если `format === 'pdf'`:
     - Генерирует `Buffer` через `generateGroupProgressPdf(reportData)`.
     - `mimeType = 'application/pdf'`, `filename = 'SDU_Progress_Report_<GroupName>_<YYYY-MM-DD>.pdf'`.
   - **Обязательная запись в Audit Log (`US32 QAT Scenario 1`):**
     - Вызывает `await auditService.log({ actorUsername, actorRole: 'Administrator', action: format === 'pdf' ? 'REPORT_EXPORT_PDF' : 'REPORT_EXPORT_CSV', targetType: 'student_group', targetId: group.name, status: 'SUCCESS', ipAddress, details: { groupId: group.id, groupName: group.name, format, semester, studentCount: rows.length } })`.
   - Возвращает `{ buffer, mimeType, filename, reportMeta }`.

**Критерий завершения Этапа 5:** экспорт CSV и PDF отрабатывает за миллисекунды, открывается корректно, не содержит приватных переписок и гарантированно пишет запись в `audit_logs`.

---

### ЭТАП 6. US35 (Backend Ops), Маршруты Express и API-клиент фронтенда

#### 6.1. Мониторинг здоровья и релизный статус (`server/services/system-health.service.mjs` + `GET /api/health`)
Для закрытия требований мониторинга и готовности к деплою (**US35** + **US34 Data Retention**):
- Публичный лёгкий эндпоинт `GET /api/health` в `server/index.mjs` (не требует сессии, чтобы внешние uptime-мониторы и post-deploy smoke-скрипты могли проверять прод):
  - Выполняет безопасный `await pool.query('SELECT 1 AS ok')` внутри собственного `try/catch` (не трогая `realPool`!).
  - Возвращает `{ status: 'ok', service: 'zeme-ai-advisor', version: '1.7.0', timestamp, uptimeSeconds, database: 'connected', securityHeaders: true }`.
- Админский эндпоинт `GET /api/admin/system/overview` (под `requireAdmin`):
  - Возвращает статус безопасности и политик хранения данных: активный rate-limit (`10 req/min`), HTTPS/HSTS статус, срок хранения логов (`365 days`), версию релиза (`v1.7.0 — Sprint 7 Release`) и кнопку запуска плановой очистки кэша/логов (`POST /api/admin/system/retention-cleanup` → вызывает уже готовые `cacheRepository.cleanupExpiredCache()` + `assistantLogsService.purgeExpiredLogs()` + `auditService.purgeExpiredLogs()` и пишет событие `DATA_RETENTION_CLEANUP` в `audit_logs`).

#### 6.2. Новые маршруты в `server/routes/admin.routes.mjs` и методы в `server/controllers/admin.controller.mjs`

| Метод | Эндпоинт | Назначение | User Story |
|---|---|---|---|
| `GET` | `/api/health` | Публичный health-check для мониторинга продакшена и smoke-тестов | US35 |
| `GET` | `/api/admin/analytics` | Агрегированная аналитика платформы (`?period=&program=&group=`) | US31 |
| `GET` | `/api/admin/reports/groups/:id/preview` | Предпросмотр таблицы успеваемости группы перед экспортом (`?semester=`) | US32 |
| `GET` | `/api/admin/reports/groups/:id/export` | Скачивание отчёта группы в `CSV` или `PDF` + запись в `audit_logs` | US32, US33 |
| `GET` | `/api/admin/audit-logs` | Журнал аудита админ-действий, экспортов и `403` событий (`?action=&status=&actor=&from=&to=`) | US33, US34 |
| `GET` | `/api/admin/system/overview` | Сводка безопасности (US34), мониторинга и Release Notes (US35) | US34, US35 |
| `POST` | `/api/admin/system/retention-cleanup` | Ручной/плановый запуск политики очистки устаревших кэшей и логов | US33, US34 |

#### 6.3. Расширение `web/src/api.js`
- Добавляются JSON-методы: `adminGetAnalytics(params)`, `adminPreviewGroupReport(groupId, semester)`, `adminGetAuditLogs(params)`, `adminGetSystemOverview()`, `adminRunRetentionCleanup()`, `getSystemHealth()`.
- Добавляется безопасная функция скачивания бинарных файлов `adminExportGroupReport(groupId, { format, semester })`:
  - Делает `fetch(...)` с проверкой `!res.ok` (читает текст JSON-ошибки без вызова `handleAuthError`), извлекает имя файла из заголовка `Content-Disposition` и возвращает `{ blob, filename }`.

**Критерий завершения Этапа 6:** все API-эндпоинты Sprint 7 доступны, защищены `requireAdmin` (кроме `/api/health`) и покрыты валидацией Zod.

---

### ЭТАП 7. Frontend UI (US31) — Вкладка аналитики `web/src/components/AdminAnalyticsTab.jsx`

Создаётся отдельный модульный компонент (чтобы не перегружать `AdminPage.jsx`), строго на **100% английском языке** и в цветах SDU (`#002B49`, `#0070BA`, `#00A859`, `#D9381E`):

1. **Панель фильтров вверху:**
   - Селектор периода (`Period`): `Last 7 Days`, `Last 14 Days` (по умолчанию), `Last 30 Days`, `Last 90 Days`, `Current Semester`.
   - Селектор программы (`Program`): `All Programs` + динамический список программ из групп/куррикулумов.
   - Селектор группы (`Student Group`): `All Groups` + список групп (при выборе программы фильтруется под неё, например `CS-23-1`).
   - Кнопка `Refresh Analytics` + бейдж `Aggregated Anonymized Data`.
2. **Карточки ключевых метрик (KPI Strip):**
   - `Daily Active Users (Peak / Today)` + `Monthly Active Users (MAU)`
   - `New Registrations` (за выбранный период)
   - `User Retention Rate (%)`
   - `AI Recommendations & Study Plans`
   - `AI Assistant Conversations`
   - `Advisor & Group Chat Volume`
3. **Визуальные графики (чистый адаптивный SVG/CSS, 0 внешних библиотек):**
   - **Active Users & Registrations Trend Chart:** столбчатый/линейный SVG-график по дням выбранного периода с тултипами/подписями дат и точных значений `DAU` и `Registrations`.
   - **Top-10 Popular Courses Chart & Table:** горизонтальные прогресс-бары популярности топ-10 курсов (`Course Code`, `Course Title`, `ECTS`, `Students Selected / Interested`).
   - **AI & Communication Adoption Breakdown:** наглядное сравнение активности в AI-ассистенте, генераторе планов, личных чатах с эдвайзерами и групповых объявлениях.

---

### ЭТАП 8. Frontend UI (US32, US33, US34, US35) — `web/src/components/AdminReportsAuditTab.jsx` + `RELEASE_NOTES.md`

Создаётся второй модульный компонент админ-панели + релизная документация:

1. **Секция 1: Deanery Group Progress Reports (`US32`):**
   - Выбор группы (`Select Group`, например `CS-23-1`), поле/селектор семестра (`Current Semester` / конкретный терм), кнопка `Preview Report`, кнопки **`Export CSV`** и **`Export PDF`**.
   - Информационный бейдж: `Deanery Approved Fields Only — Private Chat Data Excluded`.
   - Таблица предпросмотра группы (`#`, `Student Username`, `Full Name`, `Program & Year`, `GPA`, `Completed ECTS`, `Semester Load ECTS`) + сводка (`Students Count`, `Group Average GPA`, `Average Load ECTS`).
   - При нажатии `Export CSV` или `Export PDF` скачивается готовый файл, показывается английский тост `Exported CSV/PDF report for CS-23-1` и автоматически обновляется таблица `Audit Logs` ниже!
2. **Секция 2: Security & Administrative Audit Trail (`US33` + `US34`):**
   - Счётчики: `Total Events`, `Report Exports`, `Blocked Unauthorized Access (403)`, `Admin Mutations`.
   - Фильтры: `Action Type` (`All Actions`, `Report Exports`, `Unauthorized Chat Access (403)`, `User & Role Changes`, `Group & Curriculum Changes`), `Status` (`All`, `SUCCESS`, `DENIED`), поиск по `Actor Username`, выбор дат `From` / `To` (через существующий `EnglishDatePicker`).
   - Таблица `audit_logs`: `Timestamp`, `Actor`, `Role`, `Action Badge`, `Target`, `Status` (зелёный `SUCCESS` / красный `DENIED`), `IP Address`, `Details`.
3. **Секция 3: Security Posture, System Health & Release Notes (`US34` + `US35`):**
   - Компактная карточка статуса платформы: `API & Database Status: Healthy`, `Auth Rate Limit: 10 req/min per IP`, `Security Headers: OWASP Top-10 Active`, `Data Retention: 365 Days` + кнопка `Run Retention Cleanup`.
   - Встроенный блок `Release Notes — v1.7.0 (Production Release)` со сводкой возможностей всех 7 спринтов для администраторов, эдвайзеров и студентов.
4. **Интеграция в `web/src/pages/AdminPage.jsx`:**
   - Минимальный чистый diff (~25 строк): добавляются ровно 2 кнопки в шапку табов (`Analytics` и `Reports & Audit`) и рендер `<AdminAnalyticsTab />` / `<AdminReportsAuditTab />`.
5. **Файл `RELEASE_NOTES.md` в корне проекта (`US35`):**
   - Официальные Release Notes релиза `v1.7.0` на английском языке, чек-лист деплоя и план быстрого отката (Rollback Plan через Vercel Deployments / `git revert`).

---

### ЭТАП 9. Полное интеграционное QAT-тестирование и финальная регрессия (US31–US35)

Создаются **4 новых специализированных тестовых набора** (`Vitest + Supertest`), покрывающих все сценарии `Given / When / Then` и `Pass / Fail` скрипты из `UserStoryPM.xlsx`:

1. **`test/sprint7-analytics.test.mjs` (`US31`):**
   - *Scenario 1 (14-day analytics):* сидируются данные активности за 14 дней → `GET /api/admin/analytics?period=14d` возвращает корректные `dailyActiveUsers`, `monthlyActiveUsers`, `newRegistrations`, `topCourses` (топ-10), `aiUsage` и `chatVolume` быстрее 5 секунд.
   - *Fail Script Check (No DAU Double-Counting):* один и тот же студент совершает 5 разных действий в один день (чат с ИИ, сообщение эдвайзеру, сохранение плана, просмотр 2 курсов) → в `DAU` за этот день он считается **строго `1` раз**, а не `5`.
   - *Scenario 2 (Filter by Group):* при передаче `?group=S7QAT-CS-23-1` все графики, DAU, популярные курсы и AI-метрики пересчитываются **исключительно** по студентам этой группы (данные студентов других групп не попадают в выборку).
   - *Privacy Check:* ответ аналитики содержит только агрегированные метрики и не раскрывает приватную историю сообщений.

2. **`test/sprint7-reports-audit.test.mjs` (`US32` & `US33`):**
   - *US32 Scenario 1 (CSV Export + Audit Log):* администратор вызывает `GET /api/admin/reports/groups/:id/export?format=csv` → статус `200`, `Content-Type: text/csv`, присутствуют шапка `SDU University`, дата генерации, все студенты группы с точными `GPA`, `Completed ECTS`, `Semester Load ECTS` (совпадающими с аналитикой), и в `audit_logs` появляется запись `REPORT_EXPORT_CSV`.
   - *US32 Scenario 2 (PDF Export):* администратор вызывает `?format=pdf` → статус `200`, `Content-Type: application/pdf`, валидный `%PDF-1.4` документ с шапкой `SDU UNIVERSITY`, датой генерации, таблицей группы и записью `REPORT_EXPORT_PDF` в `audit_logs`.
   - *US32 Fail Script Check (Zero Chat Leakage):* у студента группы есть приватные сообщения в `advisor_messages` и `ai_chat_messages` с уникальным маркером `'SECRET_PRIVATE_DIALOG_991'` → ни CSV, ни PDF отчёт **ни в каком виде не содержат** этот текст.
   - *US33 Audit Trail:* проверка автоматического логирования админ-действий (смена роли, блокировка, создание группы) и фильтрации `GET /api/admin/audit-logs` по `action`, `status` и `actor`.

3. **`test/sprint7-security-privacy.test.mjs` (`US34`):**
   - *Scenario 1 (Brute-Force Rate Limiting):* отправка 20 запросов в минуту на `POST /api/auth/login` с одного тестового IP (`X-Forwarded-For: 198.51.100.77`) → первые 10 проходят валидацию/ответ, а запросы **11..20 гарантированно получают `HTTP 429`**.
   - *Scenario 2 (Chat Privacy + Audit Log):* студент `B` пытается запросить чужой диалог со сторонним эдвайзером через API → сервер возвращает **`HTTP 403`** и **одновременно записывает попытку `UNAUTHORIZED_CHAT_ACCESS` со статусом `DENIED` в `audit_logs`**.
   - *Password Policy Fail Script Check:* проверка `validatePasswordPolicy` отклоняет короткие пароли (`4 символа`, без цифр или без букв) и пропускает валидные (`>= 8 символов`, буквы + цифры).
   - *OWASP Top-10 Checklist:* проверка наличия защитных HTTP-заголовков (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy`, отсутствие `X-Powered-By`) и защиты от CSV Formula Injection (`=CMD|...`).

4. **`test/sprint7-health-regression.test.mjs` (`US35`):**
   - Проверка `GET /api/health` (`200 OK`, `database: 'connected'`, версия `1.7.0`).
   - Проверка `GET /api/admin/system/overview` и `POST /api/admin/system/retention-cleanup` (корректная очистка просроченных записей с сохранением свежих сессий и актуальных данных).
   - Автоматическая проверка целостности сессии пользователя (`zeme_session`) до и после вызова всех новых эндпоинтов Sprint 7 (гарантия `0` регрессий авторизации).

---

## 4. Карта создаваемых и изменяемых файлов (Impact Matrix)

### Новые файлы (изолированные модули — 0 риска регрессии):
1. `server/schemas/sprint7.schema.mjs` — Zod-схемы параметров аналитики, отчётов и аудита.
2. `server/repositories/audit.repository.mjs` — работа с таблицей `audit_logs`.
3. `server/repositories/analytics.repository.mjs` — работа с `analytics_events` и выборками для аналитики.
4. `server/services/audit.service.mjs` — сервис аудита и маскирования чувствительных полей (US33).
5. `server/services/academic-metrics.service.mjs` — единый read-only расчёт GPA / Completed ECTS / Semester Load по группам (US31 + US32).
6. `server/services/analytics.service.mjs` — агрегация DAU/MAU, Retention, Top-10 курсов, AI и чатов (US31).
7. `server/services/reports.service.mjs` — сборка ведомостей групп и выгрузка CSV/PDF с записью в аудит (US32).
8. `server/services/system-health.service.mjs` — диагностика здоровья системы и запуск retention-политик (US34 + US35).
9. `server/middlewares/security.middleware.mjs` — OWASP Top-10 HTTP заголовки и HSTS (US34).
10. `server/utils/security-policy.mjs` — валидатор парольной политики и защита от CSV Formula Injection (US34).
11. `server/utils/pdf-generator.mjs` — чистый serverless-генератор PDF 1.4 с шапкой SDU и таблицей группы (US32).
12. `web/src/components/AdminAnalyticsTab.jsx` — UI дашборда аналитики с фильтрами и SVG-графиками (US31).
13. `web/src/components/AdminReportsAuditTab.jsx` — UI экспорта CSV/PDF, журнала аудита и статуса системы/релиза (US32, US33, US34, US35).
14. `RELEASE_NOTES.md` — официальное описание релиза `v1.7.0`, smoke-чек-лист и план отката (US35).
15. `test/sprint7-analytics.test.mjs`, `test/sprint7-reports-audit.test.mjs`, `test/sprint7-security-privacy.test.mjs`, `test/sprint7-health-regression.test.mjs` — 4 набора QAT-тестов.

### Точечно дополняемые существующие файлы (минимальный безопасный diff):
1. `server/db.mjs` — **только** дописывание 2 таблиц (`audit_logs`, `analytics_events`) в конец `initDb()` и их поддержка в `memTables` / `handleMemQuery` (**0 изменений** в `realPool` и `pool.query`).
2. `server/middlewares/rate-limit.middleware.mjs` — порог `10 req/min`, корректный `x-forwarded-for` IP, английский текст ошибки `429`.
3. `server/services/messages.service.mjs`, `server/services/presence.service.mjs`, `server/controllers/messages.controller.mjs` — добавление вызова `auditService.log(...)` перед выбрасыванием `403 Forbidden` (US34 QAT Scenario 2).
4. `server/controllers/schedule.controller.mjs`, `server/controllers/chat.controller.mjs` — неблокирующий пинг `analyticsRepository.recordEvent(...)` для статистики просмотров курсов и генерации рекомендаций/планов (US31).
5. `server/controllers/admin.controller.mjs`, `server/routes/admin.routes.mjs` — подключение новых админ-эндпоинтов и аудит-хуков.
6. `server/index.mjs` — подключение `securityHeadersMiddleware` и маршрута `GET /api/health`.
7. `web/src/api.js` — методы API для аналитики, отчётов (Blob download), аудит-логов и health.
8. `web/src/pages/AdminPage.jsx` — добавление 2 кнопок вкладок (`Analytics`, `Reports & Audit`) и рендер новых компонентов.

### Замороженные файлы (`git diff` обязан быть 100% пустым):
- `session.middleware.mjs`, `auth.middleware.mjs`, `error.middleware.mjs`, `auth.controller.mjs`, `auth.routes.mjs`, `auth.service.mjs`, `session.repository.mjs`, `cache.repository.mjs`, `schedule.service.mjs`, `src/sdu/*`, `authStore.js`, `scheduleStore.js`, `Login.jsx`, `TwoFa.jsx`, `App.jsx`.

---

## 5. Финальный чек-лист готовности спринта (Definition of Done)

- [x] Этап 1: Таблицы `audit_logs` и `analytics_events` добавлены в конец `initDb()` + поддержаны в `handleMemQuery`; созданы Zod-схемы.
- [x] Этап 2 (US33): Реализованы `audit.repository.mjs` и `audit.service.mjs`; подключено логирование админ-действий.
- [x] Этап 3 (US34): Rate limit обновлён до `10 req/min` (EN `429`), подключены OWASP-заголовки, реализованы `validatePasswordPolicy` и `sanitizeCsvCell`, все `403` отказы в чатах пишутся в `audit_logs`.
- [x] Этап 4 (US31): Реализованы `academic-metrics.service.mjs`, `analytics.repository.mjs` и `analytics.service.mjs` (DAU без дублей, MAU, Retention, Top-10 курсов, AI/Chat метрики, фильтры `program` и `group`).
- [x] Этап 5 (US32): Реализованы `pdf-generator.mjs` и `reports.service.mjs` (выгрузка CSV и PDF с шапкой SDU, строгий whitelist без чатов, запись каждого экспорта в `audit_logs`).
- [x] Этап 6 (US35 + API): Подключён `GET /api/health`, админские роуты и методы в `web/src/api.js`.
- [x] Этап 7 (UI US31): Создана вкладка `AdminAnalyticsTab.jsx` на 100% английском языке.
- [x] Этап 8 (UI US32–US35): Создана вкладка `AdminReportsAuditTab.jsx`, подключена в `AdminPage.jsx`, оформлен `RELEASE_NOTES.md`.
- [x] Этап 9 (QA & Regression): Все 4 новых набора QAT-тестов + все 19 старых наборов (`npm test`) проходят на **100% PASS**, `npm run web:build` собирается без ошибок, `git diff` по всем защищённым файлам Session Management **пуст**.
