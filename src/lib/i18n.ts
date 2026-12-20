import type { AppLocale } from './market';

export const messages = {
  fr: {
    brand: 'DZ LIVE MARKET',
    tagline: 'Le commerce algérien en direct',
    discover: 'Découvrez les produits. Vivez le direct. Achetez en confiance.',
    categories: 'Explorer les catégories',
    liveNow: 'Ventes en direct',
    becomeSeller: 'Vous êtes vendeur en Algérie ?',
    openShop: 'Ouvrir ma boutique',
    signIn: 'Connexion',
    demoNotice: 'Démonstration — les diffusions affichées ne sont pas des flux réels.',
  },
  ar: {
    brand: 'DZ LIVE MARKET',
    tagline: 'التجارة الجزائرية مباشرة',
    discover: 'اكتشف المنتجات. عِش البث المباشر. تسوّق بثقة.',
    categories: 'استكشف الفئات',
    liveNow: 'البثوث المباشرة',
    becomeSeller: 'هل أنت بائع في الجزائر؟',
    openShop: 'افتح متجرك',
    signIn: 'تسجيل الدخول',
    demoNotice: 'عرض تجريبي — البثوث المعروضة ليست بثوثاً حقيقية.',
  },
} satisfies Record<AppLocale, Record<string, string>>;

export function getMessages(locale: AppLocale) {
  return messages[locale];
}
