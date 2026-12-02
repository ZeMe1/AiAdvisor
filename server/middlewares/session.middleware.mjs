import { SduClient } from '../../src/sdu/client.js';
import { sessionRepository } from '../repositories/session.repository.mjs';
import {
  splitPersistedSduJar,
  buildPersistedSduJar,
  decryptSduCredentials,
  encryptSduCredentials,
} from '../utils/sdu-session-vault.mjs';

const COOKIE = 'zeme_session';
const COOKIE_MAX_AGE = 7 * 24 * 60 * 60; // 7 дней

export function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function setSessionCookie(res, sessionId) {
  const isProd = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;
  const secure = isProd ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${sessionId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE}${secure}`
  );
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

/**
 * Middleware загрузки и привязки сессии пользователя
 */
export async function sessionMiddleware(req, res, next) {
  try {
    const sessionId = parseCookies(req)[COOKIE];
    if (!sessionId) {
      req.client = null;
      req.session = null;
      return next();
    }

    const session = await sessionRepository.getSession(sessionId);
    if (!session) {
      req.client = null;
      req.session = null;
      return next();
    }

    const client = new SduClient();
    client.status = session.status;
    client.localUsername = session.username;
    client.localRole = session.role;
    client.userId = session.user_id;

    const { cookies, encryptedAuth, bridgeToken } = splitPersistedSduJar(session.sdu_jar);
    let currentEncryptedAuth = encryptedAuth;
    client.bridgeToken = bridgeToken || null;

    for (const [k, v] of Object.entries(cookies)) {
      client.jar.set(k, v);
    }

    // Автоматическое сохранение обновлений cookie-jar SDU в БД с сохранением зашифрованного __auth
    client.onJarChange = async (jar) => {
      await sessionRepository
        .updateSession(session.id, {
          sduJar: buildPersistedSduJar(jar, currentEncryptedAuth, client.bridgeToken),
        })
        .catch(console.error);
    };

    // Прозрачное переоткрытие SDU-сессии на текущем IP контейнера при истечении/сбросе PHPSESSID
    if (session.status === 'authed' && currentEncryptedAuth) {
      client.recoverSession = async (targetClient) => {
        const creds = decryptSduCredentials(currentEncryptedAuth);
        if (!creds || !creds.username || !creds.password || creds.canSilentRelogin === false) {
          return false;
        }

        const freshClient = new SduClient();
        const prevUname = targetClient.jar.get('uname');
        if (prevUname) freshClient.jar.set('uname', prevUname);

        const relogin = await freshClient.login(creds.username, creds.password);
        if (!relogin.ok) {
          return false;
        }

        if (relogin.needs2fa) {
          currentEncryptedAuth = encryptSduCredentials({
            username: creds.username,
            password: creds.password,
            canSilentRelogin: false,
          });
          await sessionRepository
            .updateSession(session.id, {
              sduJar: buildPersistedSduJar(targetClient.jar, currentEncryptedAuth),
            })
            .catch(console.error);
          return false;
        }

        targetClient.jar.clear();
        for (const [k, v] of freshClient.jar.entries()) {
          targetClient.jar.set(k, v);
        }
        targetClient.status = 'authed';

        await sessionRepository
          .updateSession(session.id, {
            sduJar: buildPersistedSduJar(targetClient.jar, currentEncryptedAuth),
          })
          .catch(console.error);

        return true;
      };
    }

    req.sessionId = session.id;
    req.session = session;
    req.client = client;
    next();
  } catch (err) {
    console.error('[session middleware]', err);
    next();
  }
}
