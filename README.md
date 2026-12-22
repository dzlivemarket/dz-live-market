# DZ LIVE MARKET

Marketplace multi-vendeurs algérienne, conçue pour le commerce en direct et la vente de produits entre vendeurs et clients en Algérie.

## Règles du produit

- Marché réservé à l'Algérie.
- 69 wilayas et 1 541 communes dans le référentiel livré.
- Français par défaut et arabe disponible.
- Devise unique : DZD.
- Fuseau horaire : `Africa/Algiers`.
- Les vendeurs doivent être approuvés par l'administration.
- Un panier multi-vendeur produit une commande distincte par vendeur.
- Les frais de livraison sont calculés pour chaque commande vendeur selon la commune de destination et les tarifs configurés par l'administration.

## Stack technique

- Next.js 15 App Router, React 19 et TypeScript.
- Prisma ORM 7.6 et PostgreSQL, avec `@prisma/adapter-pg` comme driver adapter.
- Tailwind CSS 3.
- Authentification par cookie de session httpOnly, JWT (`jose`) et mots de passe hachés avec bcrypt.

## Démarrage local

1. Installer Node.js 22 LTS.
2. Cloner le dépôt et exécuter `npm install`.
3. Copier `.env.example` vers `.env`.
4. Renseigner `DATABASE_URL` avec une base PostgreSQL de développement.
5. Générer le client : `npm run db:generate`.
6. Appliquer le schéma : `npm run db:push`.
7. Importer les données territoriales : `npm run db:seed` (via la configuration `migrations.seed` de Prisma 7).
8. Démarrer : `npm run dev`.
9. Vérifier les contrôles : `npm run db:validate`, `npm run typecheck`, puis `npm run build`.
10. Après avoir créé le compte qui deviendra administrateur, lancer une seule fois `ADMIN_BOOTSTRAP_EMAIL="admin@example.com" npm run admin:bootstrap` avec l'accès à la base configurée. Le script refuse toute promotion si un administrateur existe déjà.

Le projet utilise Prisma 7.6. La configuration CLI se trouve dans `prisma.config.ts` (chargement de `.env` via `dotenv/config`), le client généré est écrit dans `src/generated/prisma` et la connexion PostgreSQL utilise `@prisma/adapter-pg`. `npm run build` génère le client avant le build Next.js.

Le projet utilise actuellement `prisma db push` pour synchroniser le schéma ; aucun historique de migrations Prisma n'est encore livré. Avant une base de production, il faudra définir une stratégie de migrations contrôlées, effectuer une sauvegarde et examiner les changements de schéma. La base de production et les données seed ne sont pas configurées par ce dépôt.

## Fonctionnalités présentes dans le dépôt

### Comptes et vendeurs
- Inscription et connexion des clients.
- Demande d'ouverture de boutique.
- Approbation, refus et suspension des vendeurs par l'administration.
- Gestion des produits du vendeur : brouillons, modification, téléversement d'images vers Supabase Storage (avec URL distante en compatibilité), publication et masquage.

### Catalogue et commandes
- Catalogue public avec recherche et catégories.
- Panier multi-vendeur et adresses clients.
- Vérification des prix et stocks côté serveur.
- Création transactionnelle d'une commande par vendeur.
- Réservation du stock au passage de commande.
- Frais de livraison par commune et par vendeur.
- Protection d'idempotence au checkout : le client transmet un en-tête `Idempotency-Key`; une nouvelle tentative avec la même clé et le même contenu renvoie la commande déjà créée au lieu de la dupliquer.
- Historique des commandes client.
- Gestion des commandes vendeur, avec transitions limitées à confirmation, préparation et expédition.
- Gestion des commandes et paiements par l'administration.
- Flux LiveKit intégrés : création/fin du direct côté vendeur, découverte publique des directs, jetons d'accès de 15 minutes émis côté serveur avec droits de publication réservés au vendeur propriétaire, interface vidéo/données temps réel, chat persistant en base avec historique et synchronisation temps réel, et webhooks signés pour la présence.
- Produits épinglés pendant un direct : le vendeur peut épingler/retirer ses produits actifs, les spectateurs voient les cartes produit, et le bouton d'achat ouvre le marché en ajoutant automatiquement le produit à leur panier, lequel est conservé localement lors du changement de page.
- Restauration du stock lors d'une annulation administrative.

### Administration
- Tableau de bord et gestion des vendeurs, utilisateurs, produits, catégories et commandes.
- Configuration des frais et délais de livraison par commune.
- File de modération des messages signalés : examen par les modérateurs/administrateurs, masquage des messages et clôture des signalements.
- Messagerie privée liée aux commandes, avec contrôle d'accès aux conversations et vérification de l'appartenance à la commande.

## Limites importantes avant toute mise en production

Ce dépôt n'est pas encore un service de commerce en production. Les points suivants restent à réaliser ou à valider :

- Configurer PostgreSQL de production, appliquer le schéma, importer les données et exécuter des tests d'intégration avec plusieurs comptes réels de test.
- Exécuter la procédure CLI de création du premier compte administrateur sur la base cible ; elle est fournie mais n'a pas encore été exécutée sur une base réelle.
- La vérification d'adresse e-mail et la récupération de mot de passe sont implémentées avec des jetons à usage unique et expiration. Les routes d'authentification disposent d'une limitation persistante par adresse e-mail hachée ; le chat et la messagerie privée appliquent leurs propres contrôles de fréquence. La limitation actuelle par e-mail ne remplace pas une stratégie distribuée globale par adresse IP derrière un proxy correctement configuré.
- Le téléversement réel des images produits vers Supabase Storage et les contrôles de type, signature et taille des fichiers sont implémentés. Il reste à configurer les identifiants Supabase de production et à effectuer un test de bout en bout sur le projet et le bucket réels. Les URL distantes restent acceptées pour compatibilité.
- Configurer un projet LiveKit Cloud ou un serveur LiveKit et renseigner `LIVEKIT_URL`, `LIVEKIT_API_KEY` et `LIVEKIT_API_SECRET`. Les routes et l'interface LiveKit sont intégrées, mais le fonctionnement média réel n'a pas été validé avec des identifiants de fournisseur. Pour synchroniser les compteurs de spectateurs et la fin des salles, configurer dans LiveKit Cloud un webhook POST vers `https://VOTRE_DOMAINE/api/webhooks/livekit`, signé avec la même clé API, et activer `participant_joined`, `participant_left` et `room_finished`. Les webhooks sont vérifiés côté serveur et traités de façon idempotente. Le chat persiste désormais les messages, limite les envois côté API, accepte les signalements et fournit une file de modération pour les modérateurs et administrateurs.
- Finaliser les politiques de paiement, livraison, annulation, retour et remboursement. Le modèle de paiement actuel ne contient que `CASH_ON_DELIVERY`; cela ne vaut pas décision commerciale définitive sur les moyens de paiement.
- Définir le contrôle des produits retournés avant leur remise éventuelle en stock.
- Le CI exécute des tests d'intégration ciblés pour l'authentification, les permissions, l'intégrité des commandes, le stockage d'images, la maintenance LiveKit, les jetons participants, la modération du chat, la messagerie privée et les produits épinglés. Une couverture unitaire et end-to-end exhaustive ainsi que des scénarios multi-utilisateurs plus larges restent à compléter.
- Choisir et configurer un hébergement et des services compatibles avec une activité commerciale réelle.

## Vérifications CI

GitHub Actions utilise PostgreSQL 16 éphémère et exécute la validation du schéma Prisma, l'application du schéma, le seed des données territoriales, les contrôles de limitation d'authentification, TypeScript, le build Next.js et les tests d'intégration listés ci-dessus. Le rapport `npm audit` est actuellement informatif et n'échoue pas le job en présence de vulnérabilités ; consulter le rapport de chaque exécution avant toute mise en production. Un CI vert ne remplace pas les tests sur les services de production réels.

Ne pas ouvrir le marché au public et ne pas traiter de vraies commandes avant la réalisation des points de mise en production ci-dessus.
