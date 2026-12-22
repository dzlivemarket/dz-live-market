# Architecture & règles métier — DZ LIVE MARKET

## Périmètre produit

- Marché réservé à l'Algérie (`DZ`).
- Devise unique : DZD. Les prix et frais sont stockés en montants décimaux, et le serveur recalcule les totaux.
- Langues : français (`fr`) et arabe (`ar`). La langue initiale est le français.
- Fuseau horaire métier : `Africa/Algiers`.
- Référentiel territorial livré : 69 wilayas et 1 541 communes. Les codes territoriaux doivent rester cohérents entre vendeurs, adresses et tarifs de livraison.
- Un panier peut contenir des articles de plusieurs vendeurs ; le checkout crée une commande distincte par vendeur.
- Le paiement actuellement modélisé est le paiement à la livraison (`CASH_ON_DELIVERY`). Ce choix technique ne remplace pas la validation des politiques commerciales et logistiques.

## Rôles et autorisations

- `CUSTOMER` : gérer ses adresses, acheter, consulter ses commandes, publier des avis et suivre des vendeurs.
- `SELLER` : gérer sa boutique, ses produits et ses stocks, créer des directs et traiter uniquement les commandes qui lui appartiennent. Les actions commerciales sont conditionnées à l'approbation du vendeur.
- `MODERATOR` : examiner les signalements de chat et modérer les messages.
- `ADMIN` : gérer les utilisateurs, vendeurs, produits, catégories, commandes, paramètres et tarifs de livraison.

L'inscription publique crée exclusivement un compte `CUSTOMER`. La promotion initiale en administrateur se fait via le script CLI protégé `npm run admin:bootstrap`, jamais par une route publique.

## Architecture technique

- Next.js App Router, React 19 et TypeScript.
- Prisma ORM 7.6 et PostgreSQL.
- Prisma CLI configuré dans `prisma.config.ts`; le client est généré dans `src/generated/prisma`.
- Connexion PostgreSQL via `@prisma/adapter-pg`.
- Authentification par JWT signé avec `jose`, conservé dans un cookie `httpOnly`, `sameSite=lax`, et `secure` en production. Chaque jeton porte un identifiant `jti` associé à une session PostgreSQL ; chaque requête vérifie que la session existe, n'est pas révoquée et n'a pas expiré. La déconnexion révoque la session côté serveur, y compris pour les copies du cookie. Les comptes doivent confirmer leur adresse e-mail avant toute authentification ; les liens de confirmation et de réinitialisation sont aléatoires, stockés sous forme de hachage SHA-256 et à usage unique. La réinitialisation du mot de passe révoque toutes les sessions de l'utilisateur. Les mots de passe sont hachés avec bcrypt.
- Validation des entrées API avec Zod.
- En-têtes navigateur de base : protection contre le MIME sniffing, l'intégration en iframe, politique de référent et permissions caméra/microphone limitées à l'origine.
- Les opérations administratives et de modération écrivent un événement dans `AuditLog` au sein de la transaction métier ; l'API `GET /api/admin/audit-logs` est réservée aux administrateurs.
- Live vidéo et transport temps réel via LiveKit ; les secrets LiveKit restent côté serveur.

## Règles de commande et de stock

1. Le serveur vérifie l'identité du client, la propriété de l'adresse et l'état actif des vendeurs et produits.
2. Le serveur relit les prix et stocks depuis PostgreSQL ; les montants envoyés par le navigateur ne sont pas des sources de vérité.
3. Le serveur calcule les sous-totaux, frais de livraison et totaux en DZD.
4. Le checkout utilise une transaction PostgreSQL avec isolation sérialisable, réserve le stock et crée une commande par vendeur.
5. L'en-tête `Idempotency-Key` protège les nouvelles tentatives contre la duplication ; une même clé ne peut pas être réutilisée avec un contenu différent.
6. Les transitions de statut sont contrôlées côté serveur. Les opérations administratives d'annulation/restauration de stock doivent rester transactionnelles.

## Directs et chat

- Seuls les vendeurs approuvés peuvent créer et gérer leurs directs.
- Les jetons LiveKit sont générés côté serveur avec une durée limitée ; les droits de publication sont réservés au propriétaire du direct.
- Les messages du direct sont persistés dans PostgreSQL et l'API applique une limite d'envoi par utilisateur et par direct.
- La messagerie privée est liée aux commandes : l'accès à une conversation est contrôlé par l'appartenance à la commande et les messages sont persistés côté serveur.
- Les signalements sont uniques par message et reporter ; la modération permet l'examen, le masquage et la clôture.
- Le webhook LiveKit doit être configuré sur `/api/webhooks/livekit` avec la signature vérifiée côté serveur.
- La fin d'un direct place la suppression de la salle LiveKit dans une file PostgreSQL persistante ; une tentative immédiate est faite, puis les échecs sont réessayés avec un délai exponentiel par `/api/internal/maintenance/livekit`.
- Le worker de maintenance exige `Authorization: Bearer <CRON_SECRET>`, traite au plus 25 salles par exécution, récupère les baux de traitement périmés et supprime les reçus webhook traités après 30 jours. Le dépôt inclut un workflow GitHub Actions planifié toutes les 15 minutes ; il ne lance l'appel que lorsque les secrets `PRODUCTION_APP_URL` et `CRON_SECRET` sont configurés. Ce workflow ne remplace pas la supervision du service ni la vérification de son exécution en production.

## Données et déploiement

- Les données de production ne sont pas incluses dans le dépôt.
- Le schéma est actuellement synchronisé avec `prisma db push`. Aucun historique de migrations Prisma n'est encore livré ; une stratégie de migrations versionnées et une procédure de sauvegarde/restauration sont requises avant production.
- La configuration de production doit fournir au minimum `DATABASE_URL`, un `SESSION_SECRET` aléatoire d'au moins 32 caractères et un `CRON_SECRET` robuste pour le worker de maintenance. Le courrier transactionnel exige `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` et `NEXT_PUBLIC_APP_URL`. Les variables LiveKit sont requises pour valider le média réel.
- Ne jamais committer les secrets, jetons, mots de passe ou fichiers `.env`.

## Travaux requis avant ouverture publique

- Login, inscription, renvoi de vérification et demande de réinitialisation appliquent une limite persistante par e-mail haché (8 tentatives par fenêtre de 15 minutes). Une limite IP partagée (40 requêtes par fenêtre de 15 minutes) est également disponible pour les routes d'authentification sensibles, y compris la vérification d'e-mail et la réinitialisation du mot de passe. Elle reste désactivée par défaut : l'opérateur doit activer `AUTH_RATE_LIMIT_TRUST_PROXY=true` et choisir `AUTH_RATE_LIMIT_IP_HEADER=cf-connecting-ip` ou `x-real-ip` uniquement si un proxy de confiance écrase cette en-tête et si l'origine ne peut pas être atteinte directement. Ne jamais activer cette option derrière un proxy qui transmet des en-têtes client non fiables. Les clés sont hachées et stockées dans PostgreSQL ; les enregistrements anciens sont purgés. Le chat conserve une limite indépendante par utilisateur et direct.
- Configurer le bucket Supabase Storage public `product-images` et ses secrets côté serveur ; l'API vendeur accepte les téléversements JPEG/PNG/WebP/GIF jusqu'à 5 Mio et valide la signature du fichier. Les identifiants Supabase ne doivent jamais être exposés au navigateur.
- Définir et tester les règles de retour, remboursement, livraison et remise en stock.
- Étendre la couverture unitaire et end-to-end : le CI actuel exécute des tests d'intégration ciblés sur l'authentification, les rôles, les commandes, le stockage d'images, la maintenance LiveKit, les jetons participants, la modération du chat, la messagerie privée et les produits épinglés, mais ne constitue pas une couverture exhaustive des parcours métier.
- Configurer et tester un environnement LiveKit réel, les webhooks, la base de production, les sauvegardes, la supervision et l'hébergement adapté à une activité commerciale.
- Effectuer une revue de sécurité et de confidentialité avant toute ouverture au public.

Un build CI réussi confirme la compilation et les contrôles automatisés configurés ; il ne prouve pas à lui seul que les intégrations externes, les opérations métier réelles ou la production sont prêtes.
