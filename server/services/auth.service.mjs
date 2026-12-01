import { SduClient } from '../../src/sdu/client.js';
import { userRepository } from '../repositories/user.repository.mjs';
import { sessionRepository } from '../repositories/session.repository.mjs';
import { scheduleService } from './schedule.service.mjs';
import { HttpError } from '../errors/http-error.mjs';
import {
  encryptSduCredentials,
  decryptSduCredentials,
  splitPersistedSduJar,
  buildPersistedSduJar,
} from '../utils/sdu-session-vault.mjs';

export class AuthService {
  async login(username, password) {
    const cleanUser = String(username);
    const cleanPass = String(password);

    const client = new SduClient();
    const r = await client.login(cleanUser, cleanPass);
    if (!r.ok) {
      throw HttpError.unauthorized('Invalid username or password');
    }

    let user = await userRepository.findByUsername(cleanUser);
    if (!user) {
      user = await userRepository.findOrCreateUser(cleanUser);
    } else if (user.is_blocked) {
      throw HttpError.forbidden('Your account has been blocked');
    }

    const encryptedAuth = encryptSduCredentials({
      username: user.username,
      password: cleanPass,
      canSilentRelogin: !r.needs2fa,
    });

    const sessionStatus = r.needs2fa ? 'pending_2fa' : 'authed';
    const sessionId = await sessionRepository.createSession({
      userId: user.id,
      username: user.username,
      role: user.role,
      status: sessionStatus,
      sduJar: buildPersistedSduJar(client.jar, encryptedAuth),
    });

    // Pre-warm student, curriculum, and selectable course caches immediately on this container IP
    if (!r.needs2fa) {
      client.localUsername = user.username;
      client.localRole = user.role;
      client.userId = user.id;
      await scheduleService.warmSessionOnLogin(client).catch((err) => {
        console.warn(`[auth.login] Initial cache warm skipped for ${user.username}:`, err.message);
      });
    }

    return {
      sessionId,
      status: r.needs2fa ? '2fa_required' : 'ok',
      role: user.role,
    };
  }

  async submit2fa(client, sessionId, code, existingSession = null) {
    if (!client || client.status !== 'pending_2fa' || !sessionId) {
      throw HttpError.badRequest('2FA verification is not pending');
    }

    const r = await client.submit2fa(String(code));
    if (!r.ok) {
      throw HttpError.unauthorized(
        'Invalid or expired verification code. Please sign out and log in again to receive a new code.'
      );
    }

    const { encryptedAuth: prevAuth } = splitPersistedSduJar(existingSession?.sdu_jar);
    let nextEncryptedAuth = prevAuth;
    if (prevAuth && client.jar.has('uname')) {
      const creds = decryptSduCredentials(prevAuth);
      if (creds) {
        nextEncryptedAuth = encryptSduCredentials({
          username: creds.username,
          password: creds.password,
          canSilentRelogin: true,
        });
      }
    }

    await sessionRepository.updateSession(sessionId, {
      status: 'authed',
      sduJar: buildPersistedSduJar(client.jar, nextEncryptedAuth),
    });

    await scheduleService.warmSessionOnLogin(client).catch((err) => {
      console.warn(`[auth.2fa] Initial cache warm skipped for ${client.localUsername}:`, err.message);
    });

    return { status: 'ok' };
  }

  async logout(client, sessionId) {
    if (client) {
      await client.logout().catch(() => {});
    }
    if (sessionId) {
      await sessionRepository.deleteSession(sessionId).catch(() => {});
    }
    return { status: 'ok' };
  }
}

export const authService = new AuthService();
