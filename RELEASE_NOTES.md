# AI-Powered Academic Advisor (AiAdvisor) — Official Release Notes (v1.7.0)

**Release Version:** `1.7.0` (Production Release — Sprints 1–7, US1–US35)  
**Target Institution:** SDU University  
**Release Date:** December 2026  
**Architecture:** Express 5 API + PostgreSQL (Neon) + React 19 / Vite 7 / Zustand 5 on Vercel Serverless

---

## 1. What's New in v1.7.0 (Sprint 7 — US31 to US35)

### Platform Adoption & Usage Analytics (US31)
- Added the **Analytics** tab in the Administrator Control Panel (`/admin`).
- **Unique Active User Tracking:** Daily Active Users (`DAU`) and Monthly Active Users (`MAU`) are aggregated using strict per-day user deduplication (`Set`-based) so students are never double-counted across multiple sessions or actions.
- **Cohort & Engagement Metrics:** Displays new user registrations, multi-day cohort retention rate (`%`), AI recommendation & saved study plan volume, AI Academic Assistant conversations, and direct/group advisor chat volume.
- **Top-10 Popular Courses:** Ranks highest-demand courses across saved study plans, SDU registrations, positive course feedback, and section views.
- **Dynamic Scoping:** Every chart and KPI recalculates instantaneously when filtered by **Reporting Period** (`7d`, `14d`, `30d`, `90d`, `semester`), **Academic Program**, or **Student Group** (e.g., `CS-23-1`).

### Official Deanery Group Progress Reports — CSV & PDF (US32)
- Added the **Reports & Audit** tab in the Administrator Control Panel for exporting per-group academic progress summaries.
- Supports **UTF-8 CSV** (Excel-ready with BOM and formula-injection neutralization) and **multi-page PDF 1.4** documents with the official **SDU University** header banner, generation timestamp, group advisor metadata, and student table (`GPA`, `Completed ECTS`, `Semester Load ECTS`).
- **Strict Deanery Whitelist:** Exports project strictly approved academic fields — private student-advisor and AI chat messages are completely excluded by design.

### Centralized Administrative & Security Audit Trail (US33)
- Introduced an immutable `audit_logs` subsystem recording critical administrative mutations (role assignments, account blocks/unblocks, group & enrollment updates, curriculum imports/publishing, AI policy changes), deanery report exports, and blocked unauthorized access attempts.
- Administrators can filter audit records by event category, `SUCCESS` / `DENIED` status, actor username, and date range.

### Security Hardening & Data Privacy (US34)
- **Brute-Force Protection:** Authentication endpoints enforce a strict **10 requests/minute per IP** rate limit (`HTTP 429` with `Retry-After` header).
- **OWASP Top-10 HTTP Hardening:** Enforces `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security` (in production), and disables `X-Powered-By`.
- **Chat Privacy & Audit Enforcement:** Cross-group and cross-student chat/presence requests are rejected with `HTTP 403` and automatically logged as `UNAUTHORIZED_CHAT_ACCESS` (`DENIED`) in `audit_logs`.
- **Data Retention Controls:** Automated 365-day log retention policy and expired SDU cache cleanup (`POST /api/admin/system/retention-cleanup`).

### Production Health Diagnostics & Release Verification (US35)
- Added `GET /api/health` providing real-time service status, version (`1.7.0`), uptime, and database connectivity latency for production monitoring and post-deployment smoke checks.
- Verified full end-to-end regression suite across **US1–US35** while preserving zero-regression Dual-Session resilience (local HttpOnly session + SDU `PHPSESSID` Stale-While-Revalidate caching).

---

## 2. Summary of Previous Releases (Sprints 1–6)

- **Sprint 6 (v1.6.0 — US26–US30):** Direct 1-to-1 Student ↔ Group Advisor plain-text chat, Advisor Inbox with unread sorting and read-only student academic snapshots, Group Broadcast Announcements with delivery/read counters, In-App notification badges/toasts, and live Advisor Online/Away/Offline status + Office Hours.
- **Sprint 5 (v1.5.0 — US21–US25):** Conversational AI Academic Assistant grounded on student transcript & SDU catalog (RAG), one-click actionable course plan cards inside chat, configurable academic guardrails & PII redaction, and anonymized Admin ML Review Queue.
- **Sprint 4 (v1.4.0 — US16–US20):** Personalized GPA- & interest-aware course recommendations, automated optimal semester study plan generator, non-persistent What-If graduation simulator with overload risk warnings, student course feedback, and configurable ECTS/weight policies.
- **Sprints 1–3 (v1.0–v1.3 — US1–US15):** SDU Portal (`my.sdu.edu.kz`) authentication with 2FA, local-first + PostgreSQL Stale-While-Revalidate caching, weekly schedule builder with conflict detection, role-based Admin Panel, prerequisite eligibility engine, student groups & advisor assignments, XLSX/CSV curriculum import, and multi-curriculum semester Roadmap.

---

## 3. Production Deployment & Rollback Checklist

### Post-Deployment Smoke Test Checklist
1. `GET /api/health` returns `HTTP 200` with `{ "status": "ok", "database": "connected", "version": "1.7.0" }`.
2. Response headers include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Content-Security-Policy`.
3. Student login (`POST /api/auth/login` + 2FA if prompted) loads `/api/me`, Curriculum, Roadmap, Recommendations, AI Assistant, and Messages without session loss on page refresh (`F5`).
4. Administrator opens `/admin` → **Analytics** (`14d` chart & group filter) and **Reports & Audit** (`Export CSV` / `Export PDF` + new `REPORT_EXPORT_*` entry visible in Audit Trail).

### Rollback Plan
1. **Instant Zero-Downtime Rollback (Vercel):** Open Vercel Project Dashboard → **Deployments** → select the previous verified production deployment → click **Promote to Production** (completes in `< 10 seconds`; all Sprint 7 database tables are additive `CREATE TABLE IF NOT EXISTS` and 100% backward-compatible with prior releases).
2. **Git Rollback:** Run `git revert HEAD && git push origin master` to trigger an automatic clean redeploy on Vercel.
