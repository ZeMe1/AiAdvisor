import { authService } from '../services/auth.service.mjs';
import { setSessionCookie, clearSessionCookie } from '../middlewares/session.middleware.mjs';
import { splitPersistedSduJar } from '../utils/sdu-session-vault.mjs';

export class AuthController {
  async login(req, res) {
    const { username, password, bridgePayload, bridgeSignature } = req.body;
    const result = await authService.login(username, password, { bridgePayload, bridgeSignature });
    setSessionCookie(res, result.sessionId);
    res.json({ status: result.status, role: result.role });
  }

  async twoFa(req, res) {
    const { code, bridgePayload, bridgeSignature } = req.body;
    const result = await authService.submit2fa(req.client, req.sessionId, code, req.session, {
      bridgePayload,
      bridgeSignature,
    });
    res.json(result);
  }

  async bridgeToken(req, res) {
    if (!req.session || req.session.status !== 'pending_2fa') {
      return res.json({ bridgeToken: null });
    }
    const { bridgeToken } = splitPersistedSduJar(req.session.sdu_jar);
    res.json({ bridgeToken: bridgeToken || null });
  }

  async logout(req, res) {
    await authService.logout(req.client, req.sessionId);
    clearSessionCookie(res);
    res.json({ status: 'ok' });
  }
}

export const authController = new AuthController();
