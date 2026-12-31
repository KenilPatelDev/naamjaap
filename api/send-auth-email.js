const admin = require('firebase-admin');
const nodemailer = require('nodemailer');

const RECENT_AUTH_WINDOW_SEC = 180;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 6;
const rateBuckets = new Map();

function isValidEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e || e.length > 254) return false;
  const parts = e.split('@');
  return parts.length === 2 && Boolean(parts[0]) && parts[1].includes('.');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function checkRateLimit(key) {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    rateBuckets.set(key, { start: now, count: 1 });
    return true;
  }
  if (entry.count >= RATE_MAX_ATTEMPTS) return false;
  entry.count += 1;
  return true;
}

function cleanEnv(val) {
  const s = String(val || '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

function normalizePrivateKey(raw) {
  let pk = cleanEnv(raw).replace(/\\\\n/g, '\n').replace(/\\n/g, '\n').replace(/\r\n/g, '\n');
  const m = pk.match(/-----BEGIN ([A-Z ]+)-----([\s\S]+?)-----END \1-----/);
  if (m) {
    const label = m[1];
    const b64 = m[2].replace(/\s+/g, '');
    const wrapped = (b64.match(/.{1,64}/g) || [b64]).join('\n');
    pk = `-----BEGIN ${label}-----\n${wrapped}\n-----END ${label}-----\n`;
  }
  return pk;
}

function parseServiceAccountRaw(rawJson) {
  try {
    return JSON.parse(rawJson);
  } catch (e1) {
    // Recover from escaped quotes (\"...\") or literal unescaped newlines inside JSON string values
    const candidates = [
      rawJson.replace(/\r?\n/g, '\\n'),
      rawJson.replace(/\\"/g, '"'),
      rawJson.replace(/\\"/g, '"').replace(/\r?\n/g, '\\n')
    ];
    for (const c of candidates) {
      try { return JSON.parse(c); } catch (e2) {}
    }
    // Regex fallback for the 3 required cert fields if pasted JSON had unescaped line breaks
    const projMatch = rawJson.match(/"project_id"\s*:\s*"([^"]+)"/);
    const emailMatch = rawJson.match(/"client_email"\s*:\s*"([^"]+)"/);
    const pkMatch = rawJson.match(/"private_key"\s*:\s*"([\s\S]*?-----END [A-Z ]+-----[\\rn\s]*)"/);
    if (projMatch && emailMatch && pkMatch) {
      return {
        project_id: projMatch[1],
        client_email: emailMatch[1],
        private_key: pkMatch[1]
      };
    }
    throw e1;
  }
}

let lastServiceAccountError = '';
function getServiceAccount() {
  lastServiceAccountError = '';
  const rawJson = cleanEnv(process.env.FIREBASE_SERVICE_ACCOUNT);
  if (rawJson) {
    try {
      const parsed = parseServiceAccountRaw(rawJson);
      if (parsed && parsed.private_key) parsed.private_key = normalizePrivateKey(parsed.private_key);
      return parsed;
    } catch (e) {
      lastServiceAccountError = `FIREBASE_SERVICE_ACCOUNT parse failed: ${String(e && e.message ? e.message : 'invalid JSON')}`.slice(0, 140);
      return null;
    }
  }
  const projectId = cleanEnv(process.env.FIREBASE_PROJECT_ID);
  const clientEmail = cleanEnv(process.env.FIREBASE_CLIENT_EMAIL);
  const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);
  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }
  return null;
}

function initAdmin() {
  if (admin.apps.length) return admin.app();
  const cred = getServiceAccount();
  if (!cred) return null;
  return admin.initializeApp({ credential: admin.credential.cert(cred) });
}

function hasMailTransport() {
  const resendKey = cleanEnv(process.env.RESEND_API_KEY);
  const emailFrom = cleanEnv(process.env.EMAIL_FROM || process.env.SMTP_USER);
  if (resendKey && emailFrom) return true;
  return Boolean(
    cleanEnv(process.env.SMTP_HOST) &&
    cleanEnv(process.env.SMTP_USER) &&
    cleanEnv(process.env.SMTP_PASS)
  );
}

function resolveAppBaseUrl(req) {
  const raw =
    cleanEnv(process.env.APP_URL) ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '') ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '') ||
    (req.headers.host ? `${req.headers['x-forwarded-proto'] || 'https'}://${req.headers.host}` : '');
  return String(raw || '').replace(/\/+$/, '');
}

function buildDirectAppLink(firebaseLink, appBaseUrl) {
  const parsed = new URL(firebaseLink);
  const mode = parsed.searchParams.get('mode') || '';
  const oobCode = parsed.searchParams.get('oobCode') || '';
  if (!mode || !oobCode) return firebaseLink;
  return `${appBaseUrl}/?mode=${encodeURIComponent(mode)}&oobCode=${encodeURIComponent(oobCode)}`;
}

function buildEmailMarkup({ subject, preheader, badge, title, bodyHtml, ctaLabel, actionUrl, noteText, appUrl }) {
  const safeUrl = escapeHtml(actionUrl);
  const safeApp = escapeHtml(appUrl);
  const safePreheader = escapeHtml(preheader);
  const safeSubject = escapeHtml(subject);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeSubject}</title>
</head>
<body style="margin:0;padding:0;background-color:#FFF8EE;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safePreheader}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#FFF8EE;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:520px;background-color:#FFFFFF;border:1px solid #F3DEC2;border-radius:18px;overflow:hidden;">
          <tr>
            <td align="center" style="background-color:#FFF3E0;padding:24px 24px 18px;border-bottom:1px solid #F3DEC2;">
              <div style="font-size:30px;line-height:1;color:#B85A00;margin-bottom:6px;">&#2384;</div>
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:15px;font-weight:700;letter-spacing:3.5px;color:#B85A00;text-transform:uppercase;">NAAM JAAP</div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 26px 22px;">
              <div style="margin-bottom:12px;">
                <span style="display:inline-block;padding:4px 11px;border-radius:999px;background-color:#FFF3E0;border:1px solid #F0CBA0;font-size:10px;font-weight:700;letter-spacing:1.4px;color:#B85A00;text-transform:uppercase;">${escapeHtml(badge)}</span>
              </div>
              <h2 style="margin:0 0 12px;font-family:Georgia,'Times New Roman',serif;font-size:21px;line-height:1.3;color:#23150A;font-weight:600;">${escapeHtml(title)}</h2>
              <p style="margin:0 0 10px;font-size:14px;line-height:1.6;color:#23150A;">Namaste,</p>
              <p style="margin:0 0 22px;font-size:14px;line-height:1.65;color:#6B5340;">${bodyHtml}</p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td align="center" style="padding:4px 0 20px;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#D94E00;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;padding:13px 28px;border-radius:12px;">${escapeHtml(ctaLabel)}</a>
                  </td>
                </tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:#FFFBF4;border:1px solid #F3DEC2;border-radius:12px;">
                <tr>
                  <td style="padding:12px 14px;">
                    <p style="margin:0 0 8px;font-size:12px;line-height:1.55;color:#6B5340;">${escapeHtml(noteText)}</p>
                    <p style="margin:0;font-size:11px;line-height:1.5;color:#6B5340;word-break:break-all;">
                      If the button doesn&#39;t work, paste this link into your browser:<br />
                      <a href="${safeUrl}" style="color:#B85A00;text-decoration:underline;">${safeUrl}</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:14px 24px 18px;border-top:1px solid #F3DEC2;">
              <p style="margin:0;font-size:11px;line-height:1.5;color:#6B5340;">Sent with devotion by <strong style="color:#23150A;">Naam Jaap</strong>${safeApp ? ` &middot; <a href="${safeApp}" style="color:#B85A00;text-decoration:none;">Open App</a>` : ''}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function deliverMail({ to, subject, text, html }) {
  const from = cleanEnv(process.env.EMAIL_FROM || process.env.SMTP_USER);
  if (!from) throw new Error('EMAIL_FROM environment variable is not set.');
  const replyTo = cleanEnv(process.env.EMAIL_REPLY_TO) || undefined;

  const resendKey = cleanEnv(process.env.RESEND_API_KEY);
  if (resendKey) {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from,
        to: [to],
        ...(replyTo ? { reply_to: replyTo } : {}),
        subject,
        text,
        html
      })
    });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      throw new Error(`Resend API error (${resp.status}): ${errBody}`);
    }
    return;
  }

  const port = Number(cleanEnv(process.env.SMTP_PORT) || 465);
  const transporter = nodemailer.createTransport({
    host: cleanEnv(process.env.SMTP_HOST),
    port,
    secure: port === 465,
    auth: {
      user: cleanEnv(process.env.SMTP_USER),
      pass: cleanEnv(process.env.SMTP_PASS)
    }
  });
  await transporter.sendMail({
    from,
    to,
    ...(replyTo ? { replyTo } : {}),
    subject,
    text,
    html
  });
}

async function verifyBearerToken(req) {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;
  return admin.auth().verifyIdToken(idToken, true);
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      let adminInitOk = false;
      let adminInitError = '';
      try {
        adminInitOk = Boolean(initAdmin());
        if (!adminInitOk && lastServiceAccountError) adminInitError = lastServiceAccountError;
      } catch (initErr) {
        adminInitError = String(initErr && initErr.message ? initErr.message : 'init failed').slice(0, 140);
      }
      const fromRaw = cleanEnv(process.env.EMAIL_FROM || process.env.SMTP_USER);
      const fromDomainMatch = fromRaw.match(/@([^>\s]+)/);
      const emailFromDomain = fromDomainMatch ? fromDomainMatch[1].toLowerCase() : '';
      const resendKey = cleanEnv(process.env.RESEND_API_KEY);
      let resendDomains = null;
      let resendCheckError = '';
      if (resendKey) {
        try {
          const r = await fetch('https://api.resend.com/domains', {
            headers: { Authorization: `Bearer ${resendKey}` }
          });
          const j = await r.json().catch(() => null);
          if (r.ok && j && Array.isArray(j.data)) {
            resendDomains = j.data.map(d => ({ name: d.name, status: d.status }));
          } else {
            resendCheckError = `HTTP ${r.status}: ${j && j.message ? j.message : 'could not list domains'}`.slice(0, 140);
          }
        } catch (e) {
          resendCheckError = String(e && e.message ? e.message : 'fetch failed').slice(0, 140);
        }
      }
      return res.status(200).json({
        ok: true,
        ready: adminInitOk && hasMailTransport(),
        firebaseAdmin: adminInitOk,
        hasServiceAccountJson: Boolean(cleanEnv(process.env.FIREBASE_SERVICE_ACCOUNT)),
        hasFirebaseIndividualVars: Boolean(cleanEnv(process.env.FIREBASE_PROJECT_ID) && cleanEnv(process.env.FIREBASE_CLIENT_EMAIL) && cleanEnv(process.env.FIREBASE_PRIVATE_KEY)),
        ...(adminInitError ? { adminInitError } : {}),
        resend: Boolean(resendKey),
        smtp: Boolean(cleanEnv(process.env.SMTP_HOST) && cleanEnv(process.env.SMTP_USER) && cleanEnv(process.env.SMTP_PASS)),
        hasSmtpHost: Boolean(cleanEnv(process.env.SMTP_HOST)),
        hasSmtpUser: Boolean(cleanEnv(process.env.SMTP_USER)),
        hasSmtpPass: Boolean(cleanEnv(process.env.SMTP_PASS)),
        hasEmailFrom: Boolean(fromRaw),
        ...(emailFromDomain ? { emailFromDomain } : {}),
        ...(resendDomains ? { resendDomains } : {}),
        ...(resendCheckError ? { resendCheckError } : {}),
        appUrl: resolveAppBaseUrl(req)
      });
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }

    if (!initAdmin() || !hasMailTransport()) {
      return res.status(501).json({
        ok: false,
        fallback: true,
        code: 'not_configured',
        error: 'Custom email server is not configured.'
      });
    }

    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    body = body && typeof body === 'object' ? body : {};

    const type = String(body.type || '');
    const appBaseUrl = resolveAppBaseUrl(req);
    const ip = String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();

    if (type === 'verifyEmail') {
      const decoded = await verifyBearerToken(req);
      if (!decoded || !decoded.email) {
        return res.status(401).json({ ok: false, code: 'auth/requires-recent-login', error: 'Sign in required.' });
      }
      if (!checkRateLimit(`verify:${decoded.uid}`)) {
        return res.status(429).json({ ok: false, code: 'auth/too-many-requests', error: 'Too many requests.' });
      }
      if (decoded.email_verified) {
        return res.status(400).json({ ok: false, code: 'auth/already-verified', error: 'Email already verified.' });
      }
      const fbLink = await admin.auth().generateEmailVerificationLink(decoded.email, { url: appBaseUrl });
      const actionUrl = buildDirectAppLink(fbLink, appBaseUrl);
      const subject = 'Verify your email for Naam Jaap';
      const html = buildEmailMarkup({
        subject,
        preheader: 'Confirm your email address to sync your Jaap history across devices.',
        badge: 'VERIFY EMAIL',
        title: 'Verify Your Email',
        bodyHtml: `Thank you for creating your Naam Jaap account for <strong>${escapeHtml(decoded.email)}</strong>. Click below to confirm your email and enable cloud sync across all your devices.`,
        ctaLabel: 'Verify Email Address',
        actionUrl,
        noteText: 'If you did not create a Naam Jaap account, you can safely ignore this email.',
        appUrl: appBaseUrl
      });
      await deliverMail({
        to: decoded.email,
        subject,
        text: `Namaste,\n\nVerify your Naam Jaap email (${decoded.email}) by opening:\n${actionUrl}\n`,
        html
      });
      return res.status(200).json({ ok: true, sent: true });
    }

    if (type === 'resetPassword') {
      const email = String(body.email || '').trim();
      if (!isValidEmail(email)) {
        return res.status(400).json({ ok: false, code: 'auth/invalid-email', error: 'Invalid email address.' });
      }
      if (!checkRateLimit(`reset:${ip}:${email.toLowerCase()}`)) {
        return res.status(429).json({ ok: false, code: 'auth/too-many-requests', error: 'Too many requests.' });
      }
      try {
        await admin.auth().getUserByEmail(email);
      } catch (err) {
        if (err && err.code === 'auth/user-not-found') {
          return res.status(200).json({ ok: true, sent: true });
        }
        throw err;
      }
      const fbLink = await admin.auth().generatePasswordResetLink(email, { url: appBaseUrl });
      const actionUrl = buildDirectAppLink(fbLink, appBaseUrl);
      const subject = 'Reset your Naam Jaap password';
      const html = buildEmailMarkup({
        subject,
        preheader: 'Use this link to set a new password for your Naam Jaap account.',
        badge: 'PASSWORD RESET',
        title: 'Reset Your Password',
        bodyHtml: `We received a password reset request for your Naam Jaap account (<strong>${escapeHtml(email)}</strong>). Click below to choose a new password.`,
        ctaLabel: 'Set New Password',
        actionUrl,
        noteText: 'If you did not ask to reset your password, no changes were made and you can safely ignore this message.',
        appUrl: appBaseUrl
      });
      await deliverMail({
        to: email,
        subject,
        text: `Namaste,\n\nReset your Naam Jaap password (${email}) by opening:\n${actionUrl}\n`,
        html
      });
      return res.status(200).json({ ok: true, sent: true });
    }

    if (type === 'verifyAndChangeEmail') {
      const decoded = await verifyBearerToken(req);
      if (!decoded || !decoded.email) {
        return res.status(401).json({ ok: false, code: 'auth/requires-recent-login', error: 'Sign in required.' });
      }
      const nowSec = Math.floor(Date.now() / 1000);
      if (!decoded.auth_time || (nowSec - decoded.auth_time) > RECENT_AUTH_WINDOW_SEC) {
        return res.status(401).json({ ok: false, code: 'auth/requires-recent-login', error: 'Please verify your password again.' });
      }
      const newEmail = String(body.newEmail || '').trim();
      if (!isValidEmail(newEmail)) {
        return res.status(400).json({ ok: false, code: 'auth/invalid-email', error: 'Enter a valid email address.' });
      }
      if (newEmail.toLowerCase() === decoded.email.toLowerCase()) {
        return res.status(400).json({ ok: false, code: 'auth/invalid-email', error: 'New email must differ from current email.' });
      }
      if (!checkRateLimit(`change:${decoded.uid}`)) {
        return res.status(429).json({ ok: false, code: 'auth/too-many-requests', error: 'Too many requests.' });
      }
      let existingUser = null;
      try {
        existingUser = await admin.auth().getUserByEmail(newEmail);
      } catch (err) {
        if (!err || err.code !== 'auth/user-not-found') throw err;
      }
      if (existingUser) {
        return res.status(409).json({ ok: false, code: 'auth/email-already-in-use', error: 'That email is already in use.' });
      }
      const fbLink = await admin.auth().generateVerifyAndChangeEmailLink(decoded.email, newEmail, { url: appBaseUrl });
      const actionUrl = buildDirectAppLink(fbLink, appBaseUrl);
      const subject = 'Confirm your new Naam Jaap email';
      const html = buildEmailMarkup({
        subject,
        preheader: 'Confirm switching your Naam Jaap sign-in email to this address.',
        badge: 'UPDATE EMAIL',
        title: 'Confirm Email Change',
        bodyHtml: `You requested to update your Naam Jaap sign-in email from <strong>${escapeHtml(decoded.email)}</strong> to <strong>${escapeHtml(newEmail)}</strong>. Click below to confirm this new address.`,
        ctaLabel: 'Confirm New Email',
        actionUrl,
        noteText: 'Your current email stays active until you click the button above. If you did not request this update, do not click the link.',
        appUrl: appBaseUrl
      });
      await deliverMail({
        to: newEmail,
        subject,
        text: `Namaste,\n\nConfirm updating your Naam Jaap email to ${newEmail} by opening:\n${actionUrl}\n`,
        html
      });
      return res.status(200).json({ ok: true, sent: true });
    }

    return res.status(400).json({ ok: false, code: 'invalid_type', error: 'Unsupported email type.' });
  } catch (err) {
    console.error('send-auth-email error:', err && err.code ? err.code : err);
    return res.status(500).json({
      ok: false,
      code: (err && err.code) || 'internal_error',
      error: String(err && err.message ? err.message : 'Could not send email.').slice(0, 220)
    });
  }
};
