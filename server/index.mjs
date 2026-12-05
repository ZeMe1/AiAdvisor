/**
 * AI-Powered Academic Advisor (AiAdvisor) — SDU academic advising & schedule platform.
 * Clean layered Express 5 REST API + static frontend serving.
 */

import path from 'node:path';
import express from 'express';
import { initDb } from './db.mjs';
import { sessionMiddleware } from './middlewares/session.middleware.mjs';
import { securityHeadersMiddleware } from './middlewares/security.middleware.mjs';
import { errorHandler } from './middlewares/error.middleware.mjs';

import authRoutes from './routes/auth.routes.mjs';
import demoRoutes from './routes/demo.routes.mjs';
import scheduleRoutes from './routes/schedule.routes.mjs';
import userRoutes from './routes/user.routes.mjs';
import adminRoutes from './routes/admin.routes.mjs';
import chatRoutes from './routes/chat.routes.mjs';
import messagesRoutes from './routes/messages.routes.mjs';
import { assistantLogsService } from './services/assistant-logs.service.mjs';
import { systemHealthService } from './services/system-health.service.mjs';

// Инициализация структуры БД + очистка логов старше 1 академического года (US25)
initDb()
  .then(() => assistantLogsService.purgeExpiredLogs().catch(() => {}))
  .catch(console.error);

if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  const retentionTimer = setInterval(() => {
    assistantLogsService.purgeExpiredLogs().catch(() => {});
  }, 24 * 60 * 60 * 1000);
  retentionTimer.unref?.();
}

const PORT = Number(process.env.PORT || 3001);
const DEMO = process.env.DEMO === '1';

const app = express();
app.disable('x-powered-by');

// ------------------------------------------------- Базовые middleware
app.use(securityHeadersMiddleware);
app.use(express.json({ limit: '2mb' }));
app.use(sessionMiddleware);

// ------------------------------------------------- API Маршруты
app.get('/api/health', async (_req, res, next) => {
  try {
    const health = await systemHealthService.getPublicHealth();
    res.status(health.status === 'ok' ? 200 : 503).json(health);
  } catch (err) {
    next(err);
  }
});
app.use('/api/auth', authRoutes);
app.use('/api/demo', demoRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', scheduleRoutes);
app.use('/api', userRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/messages', messagesRoutes);

// ------------------------------------------------- Статика фронтенда
const webDist = path.resolve('web/dist');
app.use(express.static(webDist));
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(webDist, 'index.html'));
});

// ------------------------------------------------- Централизованный обработчик ошибок
app.use(errorHandler);

if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`AiAdvisor server: http://localhost:${PORT} (${DEMO ? 'DEMO' : 'live: my.sdu.edu.kz'})`);
  });
}

export { app };
