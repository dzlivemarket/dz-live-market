import nodemailer from 'nodemailer';

type AuthEmailKind = 'verification' | 'password-reset';

function getTransport() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const password = process.env.SMTP_PASSWORD;
  const from = process.env.SMTP_FROM?.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true';

  if (!host || !user || !password || !from || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('EMAIL_DELIVERY_NOT_CONFIGURED');
  }

  return { transport: nodemailer.createTransport({ host, port, secure, auth: { user, pass: password } }), from };
}

export async function sendAuthEmail(input: {
  to: string;
  token: string;
  kind: AuthEmailKind;
  locale: 'fr' | 'ar';
}) {
  const { transport, from } = getTransport();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '');
  if (!appUrl || !/^https?:\/\//i.test(appUrl)) throw new Error('APP_URL_NOT_CONFIGURED');

  const verification = input.kind === 'verification';
  const url = `${appUrl}/${verification ? 'verify-email' : 'reset-password'}?token=${encodeURIComponent(input.token)}`;
  const subject = input.locale === 'ar'
    ? (verification ? 'تأكيد بريدك الإلكتروني - DZ LIVE MARKET' : 'إعادة تعيين كلمة المرور - DZ LIVE MARKET')
    : (verification ? 'Confirmez votre adresse e-mail - DZ LIVE MARKET' : 'Réinitialisation du mot de passe - DZ LIVE MARKET');
  const action = input.locale === 'ar'
    ? (verification ? 'تأكيد البريد الإلكتروني' : 'إعادة تعيين كلمة المرور')
    : (verification ? 'Confirmer mon adresse e-mail' : 'Réinitialiser mon mot de passe');
  const intro = input.locale === 'ar'
    ? (verification ? 'استخدم الرابط التالي لتأكيد بريدك الإلكتروني.' : 'استخدم الرابط التالي لاختيار كلمة مرور جديدة.')
    : (verification ? 'Utilisez le lien suivant pour confirmer votre adresse e-mail.' : 'Utilisez le lien suivant pour choisir un nouveau mot de passe.');
  const expiry = input.locale === 'ar'
    ? (verification ? 'تنتهي صلاحية الرابط خلال 24 ساعة.' : 'تنتهي صلاحية الرابط خلال ساعة واحدة.')
    : (verification ? 'Ce lien expire dans 24 heures.' : 'Ce lien expire dans une heure.');

  await transport.sendMail({
    from,
    to: input.to,
    subject,
    text: `${intro}\n\n${action}: ${url}\n\n${expiry}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.`,
    html: `<!doctype html><html><body style="font-family:Arial,sans-serif;line-height:1.7"><h2>DZ LIVE MARKET</h2><p>${intro}</p><p><a href="${url}" style="display:inline-block;padding:12px 20px;background:#d99a00;color:#111;text-decoration:none;border-radius:8px">${action}</a></p><p>${expiry}</p><small>Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</small></body></html>`,
  });
}
