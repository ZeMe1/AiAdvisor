import { Router } from 'express';
import { z } from 'zod';
import { authRateLimit } from '../middlewares/rate-limit.middleware.mjs';
import { validateBody } from '../middlewares/validate.mjs';
import { setSessionCookie } from '../middlewares/session.middleware.mjs';
import { asyncHandler } from '../middlewares/error.middleware.mjs';
import { demoAccountsService } from '../services/demo-accounts.service.mjs';

const demoLoginSchema = z.object({
  role: z.enum(['Student', 'Advisor', 'Administrator'], {
    errorMap: () => ({ message: 'Invalid demo role. Allowed: Student, Advisor, Administrator' }),
  }),
});

const router = Router();

router.use(authRateLimit);

router.post(
  '/login',
  validateBody(demoLoginSchema),
  asyncHandler(async (req, res) => {
    const { role } = req.body;
    const result = await demoAccountsService.loginAsDemoRole(role, req);
    setSessionCookie(res, result.sessionId);
    res.json({
      status: result.status,
      username: result.username,
      displayName: result.displayName,
      role: result.role,
    });
  })
);

export default router;
