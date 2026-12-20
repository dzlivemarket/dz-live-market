export const MARKET = {
  countryCode: 'DZ',
  currency: 'DZD',
  currencyDisplay: 'DA',
  timeZone: 'Africa/Algiers',
  defaultLocale: 'fr',
  supportedLocales: ['fr', 'ar'] as const,
  wilayaCount: 69,
} as const;

export type AppLocale = (typeof MARKET.supportedLocales)[number];

export function isAppLocale(value: string): value is AppLocale {
  return (MARKET.supportedLocales as readonly string[]).includes(value);
}

export function localeDirection(locale: AppLocale): 'ltr' | 'rtl' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

export function formatDZD(amount: number, locale: AppLocale = MARKET.defaultLocale): string {
  if (!Number.isFinite(amount)) throw new TypeError('Amount must be a finite number');
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-DZ' : 'fr-DZ', {
    style: 'currency',
    currency: MARKET.currency,
    maximumFractionDigits: 2,
  }).format(amount);
}
