# Sprint 2 Implementation Plan — Course Catalog Management, Prerequisite DAG & Cycle Detection, Transcript Upload & Academic Progress Dashboard (US6–US10)

> **Статус документа:** Детальный декомпозированный технический план реализации 2-го спринта  
> **Охват фич (с учётом согласованных корректировок в `UserStoryPM.xlsx`):**  
> - **US6:** Manage Course Catalog *(адаптированная облегчённая админ-фича: просмотр, поиск, добавление и редактирование метаданных курсов `code`, `name`, `ECTS`, `description` с проверкой уникальности кода и мгновенным сбросом кэша)*  
> - **US7:** Manage Prerequisites *(добавление и удаление связей `prerequisite` / `corequisite` с минимальной оценкой, алгоритм детекции циклов в DAG `'Circular dependency detected'` и визуализация графа зависимостей без изменения уже утверждённых планов)*  
> - **US8:** Browse the Course Catalog *(**УЖЕ РЕАЛИЗОВАНО** на главной странице `HomePage.jsx` + `Curriculum.jsx` + `/api/search`: просмотр семестрового каталога курсов с кредитами, оценками, бейджами доступности и поиском по коду курса)*  
> - **US9:** Upload the Transcript *(загрузка транскрипта `PDF / XLSX / CSV` с авто-распознаванием кодов и оценок, обработка нечитаемых/сканированных файлов `'Could not recognize the file'`, ручной маппинг нераспознанных строк, ручное добавление пройденных курсов из каталога, подтверждение перед сохранением и удаление записей)*  
> - **US10:** See GPA and Academic Progress *(студенческий дашборд `My Progress`: кумулятивный GPA строго по весам `ECTS`, по-семестровый GPA с SVG-графиком тренда, прогресс-бар набранных кредитов относительно нормы диплома и автоматический пересчёт в реальном времени)*  
> **Сопутствующая актуализация в `UserStoryPM.xlsx`:** обновлены описания и QAT-сценарии **US6** (облегчённый каталог без архивации) и **US13** (управление группами и эдвайзерами без CSV-импорта, строго под фактическую реализацию проекта).  
> **Стоимость инфраструктуры:** **$0** (существующий Neon PostgreSQL + Vercel Hobby, **0 платных сервисов**, **0 новых npm-зависимостей** — используются встроенный `node:zlib` для PDF и уже установленный `xlsx`)

---

## 1. Железные архитектурные ограничения (Zero-Regression & Session Freeze)

Перед написанием любой строчки кода действуют абсолютные правила из `AI_rules.md` и `.gemini/rules/session-management-freeze.md`:

1. **ПОЛНАЯ НЕПРИКОСНОВЕННОСТЬ Session Management, Auth, SDU Client и DB Pool (`0 строк diff`):**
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
   - В `web/src/App.jsx` блок Auth Gate (`stage === 'boot' | 'login' | '2fa'` и `checkAuth`) **категорически не трогается** — разрешается добавить исключительно маршрут `<Route path="/progress" element={<ProgressPage />} />` (и алиас `/transcript`) внутри блока `<Routes>` (ровно как делалось в Sprint 3, 4 и 6).
   - В `server/db.mjs` **НЕ ТРОГАТЬ** `realPool`, `pool.query`, `isTransientConnectionError`, `student_data_cache`, `curriculum_cache` и существующие таблицы. Разрешается **только дописать в конец `initDb()`** 2 новые таблицы транскриптов (`student_transcript_uploads`, `student_transcript_entries`), сидирование базовых пререквизитов `ON CONFLICT DO NOTHING` и добавить их поддержку в `memTables` / `handleMemQuery`.
   - Идентификация пользователя во всех новых эндпоинтах читается **исключительно** из готовых `req.client.localUsername`, `req.client.localRole`, `req.session.username` через штатные `requireAuth` / `requireAdmin`.
2. **Никаких ложных разлогинов (No False Logouts) и сохранность кэшей:**
   - Ни один новый запрос каталога, пререквизитов, парсинга транскрипта или загрузки прогресса GPA на фронтенде **никогда** не вызывает `useAuthStore.getState().handleAuthError(err)`.
   - Загруженные студентом курсы из `student_transcript_entries` **никогда не перезаписывают и не удаляют** сырые кэши портала SDU (`student_data_cache`, `curriculum_cache`), а объединяются неразрушающим слоем слияния на чтении (`mergeTranscriptIntoCurriculum`).
3. **Строгие правила UI (`AI_rules.md` §7):**
   - **100% English-Only UI**: все заголовки, кнопки, поля форм, подписи SVG-графиков, статусы маппинга, модалки, тосты и сообщения об ошибках (`'Course code must be unique'`, `'Circular dependency detected'`, `'Could not recognize the file'`) — строго на английском языке.
   - Высококонтрастная палитра SDU: `#002B49` (SDU Navy), `#0070BA` (Accent Blue), `#00A859` (Success Green), `#D9381E` (Danger Red).

---

## 2. Логическая цепочка зависимостей и хронология реализации

Фичи 2-го спринта являются фундаментом данных для уже работающих модулей спринтов 3–7 и связаны строгими внутренними зависимостями:
- **US7 (Manage Prerequisites)** выбирает курсы из справочника курсов и валидирует их коды (**зависит от US6**).
- **US9 (Upload the Transcript)** сопоставляет распознанные из PDF/XLSX коды дисциплин и их кредиты со справочником курсов (**зависит от US6**) и после подтверждения мгновенно влияет на расчёт доступности курсов по пререквизитам (**интегрируется с US7 / US11 / US12**).
- **US10 (See GPA and Academic Progress)** рассчитывает кумулятивный и семестровый GPA на базе объединения SDU-куррикулума и подтверждённых записей транскрипта (**зависит от US9**) и обязан использовать **тот же источник данных**, что и движок ИИ-рекомендаций (**интегрируется с US16–US18, US22, US31–US32**).
- **US8 (Browse the Course Catalog)** уже работает на `HomePage.jsx` (`Curriculum.jsx` + поиск `/api/search`) и автоматически получает актуальные статусы `EligibilityBadge` при изменении пререквизитов (US7) или транскрипта (US9).

Поэтому реализация разбита на **8 строго последовательных итеративных этапов**:

```mermaid
flowchart TD
    BASE["Текущая база Sprints 1, 3–7 + US8 на HomePage:<br/>23 тест-набора, 144 теста PASS"]
    S1["Этап 1: Схема БД в конце initDb() (student_transcript_uploads,<br/>student_transcript_entries + сидирование prerequisites)<br/>+ handleMemQuery + Zod-схемы sprint2.schema.mjs"]
    S2["Этап 2: US6 (Backend) — CourseCatalogRepository & Service<br/>(поиск, создание с защитой уникальности кода, редактирование,<br/>инвалидация кэша каталога и Audit Log)"]
    S3["Этап 3: US7 (Backend) — Управление пререквизитами/кореквизитами,<br/>DFS-алгоритм детекции циклов в DAG ('Circular dependency detected')<br/>и сборка графа зависимостей"]
    S4["Этап 4: US9 (Backend) — Парсер транскриптов PDF/XLSX/CSV,<br/>нормализация оценок A–F, ручной маппинг и ввод,<br/>неразрушающее слияние с профилем студента"]
    S5["Этап 5: US10 (Backend) + API Wiring — Сервис расчёта кумулятивного<br/>и семестрового ECTS-GPA, прогресса диплома, подключение роутов,<br/>контроллеров, слияния в AI/Reports и методов в web/src/api.js"]
    S6["Этап 6: Frontend UI (Admin — US6 & US7) — Модуль<br/>AdminCoursesPrereqsTab.jsx (CRUD каталога курсов, редактор связей<br/>пререквизитов/кореквизитов и интерактивная визуализация графа)"]
    S7["Этап 7: Frontend UI (Student — US9 & US10) — Страница<br/>ProgressPage.jsx (GPA Dashboard, SVG-график тренда GPA по семестрам,<br/>прогресс-бар кредитов, загрузка PDF/XLSX и ручной маппинг транскрипта)"]
    S8["Этап 8: Полное QAT и Регрессионное тестирование (US6, US7, US9, US10)<br/>3 новых тест-набора + прогон всех 23 старых сьютов + web:build"]

    BASE --> S1
    S1 --> S2
    S2 --> S3
    S2 --> S4
    S3 --> S5
    S4 --> S5
    S5 --> S6
    S5 --> S7
    S6 --> S8
    S7 --> S8
```

### Обоснование хронологического порядка:
1. **Этап 1 → Этап 2 (сначала US6 Catalog Backend):** единый справочник `course_catalog` с валидацией уникальности и сбросом кэша нужен до того, как в Этапе 3 к курсам привязываются пререквизиты, а в Этапе 4 с ним сверяются строки загружаемого транскрипта.
2. **Этап 3 (US7 Prerequisites & DAG Cycle Detection):** переводит правила пререквизитов из зашитого массива в полноценно управляемый администратором ориентированный ациклический граф (с проверкой циклов DFS и возможностью удаления связей), сохраняя 100% обратную совместимость с `US11/US12`.
3. **Этап 4 → Этап 5 (сначала US9 Transcript Engine, затем US10 Progress & Cross-Module Sync):** подтверждённый транскрипт формирует единый обогащённый список пройденных курсов студента (`getMergedCurriculum`), поверх которого в Этапе 5 строятся по-семестровый и кумулятивный расчёты GPA (`US10`) и синхронизируются `eligibility`, `roadmap`, `recommendations`, `simulation`, `rag` и `academic-metrics`.
4. **Этапы 6–7 → Этап 8:** после полной готовности и связки API создаются изолированные UI-модули админки (`AdminCoursesPrereqsTab.jsx`) и студента (`ProgressPage.jsx`), затем выполняется сквозная проверка всех сценариев `UserStory6QAT`, `UserStory7QAT`, `UserStory9QAT`, `UserStory10QAT` и всех 144 существующих тестов.

---

## 3. Детальное проектирование каждого этапа

---

### ЭТАП 1. Расширение схемы БД, In-Memory стора и Zod-схем валидации

#### 1.1. Изменения в самом конце `initDb()` (`server/db.mjs`)
Таблицы `course_catalog` и `prerequisites` **уже существуют** в `server/db.mjs` — их определения не трогаются. В самый конец `initDb()` дописываются:

1. **Две новые таблицы для хранения загрузок и подтверждённых записей транскрипта (`US9`):**
```sql
CREATE TABLE IF NOT EXISTS student_transcript_uploads (
  id SERIAL PRIMARY KEY,
  username VARCHAR(255) NOT NULL,
  filename VARCHAR(255) NOT NULL,
  file_type VARCHAR(32) NOT NULL DEFAULT 'pdf',
  rows_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transcript_uploads_user ON student_transcript_uploads(username, created_at DESC);

CREATE TABLE IF NOT EXISTS student_transcript_entries (
  id SERIAL PRIMARY KEY,
  username VARCHAR(255) NOT NULL,
  course_code VARCHAR(50) NOT NULL,
  course_name VARCHAR(255) NOT NULL,
  ects NUMERIC(4,1) NOT NULL DEFAULT 5,
  grade VARCHAR(8) NOT NULL,
  semester INT NOT NULL DEFAULT 1,
  source VARCHAR(20) NOT NULL DEFAULT 'manual',
  upload_id INT REFERENCES student_transcript_uploads(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(username, course_code, semester)
);
CREATE INDEX IF NOT EXISTS idx_transcript_entries_user ON student_transcript_entries(username, semester ASC);
```

2. **Идемпотентное начальное сидирование базовых связей `prerequisites` (`US7`):**
- В конец `initDb()` добавляется однократный условный сид (`INSERT INTO prerequisites (course_code, prereq_code, min_grade, type) SELECT ... WHERE NOT EXISTS (SELECT 1 FROM prerequisites LIMIT 1)`), чтобы при пустой БД стартовые университетские пререквизиты сразу лежали в таблице БД, но если администратор удалит любую связь через UI — она больше не воскресала при перезапуске.

#### 1.2. Поддержка в `memTables` и `handleMemQuery` (`server/db.mjs`)
Для 100% паритета тестов в облачном Neon и локальном `USE_MEM_DB=1`:
- В `memTables` предзаполняются базовые `course_catalog` и `prerequisites` (из дефолтного набора), а также добавляются `student_transcript_uploads: []` и `student_transcript_entries: []` (+ счётчики `nextTranscriptUploadId = 1`, `nextTranscriptEntryId = 1`, `nextPrereqId = 100`).
- В `handleMemQuery` добавляются обработчики:
  - `COURSE_CATALOG`: выборка всех курсов `SELECT CODE, NAME, ECTS, DESCRIPTION, CREATED_AT FROM COURSE_CATALOG`, поиск по `UPPER(CODE) = $1`, вставка нового курса и `UPDATE COURSE_CATALOG` по `UPPER(CODE) = $4`, удаление тестовых курсов `DELETE FROM COURSE_CATALOG`.
  - `PREREQUISITES`: выборка с `id`, `INSERT INTO PREREQUISITES ... ON CONFLICT`, точечное удаление `DELETE FROM PREREQUISITES WHERE UPPER(COURSE_CODE) = $1 AND UPPER(PREREQ_CODE) = $2` (и удаление по `ID = $1`).
  - `STUDENT_TRANSCRIPT_UPLOADS` и `STUDENT_TRANSCRIPT_ENTRIES`: `INSERT`, `SELECT ... WHERE USERNAME = $1`, `DELETE` по `id`, `upload_id` и `username` (с каскадным удалением связанных строк при удалении загрузки).

#### 1.3. Схемы валидации `server/schemas/sprint2.schema.mjs`
Создаётся единый файл Zod-схем:
- `createCourseSchema`:
  - `code`: `z.string().trim().min(2).max(50)`
  - `name`: `z.string().trim().min(2).max(255)`
  - `ects`: `z.coerce.number().min(0).max(30).default(5)`
  - `description`: `z.string().trim().max(2000).optional().default('')`
- `updateCourseSchema`:
  - `name`: `z.string().trim().min(2).max(255)`
  - `ects`: `z.coerce.number().min(0).max(30)`
  - `description`: `z.string().trim().max(2000).optional().default('')`
- `addPrerequisiteSchema`:
  - `courseCode`: `z.string().trim().min(2).max(32)`
  - `prereqCode`: `z.string().trim().min(2).max(32)`
  - `minGrade`: `z.enum(['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D']).default('D')`
  - `type`: `z.enum(['prerequisite', 'corequisite']).default('prerequisite')`
- `parseTranscriptFileSchema`:
  - `filename`: `z.string().trim().min(1).max(255)`
  - `fileBase64`: `z.string().min(1)` *(лимит `express.json({ limit: '2mb' })` уже настроен в `server/index.mjs`)*
- `confirmTranscriptSchema`:
  - `filename`: `z.string().trim().max(255).optional().default('Manual Entry')`
  - `fileType`: `z.enum(['pdf', 'xlsx', 'csv', 'manual']).optional().default('manual')`
  - `courses`: массив `{ code, grade, semester (1..12, default 1), ects (optional), name (optional) }` (`min(1)`, `max(200)`)
- `manualTranscriptEntrySchema`:
  - `code`: `z.string().trim().min(2).max(50)`
  - `grade`: `z.string().trim().min(1).max(8)`
  - `semester`: `z.coerce.number().int().min(1).max(12).default(1)`

**Критерий завершения Этапа 1:** все таблицы и `handleMemQuery` инициализируются чисто, существующие 144 теста проходят на 100%.

---

### ЭТАП 2. US6 (Backend) — Сервис и Репозиторий Каталога Курсов

#### 2.1. Репозиторий `server/repositories/course-catalog.repository.mjs`
Методы:
- `listCourses({ search = '' } = {})` — читает `SELECT code, name, ects, description, created_at FROM course_catalog ORDER BY code ASC`; при наличии `search` фильтрует без учёта регистра по подстроке в `code`, `name` или `description`.
- `findByCode(code)` — ищет курс по нормализованному `UPPER(code)`.
- `insertCourse({ code, name, ects, description })` — вставляет запись в `course_catalog` (без `ON CONFLICT DO UPDATE`, чтобы гарантировать отказ на дубликатах).
- `updateCourse(code, { name, ects, description })` — обновляет существующий курс по `UPPER(code)` и возвращает обновлённую строку.

#### 2.2. Сервис `server/services/course-catalog.service.mjs`
Бизнес-правила (`UserStory6` + `UserStory6QAT`):
1. **Нормализация кода курса:** `normalizeCourseCode(rawCode)` приводит `'cs101'` / `'CS-101'` к единому университетскому стандарту `'CS 101'`.
2. **Строгая уникальность кода (`QAT Scenario 2`):**
   - Перед созданием проверяется `findByCode(normalizedCode)` (+ перехват PostgreSQL ошибки `23505 unique_violation`).
   - Если курс уже существует — выбрасывается `HttpError.badRequest('Course code must be unique')` (текст ошибки **байт-в-байт** по `UserStory6QAT`!).
3. **Мгновенная синхронизация кэшей (`Constraint A10`):**
   - После каждого `createCourse` или `updateCourse` вызывается `curriculumRepository.clearCatalogCache()`, чтобы валидатор импорта учебных планов (`US14`), пререквизиты (`US7`), маппер транскриптов (`US9`) и RAG-ассистент (`US22`) увидели изменения в ту же миллисекунду.
4. **Аудит действий администратора:** запись `COURSE_CREATED` и `COURSE_UPDATED` через `auditService.log(...)`.

**Критерий завершения Этапа 2:** создание курса работает и мгновенно сбрасывает кэш каталога; попытка создать дубликат `'CS 101'` возвращает `400 'Course code must be unique'`.

---

### ЭТАП 3. US7 (Backend) — Управление Пререквизитами, Детекция Циклов в DAG и Граф Зависимостей

#### 3.1. Обновление `server/repositories/prerequisite.repository.mjs`
- Когда таблица `prerequisites` проинициализирована сидом из `db.mjs`, `getAllPrerequisites()` читает актуальный список связей напрямую из таблицы `prerequisites` (`SELECT id, course_code, prereq_code AS prereq_course_code, min_grade, type FROM prerequisites ORDER BY course_code ASC, prereq_code ASC`), используя `DEFAULT_PREREQUISITES` только если таблица полностью пуста и сид ещё не запускался (или при ошибке соединения).
- Добавляется метод `removePrerequisite(courseCode, prereqCourseCode)` (`DELETE FROM prerequisites WHERE UPPER(course_code) = $1 AND UPPER(prereq_code) = $2 RETURNING *` + `this.clearCache()`).

#### 3.2. Алгоритм поиска циклов DFS и методы управления графом в `server/services/prerequisite.service.mjs`
По требованиям `UserStory7` и `UserStory7QAT`:
1. **Детекция циклических зависимостей `detectCircularDependency(courseCode, prereqCode, existingRules)`:**
   - **Самозависимость (`A -> A`):** если `courseCode === prereqCode`, немедленно возвращает цикл `[A, A]`.
   - **Транзитивный цикл (`A -> B -> ... -> A`):**
     - Строится список смежности текущих рёбер `adj.get(X) = [все курсы, от которых зависит X]`.
     - Если мы хотим добавить зависимость `courseCode` требует `prereqCode` (`courseCode -> prereqCode`), цикл возникает тогда и только тогда, когда в текущем графе уже существует ориентированный путь из `prereqCode` в `courseCode` (`prereqCode -> ... -> courseCode`)!
     - Выполняется обход в глубину (DFS) с восстановлением цепочки пути `path` от `prereqCode` до `courseCode` за $O(V + E)$ (< 1 мс).
     - Если путь найден (например, `CS 101 -> CS 201 -> CS 101`) — выбрасывается `HttpError.badRequest('Circular dependency detected: CS 201 -> CS 101 -> CS 201')` (содержит обязательную подстроку `'Circular dependency detected'` по `UserStory7QAT` Scenario 2!), и связь **не сохраняется в БД**.
2. **Добавление и удаление связей (`addPrerequisiteLink` / `removePrerequisiteLink`):**
   - Проверяет существование обоих кодов в объединённом каталоге (`curriculumRepository.isCourseInCatalog` или `course_catalog` — либо авто-нормализует валидные коды курсов каталога).
   - Поддерживает оба типа из ТЗ: `type = 'prerequisite'` и `type = 'corequisite'`, а также `min_grade` (`A..D`).
   - **Constraint A10 (`UserStory7`):** изменение таблицы `prerequisites` никак не затрагивает и не инвалидирует уже сохранённые утверждённые планы студентов в `student_semester_plans` (`is_approved = true`).
3. **Формирование структуры графа для визуализации `getPrerequisiteGraph({ search = '' })`:**
   - Возвращает `{ nodes, edges, stats }`:
     - `nodes`: все курсы, участвующие в связях (с названием и ECTS из `course_catalog`, вычисленным топологическим уровнем `level = 0, 1, 2...` по алгоритму Кана для красивой послойной отрисовки графа слева направо!);
     - `edges`: `{ id, from: prereq_course_code, to: course_code, minGrade, type }`;
     - `stats`: `{ totalLinks, prerequisiteCount, corequisiteCount, connectedCoursesCount, isDagValid: true }`.

**Критерий завершения Этапа 3:** добавление и удаление `prerequisite` / `corequisite` мгновенно отражается в проверке доступности курсов (`US11`), а любая попытка замкнуть цикл `A -> B -> A` или `A -> B -> C -> A` отклоняется с `400 'Circular dependency detected'`.

---

### ЭТАП 4. US9 (Backend) — Парсер Транскриптов (PDF / XLSX), Нормализация Оценок и Слой Слияния

#### 4.1. Безопасный zero-dependency парсер файлов транскрипта (`server/utils/transcript-parser.mjs`)
1. **Нормализация оценок (`normalizeTranscriptGrade`, Constraint A9 `UserStory9`):**
   - Приводит буквенные оценки (`a`, `B +`, `c-`, `fx`, `pass`) к канонической шкале SDU (`A`, `A-`, `B+`, `B`, `B-`, `C+`, `C`, `C-`, `D+`, `D`, `FX`, `F`, `P`).
   - Приводит числовые баллы `0–100` (если в XLSX/PDF указаны проценты) к буквенной шкале SDU: `95–100 -> A`, `90–94 -> A-`, `85–89 -> B+`, `80–84 -> B`, `75–79 -> B-`, `70–74 -> C+`, `65–69 -> C`, `60–64 -> C-`, `55–59 -> D+`, `50–54 -> D`, `25–49 -> FX`, `0–24 -> F`.
2. **Парсинг таблиц `XLSX / CSV`:**
   - Использует уже установленный пакет `xlsx` (`XLSX.read(buffer, { type: 'buffer' })`).
   - Автоматически распознаёт колонки с кодом предмета (`code`, `course code`, `subject code`, `код`), названием (`name`, `title`, `course name`, `дисциплина`), кредитами (`ects`, `credits`), семестром (`semester`, `term`, `period`) и оценкой (`grade`, `letter`, `mark`, `оценка`).
3. **Парсинг PDF транскриптов (`parsePdfTranscriptBuffer`):**
   - Работает в памяти за `< 50 мс` без сторонних бинарных пакетов:
     - Находит все потоки `stream ... endstream`, распаковывает сжатые блоки `/FlateDecode` через встроенный `zlib.inflateSync` (с fallback на raw stream);
     - Извлекает текстовые операторы PDF: литеральные строки `(...) Tj`, массивы кернинга `[(...) -20 (...)] TJ` и UTF-16BE/ASCII hex-строки `<...>`, склеивая их в текстовые строки транскрипта;
     - Сканирует строки регулярным выражением университетских кодов дисциплин (`/\b([A-Z]{2,4})\s*-?\s*(\d{3}[A-Z]?)\b/`) и сопоставляет найденные на той же/соседней строке кредиты ECTS, номер семестра и оценку.
   - **Обработка нечитаемых / сканированных PDF без текстового слоя (`UserStory9QAT` Scenario 2):**
     - Если файл повреждён или является сканом-картинкой без текстового слоя (извлечено `0` валидных текстовых записей с кодами и оценками), парсер возвращает:
       ```json
       {
         "recognized": false,
         "message": "Could not recognize the file",
         "allowManualEntry": true,
         "rows": [],
         "unmappedCount": 0
       }
       ```

#### 4.2. Репозиторий `server/repositories/transcript.repository.mjs` и сервис `server/services/transcript.service.mjs`
1. **Предпросмотр и сопоставление с каталогом (`previewTranscriptUpload(username, { filename, fileBase64 })`):**
   - Собирает полный словарь известных курсов из `curriculumRepository.getCatalogCourses()` + закэшированного SDU куррикулума студента (`academicMetricsService.resolveStudentCurriculum(username)`), чтобы распознавались как курсы из `course_catalog`, так и реальные курсы SDU студента.
   - Для каждой распознанной строки проставляет:
     - `isMatched: true | false`
     - `matchedCourseCode`, `catalogName`, `ects`, `normalizedGrade`, `semester`
   - Возвращает предпросмотр (`rows`, `matchedCount`, `unmappedCount`, `catalogOptions` для выпадающего списка ручного маппинга) **без записи в БД до подтверждения студентом** (`Responsibility A7`).
2. **Подтверждение и сохранение (`confirmTranscript(username, { filename, fileType, courses })`):**
   - **Fail Script Guard (`UserStory9`):** проверяет, что каждый переданный на сохранение `code` сопоставлен с реальным курсом из каталога или учебного плана студента. Если передан несуществующий/несопоставленный код (например, `'WRONG 999'`), выбрасывает `400 Bad Request` (`'Unrecognized course code must be mapped to a valid catalog course before saving'`) — неверный код **никогда** не попадает в БД!
   - Создаёт запись в `student_transcript_uploads` и делает upsert подтверждённых курсов в `student_transcript_entries` строго под `username` текущего студента.
3. **Ручное добавление и удаление (`addManualEntry`, `deleteEntry`, `deleteUpload`, `clearAllTranscriptEntries`):**
   - Позволяет студенту вручную выбрать курс из каталога с оценкой и семестром (`Responsibility A5`), а также удалить отдельную запись или весь загруженный файл (`Constraint A10: must not be shared with other users and must be deletable`).
4. **Неразрушающее слияние с учебным профилем `mergeTranscriptIntoCurriculum(username, baseCurriculum)`:**
   - Читает `student_transcript_entries` студента (если записей `0` — возвращает `baseCurriculum` как есть за `0` лишних аллокаций).
   - Если записи есть: клонирует `baseCurriculum` (или создаёт валидный каркас `{ program, semesters }`, если у нового/тестового студента нет SDU-кэша!) и накладывает подтверждённые оценки:
     - оценки `F`, `FX` получают `status: 'failed'`;
     - положительные оценки (`A..D`, `P`) получают `status: 'passed'` и с учётом правила пересдач перекрывают прежний `failed` / `not_taken`.

**Критерий завершения Этапа 4:** валидный PDF и XLSX распознаются на 100%, скан без текстового слоя выдаёт `'Could not recognize the file'` с предложением ручного ввода, нераспознанные коды требуют маппинга перед сохранением, чужие пользователи не видят записи друг друга.

---

### ЭТАП 5. US10 (Backend) — Сервис Академического Прогресса и Сквозная Интеграция API

#### 5.1. Сервис расчёта GPA и прогресса `server/services/academic-progress.service.mjs`
По требованиям `UserStory10` и `UserStory10QAT`:
1. **Единый источник данных с ИИ-рекомендациями (`Constraint A10`):**
   - Получает куррикулум студента (из SDU кэша / портала + слияние через `transcriptService.mergeTranscriptIntoCurriculum(username, baseCurriculum)`) и сохранённый план `student_semester_plans`.
2. **Строгая университетская формула GPA с весами ECTS (`Constraint A9`):**
   - Для каждого семестра `s` (`Semester 1..8`) рассчитывается **Semester GPA**:
     $$\text{Semester GPA}_s = \frac{\sum_{c \in \text{graded}(s)} \text{GRADE\_POINTS}[c.\text{grade}] \times c.\text{ects}}{\sum_{c \in \text{graded}(s)} c.\text{ects}}$$
   - Для всего периода обучения (с дедупликацией пересдач — более поздняя сдача заменяет прежний `F`/`FX` по правилу grade replacement!) рассчитывается **Cumulative GPA**:
     $$\text{Cumulative GPA} = \frac{\sum_{c \in \text{dedupGraded}} \text{GRADE\_POINTS}[c.\text{grade}] \times c.\text{ects}}{\sum_{c \in \text{dedupGraded}} c.\text{ects}}$$
   - Дисциплины с `0 ECTS` (например, `MDE 160` с оценкой `P`), а также статусы `IP` / `I` / `NA` не искажают знаменатель GPA.
3. **Прогресс кредитов на диплом (`Responsibility A6`):**
   - `requiredDegreeEcts`: сумма ECTS всей программы студента (или стандарт бакалавра SDU `240 ECTS`, если полная сетка не загружена);
   - `completedEcts`: сумма ECTS всех успешно закрытых курсов (`passed`);
   - `inProgressEcts`: сумма ECTS текущих изучаемых курсов (`taken` / `IP`);
   - `plannedEcts`: сумма ECTS утверждённого плана `student_semester_plans`;
   - `completionPercent`: `Math.min(100, Math.round((completedEcts / requiredDegreeEcts) * 100))`.
4. **Структура ответа `GET /api/progress`:**
   - `{ cumulativeGpa, cumulativeGpaFormatted, degreeProgress: { completedEcts, inProgressEcts, plannedEcts, remainingEcts, requiredEcts, completionPercent }, semesterTrend: [{ semester, gpa, gpaFormatted, completedEcts, courseCount, courses }], transcriptEntries, transcriptUploads }`.

#### 5.2. Подключение `mergeTranscriptIntoCurriculum` к смежным сервисам (Zero-Freeze Integration)
Чтобы добавление оценки в транскрипт (`US9`) мгновенно пересчитывало **всю** платформу без малейшего касания замороженных `schedule.service.mjs` и `cache.repository.mjs`:
- `server/controllers/schedule.controller.mjs` (`getEligibility` и `getRoadmap`): оборачивает полученный `sduCurriculum` в `await transcriptService.mergeTranscriptIntoCurriculum(username, sduCurriculum)`.
- `server/services/recommendation.service.mjs`, `server/services/plan.service.mjs`, `server/services/simulation.service.mjs`, `server/services/rag.service.mjs` и `server/services/academic-metrics.service.mjs`: подтягивают подтверждённые записи транскрипта студента через тот же `transcriptService.mergeTranscriptIntoCurriculum(...)`.

#### 5.3. Новые API-маршруты и методы в `web/src/api.js`

| Метод | Эндпоинт | Доступ | Назначение | User Story |
|---|---|---|---|---|
| `GET` | `/api/admin/courses` | `requireAdmin` | Список и поиск курсов в `course_catalog` (`?search=`) | US6 |
| `POST` | `/api/admin/courses` | `requireAdmin` | Добавление нового курса с проверкой уникальности кода | US6 |
| `PUT` | `/api/admin/courses/:code` | `requireAdmin` | Редактирование названия, ECTS и описания курса | US6 |
| `GET` | `/api/admin/prerequisites` | `requireAdmin` | Все связи `prerequisite` / `corequisite` + структура графа (`nodes`, `edges`, `stats`) | US7 |
| `POST` | `/api/admin/prerequisites` | `requireAdmin` | Добавление связи с проверкой на цикл DFS (`400 Circular dependency detected`) | US7 |
| `DELETE` | `/api/admin/prerequisites` | `requireAdmin` | Удаление связи пререквизита (`?courseCode=&prereqCode=`) | US7 |
| `GET` | `/api/progress` | `requireAuth` | Полный дашборд прогресса: кумулятивный GPA, тренд по семестрам, прогресс кредитов и записи транскрипта | US10, US9 |
| `GET` | `/api/transcript/catalog-options` | `requireAuth` | Справочник доступных курсов каталога для ручного ввода и маппинга | US9 |
| `POST` | `/api/transcript/parse` | `requireAuth` | Загрузка и распознавание PDF / XLSX / CSV с возвратом превью и несопоставленных строк | US9 |
| `POST` | `/api/transcript/confirm` | `requireAuth` | Подтверждение и сохранение распознанного и смапленного списка курсов | US9 |
| `POST` | `/api/transcript/manual` | `requireAuth` | Быстрое ручное добавление завершённого курса с оценкой | US9, US10 |
| `DELETE` | `/api/transcript/entries/:id` | `requireAuth` | Удаление отдельной записи транскрипта студента | US9 |
| `DELETE` | `/api/transcript/uploads/:id` | `requireAuth` | Полное удаление загруженного файла транскрипта и его записей | US9 |

**Критерий завершения Этапа 5:** при добавлении завершённого курса с оценкой `'A'` через API за один запрос пересчитываются `cumulativeGpa`, `semesterTrend`, прогресс кредитов, статус `eligibility` зависимых курсов и ИИ-рекомендации.

---

### ЭТАП 6. Frontend UI (Admin — US6 & US7) — Модуль `web/src/components/AdminCoursesPrereqsTab.jsx`

Создаётся изолированный модульный компонент админки (чтобы не перегружать `AdminPage.jsx`), строго на **100% английском языке** в корпоративных цветах SDU (`#002B49`, `#0070BA`, `#00A859`, `#D9381E`):

1. **Подвкладка / секция 1: `Course Catalog` (`US6`):**
   - Строка поиска `Search by course code, title or description...` + счётчик `Total Courses`.
   - Компактная форма `Add Course`: поля `Course Code` (например `CS 205`), `Course Title`, `ECTS Credits`, `Description` и кнопка `Add Course` (при дубликате кода подсвечивает ошибку `'Course code must be unique'`).
   - Таблица курсов с кнопкой `Edit` (inline/modal редактирование `Title`, `ECTS`, `Description` и сохранение в 1 клик).
2. **Подвкладка / секция 2: `Prerequisites & Dependency Graph` (`US7`):**
   - Форма добавления правила:
     - выбор целевого курса (`Target Course`, например `CS 201`),
     - выбор требуемого курса (`Required Course`, например `CS 101`),
     - выбор минимальной оценки (`Min Grade`: `A .. D`, по умолчанию `D`),
     - переключатель типа связи (`Prerequisite` / `Corequisite`),
     - кнопка `Save Link`.
   - При попытке замкнуть цикл (`A -> B -> A`) отображается заметный красный баннер предупреждения: `Circular dependency detected: ...`.
   - **Интерактивная визуализация графа пререквизитов (чистый SVG DAG, 0 сторонних библиотек):**
     - Автоматическая послойная раскладка узлов слева направо по топологическим уровням (`Level 0 -> Level 1 -> Level 2...`);
     - Направленные стрелки со стилем ребра: сплошная синяя линия `#0070BA` с меткой `min C` для `prerequisite` и пунктирная зелёная линия `#00A859` с меткой `coreq` для `corequisite`;
     - Фильтр графа по коду курса (клик по курсу подсвечивает всю его цепочку входных и выходных зависимостей) + таблица связей с кнопкой `Remove`.
3. **Подключение в `web/src/pages/AdminPage.jsx`:**
   - Добавляется одна кнопка вкладки `Courses & Prerequisites` и рендер `<AdminCoursesPrereqsTab />` (~15 строк diff).

---

### ЭТАП 7. Frontend UI (Student — US9 & US10) — Страница `web/src/pages/ProgressPage.jsx`

Создаётся единая страница академической успеваемости и транскрипта студента (`/progress` и алиас `/transcript`), строго на **100% английском языке**:

1. **Навигация (`Navbar.jsx` и `App.jsx`):**
   - В `web/src/shared/ui/Navbar.jsx` добавляется кнопка `My Progress` рядом с `Roadmap` и `Recommendations`.
   - В `web/src/App.jsx` внутри `<Routes>` добавляются `<Route path="/progress" element={<ProgressPage />} />` и `<Route path="/transcript" element={<ProgressPage initialSection="transcript" />} />` (**0 изменений в Auth Gate!**).
2. **Блок 1: Academic Progress & GPA Dashboard (`US10`):**
   - **KPI карточки:**
     - `Cumulative GPA` (крупный индикатор `0.00 – 4.00`, взвешенный по ECTS);
     - `Completed Credits` (`X / 240 ECTS` + наглядный высококонтрастный **Credits Progress Bar** с процентом выполнения степени);
     - `In Progress & Planned Load` (`ECTS` текущего семестра);
     - `Semesters Completed` (количество закрытых семестров).
   - **SVG GPA Trend Chart (`GPA per Semester`):**
     - Чистый адаптивный SVG-график динамики семестрового GPA (`Semester 1`, `Semester 2`, ...) по шкале `0.00 – 4.00` с точками значений, подписями `Sem GPA` и `ECTS` за каждый семестр и линией кумулятивного GPA.
   - **Аккордеон / таблица курсов по семестрам:** список закрытых и текущих дисциплин по каждому семестру с оценкой, кредитами и источником (`SDU Portal` / `Uploaded Transcript`).
3. **Блок 2: My Transcript — Upload & Manual Entry (`US9`):**
   - **Загрузка файла (`Upload Transcript PDF / XLSX / CSV`):**
     - Выбор файла -> отправка на `/api/transcript/parse`:
       - если файл нечитаемый (скан без текста) — показывает чёткий баннер `'Could not recognize the file'` и кнопку перехода к форме ручного ввода (`Enter Completed Courses Manually`);
       - если строки распознаны — открывает **Recognition & Mapping Preview**: зелёные бейджи `Matched` для найденных курсов и жёлтые селекторы `Map to Catalog Course` для нераспознанных строк + кнопка `Confirm & Save to Profile` (активна, когда все оставленные строки сопоставлены с каталогом).
   - **Форма быстрого ручного добавления курса (`Add Completed Course Manually`):**
     - Выбор курса из каталога (с автодополнением по коду/названию), выбор оценки (`A .. F`) и семестра (`1..8`) -> кнопка `Add Grade`.
   - **Управление сохранёнными записями и загрузками:**
     - Список загруженных файлов и ручных оценок студента с кнопками `Delete` (удаление записи или целой загрузки).
   - **Мгновенное реактивное обновление (< 1 сек, без перезагрузки страницы):**
     - После любого `Confirm`, `Add Grade` или `Delete` страница сразу обновляет `GET /api/progress` и вызывает `useScheduleStore.getState().loadEligibility()`, поэтому Cumulative GPA, график тренда по семестрам, прогресс-бар кредитов и бейджи доступности курсов пересчитываются мгновенно!

---

### ЭТАП 8. Полное интеграционное QAT-тестирование и регрессия (US6, US7, US9, US10)

Создаются **3 новых специализированных тестовых набора** (`Vitest + Supertest`), проверяющих все сценарии `Given / When / Then` и `Pass / Fail` скрипты из обновлённого `UserStoryPM.xlsx`:

1. **`test/sprint2-catalog-prereqs.test.mjs` (`US6` & `US7`):**
   - *RBAC Check:* неавторизованный запрос (`401`) и запрос от роли `Student` (`403`) отклоняются на `/api/admin/courses` и `/api/admin/prerequisites`.
   - *US6 Scenario 1 (Create & Update Course):* администратор добавляет новый курс в `/api/admin/courses`, редактирует его описание и ECTS -> курс сразу виден в каталоге, валидаторе куррикулумов и списке пререквизитов; в `audit_logs` создаются записи `COURSE_CREATED` / `COURSE_UPDATED`.
   - *US6 Scenario 2 & Fail Script (Unique Course Code):* попытка создать второй курс с кодом `'CS 101'` (включая регистронезависимую вариацию `'cs-101'`) возвращает `400` с точным текстом `'Course code must be unique'`, дубликат не сохраняется.
   - *US7 Scenario 1 (Add Prerequisite & Corequisite + Remove):* администратор добавляет пререквизит и кореквизит -> они появляются в графе (`nodes` / `edges`) и сразу учитываются сервисом доступности `US11`; удаление связи реально убирает её из проверки.
   - *US7 Scenario 2 & Fail Script (Circular Dependency Detection):* при наличии `Course A -> Course B` попытка добавить `Course B -> Course A` (а также 3-шаговый цикл `A -> B -> C -> A` и самоцикл `A -> A`) возвращает `400` с предупреждением `'Circular dependency detected'`, цикл не попадает в БД; уже утверждённые планы студентов в `student_semester_plans` остаются нетронутыми.

2. **`test/sprint2-transcript.test.mjs` (`US9`):**
   - *Scenario 1 (Valid PDF & XLSX Transcript Upload):* студент загружает сгенерированный текстовый PDF-транскрипт и XLSX-транскрипт -> 100% строк сопоставляются с каталогом -> после `POST /api/transcript/confirm` курсы сохраняются в профиле студента и учитываются в `/api/eligibility`.
   - *Scenario 2 (Unreadable / Scanned File without Text Layer):* студент загружает бинарный файл/PDF без текстового слоя -> сервис возвращает `'Could not recognize the file'` и `allowManualEntry: true`.
   - *Fail Script Check (No Unmapped / Wrong Codes Saved):* строка с неизвестным кодом `'WRONG 999'` помечается `isMatched: false` на этапе парсинга, а попытка сохранить её без маппинга на реальный курс каталога отклоняется `400 Bad Request`.
   - *Privacy & Deletability Constraint:* студент B не видит и не может удалить транскрипт студента A (`0` утечек между аккаунтами); удаление загрузки студентом A каскадно очищает её записи.

3. **`test/sprint2-progress.test.mjs` (`US10`):**
   - *Scenario 1 (Progress Dashboard & ECTS-Weighted GPA):* у студента закрыты курсы за 2 семестра с разным весом кредитов (например, `5 ECTS` с оценкой `A = 4.0` и `2 ECTS` с оценкой `C = 2.0`) -> `GET /api/progress` возвращает точный взвешенный `cumulativeGpa = 3.43` (не невзвешенный `3.00` — защита от `QAT Fail Script`!), точный `GPA per semester` для каждого семестра и корректный `completionPercent` прогресс-бара кредитов.
   - *Scenario 2 (Automatic Recalculation & AI Parity):* студент добавляет новый завершённый курс с оценкой `'A'` через `/api/transcript/manual` -> в следующем запросе (< 5 сек) `cumulativeGpa` и `semesterTrend` автоматически пересчитаны, а данные прогресса совпадают с данными, которые видит сервис рекомендаций ИИ (`US16`).

---

## 4. Карта создаваемых и изменяемых файлов (Impact Matrix)

### Новые файлы (изолированные модули — 0 риска регрессии):
1. `server/schemas/sprint2.schema.mjs` — Zod-схемы каталога курсов, пререквизитов и транскриптов.
2. `server/repositories/course-catalog.repository.mjs` — SQL-операции над `course_catalog` (US6).
3. `server/services/course-catalog.service.mjs` — бизнес-логика каталога, уникальность кодов и сброс кэша (US6).
4. `server/utils/transcript-parser.mjs` — парсер текстового слоя PDF и XLSX/CSV + нормализатор оценок SDU (US9).
5. `server/repositories/transcript.repository.mjs` — хранение, изоляция и удаление `student_transcript_uploads` и `student_transcript_entries` (US9).
6. `server/services/transcript.service.mjs` — превью маппинга, подтверждение, ручной ввод и `mergeTranscriptIntoCurriculum` (US9).
7. `server/services/academic-progress.service.mjs` — расчёт взвешенного по ECTS кумулятивного и семестрового GPA, тренда и прогресс-бара диплома (US10).
8. `web/src/components/AdminCoursesPrereqsTab.jsx` — админ-интерфейс каталога курсов, пререквизитов и SVG-визуализации графа DAG (US6 + US7).
9. `web/src/pages/ProgressPage.jsx` — студенческая страница `My Progress & Transcript` с графиком тренда GPA, прогресс-баром кредитов и загрузкой/маппингом транскрипта (US9 + US10).
10. `test/sprint2-catalog-prereqs.test.mjs`, `test/sprint2-transcript.test.mjs`, `test/sprint2-progress.test.mjs` — 3 набора QAT-тестов.

### Точечно дополняемые существующие файлы (минимальный безопасный diff):
1. `server/db.mjs` — **только** дописывание 2 таблиц транскриптов и однократного сида `prerequisites` в конец `initDb()` + поддержка в `memTables` / `handleMemQuery` (**0 изменений** в `realPool` и `pool.query`).
2. `server/repositories/prerequisite.repository.mjs` и `server/services/prerequisite.service.mjs` — удаление связей, алгоритм поиска циклов DFS (`Circular dependency detected`) и сборка графа `getPrerequisiteGraph` (US7).
3. `server/services/audit.service.mjs` — константы `COURSE_CREATED`, `COURSE_UPDATED`, `PREREQUISITE_SAVED`, `PREREQUISITE_DELETED`.
4. `server/controllers/admin.controller.mjs` и `server/routes/admin.routes.mjs` — подключение админских эндпоинтов `US6` и `US7`.
5. `server/controllers/schedule.controller.mjs`, `server/routes/schedule.routes.mjs`, `server/services/recommendation.service.mjs`, `server/services/plan.service.mjs`, `server/services/simulation.service.mjs`, `server/services/rag.service.mjs`, `server/services/academic-metrics.service.mjs` — подключение неразрушающего слияния `transcriptService.mergeTranscriptIntoCurriculum(...)` и маршрутов `/api/progress` и `/api/transcript/*`.
6. `web/src/api.js` — клиентские методы API для `US6`, `US7`, `US9`, `US10`.
7. `web/src/pages/AdminPage.jsx` — добавление кнопки вкладки `Courses & Prerequisites` и рендер `<AdminCoursesPrereqsTab />`.
8. `web/src/shared/ui/Navbar.jsx` и `web/src/App.jsx` — кнопка `My Progress` в шапке и маршруты `/progress` и `/transcript` внутри `<Routes>` (**0 изменений в Auth Gate!**).

### Замороженные файлы (`git diff` обязан быть 100% пустым):
- `session.middleware.mjs`, `auth.middleware.mjs`, `error.middleware.mjs`, `auth.controller.mjs`, `auth.routes.mjs`, `auth.service.mjs`, `session.repository.mjs`, `cache.repository.mjs`, `schedule.service.mjs`, `src/sdu/*`, `authStore.js`, `scheduleStore.js`, `Login.jsx`, `TwoFa.jsx`.

---

## 5. Финальный чек-лист готовности спринта (Definition of Done)

- [x] Этап 1: Таблицы `student_transcript_uploads` и `student_transcript_entries` + сид `prerequisites` добавлены в конец `initDb()` и поддержаны в `handleMemQuery`; созданы Zod-схемы `sprint2.schema.mjs`.
- [x] Этап 2 (US6): Реализованы `course-catalog.repository.mjs` и `course-catalog.service.mjs` (поиск, создание с проверкой `'Course code must be unique'`, обновление и инвалидация кэша).
- [x] Этап 3 (US7): Реализовано управление связями `prerequisite` / `corequisite`, DFS-детекция циклов `'Circular dependency detected'` и генерация графа зависимостей.
- [x] Этап 4 (US9): Реализован парсер PDF/XLSX/CSV транскриптов (`'Could not recognize the file'` для сканов без текста), маппинг с каталогом, ручной ввод, удаление и `mergeTranscriptIntoCurriculum`.
- [x] Этап 5 (US10 + API): Реализован `academic-progress.service.mjs` (взвешенный по ECTS кумулятивный и семестровый GPA, прогресс диплома), подключены все маршруты и синхронизация с AI/Eligibility/Roadmap/Reports.
- [x] Этап 6 (Admin UI US6 & US7): Создана вкладка `AdminCoursesPrereqsTab.jsx` с редактором курсов и интерактивной SVG-визуализацией графа пререквизитов.
- [x] Этап 7 (Student UI US9 & US10): Создана страница `ProgressPage.jsx` с SVG-графиком тренда GPA по семестрам, прогресс-баром кредитов и загрузкой/маппингом транскрипта; добавлена кнопка `My Progress` в `Navbar.jsx`.
- [x] Этап 8 (QA & Regression): Все 3 новых набора QAT-тестов + все 23 существующих набора (`npm test`) проходят на **100% PASS** (включая `USE_MEM_DB=1`), `npm run web:build` собирается без ошибок, `git diff` по всем защищённым файлам Session Management **пуст**.
