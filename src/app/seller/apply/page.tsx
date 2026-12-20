'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';

type Wilaya = { code: string; name: string; nameFr: string; nameAr: string };
type Municipality = { code: string; name: string; nameFr: string; nameAr: string };
type Application = {
  id: string;
  shopNameFr: string;
  shopNameAr: string | null;
  descriptionFr: string | null;
  descriptionAr: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  wilayaCode: string;
  municipalityCode: string;
};

const copy = {
  fr: {
    title: 'Devenir vendeur', intro: 'Présentez votre boutique. Notre équipe examinera votre demande avant son activation.',
    shopFr: 'Nom de la boutique (français)', shopAr: 'Nom de la boutique (arabe)',
    descFr: 'Description (français)', descAr: 'Description (arabe)',
    wilaya: 'Wilaya', municipality: 'Commune', choose: 'Sélectionner', submit: 'Envoyer la demande',
    loading: 'Chargement…', saving: 'Envoi…', pending: 'Votre demande est en cours d’examen.',
    approved: 'Votre boutique est approuvée.', rejected: 'Votre demande a été refusée. Vous pouvez la soumettre à nouveau.',
    suspended: 'Votre compte vendeur est suspendu. Contactez l’administration.',
    error: 'Une erreur est survenue. Vérifiez les informations et réessayez.',
    auth: 'Connectez-vous pour déposer une demande vendeur.', login: 'Connexion',
    back: 'Retour à l’accueil', required: 'Veuillez remplir les champs obligatoires.',
  },
  ar: {
    title: 'أصبح بائعاً', intro: 'قدّم معلومات متجرك. ستراجع الإدارة طلبك قبل تفعيله.',
    shopFr: 'اسم المتجر بالفرنسية', shopAr: 'اسم المتجر بالعربية',
    descFr: 'وصف المتجر بالفرنسية', descAr: 'وصف المتجر بالعربية',
    wilaya: 'الولاية', municipality: 'البلدية', choose: 'اختر', submit: 'إرسال الطلب',
    loading: 'جارٍ التحميل…', saving: 'جارٍ الإرسال…', pending: 'طلبك قيد المراجعة.',
    approved: 'تمت الموافقة على متجرك.', rejected: 'تم رفض الطلب. يمكنك إعادة تقديمه.',
    suspended: 'حساب البائع موقوف. يرجى التواصل مع الإدارة.',
    error: 'حدث خطأ. تحقق من المعلومات ثم أعد المحاولة.',
    auth: 'سجّل الدخول لتقديم طلب بائع.', login: 'تسجيل الدخول',
    back: 'العودة إلى الرئيسية', required: 'يرجى ملء الحقول المطلوبة.',
  },
};

export default function SellerApplicationPage() {
  const [locale, setLocale] = useState<'fr' | 'ar'>('fr');
  const t = copy[locale];
  const [wilayas, setWilayas] = useState<Wilaya[]>([]);
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [wilayaCode, setWilayaCode] = useState('');
  const [municipalityCode, setMunicipalityCode] = useState('');
  const [shopNameFr, setShopNameFr] = useState('');
  const [shopNameAr, setShopNameAr] = useState('');
  const [descriptionFr, setDescriptionFr] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [application, setApplication] = useState<Application | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [authenticated, setAuthenticated] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/wilayas?locale=fr', { cache: 'no-store' }).then(async (r) => {
        if (!r.ok) throw new Error('WILAYAS');
        return r.json();
      }),
      fetch('/api/seller/application', { cache: 'no-store' }).then(async (r) => {
        if (r.status === 401) return { unauthenticated: true };
        if (!r.ok) throw new Error('APPLICATION');
        return r.json();
      }),
    ]).then(([geo, app]) => {
      if (!active) return;
      setWilayas(geo.wilayas ?? []);
      if (app.unauthenticated) setAuthenticated(false);
      else if (app.application) {
        setApplication(app.application);
        setShopNameFr(app.application.shopNameFr ?? '');
        setShopNameAr(app.application.shopNameAr ?? '');
        setDescriptionFr(app.application.descriptionFr ?? '');
        setDescriptionAr(app.application.descriptionAr ?? '');
        setWilayaCode(app.application.wilayaCode ?? '');
        setMunicipalityCode(app.application.municipalityCode ?? '');
      }
    }).catch(() => {
      if (active) setError(t.error);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!wilayaCode) {
      setMunicipalities([]);
      setMunicipalityCode('');
      return;
    }
    let active = true;
    const url = '/api/municipalities?wilayaCode=' + encodeURIComponent(wilayaCode) + '&locale=fr';
    fetch(url).then(async (r) => {
      if (!r.ok) throw new Error('MUNICIPALITIES');
      return r.json();
    }).then((data) => {
      if (!active) return;
      setMunicipalities(data.municipalities ?? []);
      setMunicipalityCode((current) =>
        data.municipalities?.some((item: Municipality) => item.code === current) ? current : '',
      );
    }).catch(() => { if (active) setError(t.error); });
    return () => { active = false; };
  }, [wilayaCode]);

  const statusMessage = useMemo(() => {
    if (!application) return '';
    return application.status === 'PENDING' ? t.pending
      : application.status === 'APPROVED' ? t.approved
      : application.status === 'REJECTED' ? t.rejected : t.suspended;
  }, [application, locale]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!shopNameFr.trim() || !wilayaCode || !municipalityCode) {
      setError(t.required);
      return;
    }
    setSaving(true);
    try {
      const response = await fetch('/api/seller/application', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopNameFr, shopNameAr: shopNameAr.trim() || undefined,
          descriptionFr: descriptionFr.trim() || undefined,
          descriptionAr: descriptionAr.trim() || undefined,
          wilayaCode, municipalityCode,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 401) setAuthenticated(false);
        throw new Error(result.error || 'SUBMIT_FAILED');
      }
      setApplication(result.application);
    } catch {
      setError(t.error);
    } finally {
      setSaving(false);
    }
  }

  const nameOf = (item: Municipality) => locale === 'ar' ? item.nameAr : item.nameFr;

  return (
    <main className="container" dir={locale === 'ar' ? 'rtl' : 'ltr'} style={{ maxWidth: 760, paddingTop: 28, paddingBottom: 60 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 28 }}>
        <a href="/" className="gold" style={{ fontWeight: 800, letterSpacing: 1 }}>DZ LIVE MARKET</a>
        <button type="button" className="panel" onClick={() => setLocale(locale === 'fr' ? 'ar' : 'fr')} style={{ padding: '9px 14px' }}>
          {locale === 'fr' ? 'العربية' : 'Français'}
        </button>
      </header>
      <section className="panel" style={{ padding: 'clamp(20px,4vw,36px)' }}>
        <h1 style={{ marginTop: 0, fontSize: 30 }}>{t.title}</h1>
        <p className="muted" style={{ lineHeight: 1.8 }}>{t.intro}</p>
        {loading ? <p>{t.loading}</p> : !authenticated ? (
          <div><p>{t.auth}</p><a href="/login" className="gold">{t.login}</a></div>
        ) : application && application.status !== 'REJECTED' ? (
          <div className="panel" style={{ padding: 18, marginTop: 22 }}>
            <strong>{statusMessage}</strong>
            <p className="muted" style={{ marginBottom: 0 }}>{application.shopNameFr}</p>
          </div>
        ) : (
          <form onSubmit={submit} style={{ display: 'grid', gap: 16, marginTop: 24 }}>
            <label style={{ display: 'grid', gap: 7 }}>
              <span>{t.shopFr} *</span>
              <input required minLength={2} maxLength={120} value={shopNameFr} onChange={(e) => setShopNameFr(e.target.value)} />
            </label>
            <label style={{ display: 'grid', gap: 7 }}>
              <span>{t.shopAr}</span>
              <input maxLength={120} value={shopNameAr} onChange={(e) => setShopNameAr(e.target.value)} dir="rtl" />
            </label>
            <label style={{ display: 'grid', gap: 7 }}>
              <span>{t.descFr}</span>
              <textarea maxLength={3000} rows={3} value={descriptionFr} onChange={(e) => setDescriptionFr(e.target.value)} />
            </label>
            <label style={{ display: 'grid', gap: 7 }}>
              <span>{t.descAr}</span>
              <textarea maxLength={3000} rows={3} value={descriptionAr} onChange={(e) => setDescriptionAr(e.target.value)} dir="rtl" />
            </label>
            <label style={{ display: 'grid', gap: 7 }}>
              <span>{t.wilaya} *</span>
              <select required value={wilayaCode} onChange={(e) => setWilayaCode(e.target.value)}>
                <option value="">{t.choose}</option>
                {wilayas.map((item) => <option key={item.code} value={item.code}>{locale === 'ar' ? item.nameAr : item.nameFr}</option>)}
              </select>
            </label>
            <label style={{ display: 'grid', gap: 7 }}>
              <span>{t.municipality} *</span>
              <select required value={municipalityCode} onChange={(e) => setMunicipalityCode(e.target.value)} disabled={!wilayaCode}>
                <option value="">{t.choose}</option>
                {municipalities.map((item) => <option key={item.code} value={item.code}>{nameOf(item)}</option>)}
              </select>
            </label>
            {error && <p role="alert" style={{ color: '#ff8585', margin: 0 }}>{error}</p>}
            <button disabled={saving} type="submit" style={{ background: 'var(--gold)', color: '#171717', border: 0, borderRadius: 10, padding: '13px 18px', fontWeight: 800, cursor: saving ? 'wait' : 'pointer' }}>
              {saving ? t.saving : t.submit}
            </button>
          </form>
        )}
        {application?.status === 'REJECTED' && <p className="muted">{statusMessage}</p>}
      </section>
      <p style={{ marginTop: 20 }}><a href="/" className="muted">{t.back}</a></p>
    </main>
  );
}
