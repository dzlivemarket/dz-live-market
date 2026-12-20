# DZ Live Market

Marketplace algérienne multi-vendeurs dédiée au commerce en direct.

## Paramètres du produit
- Algérie uniquement (`DZ`)
- Langue initiale française (`fr`), arabe (`ar`) disponible
- Devise unique : DZD
- Fuseau : `Africa/Algiers`
- 69 wilayas ; référentiel communes à importer d'une source administrative vérifiée
- Marché multi-vendeurs avec validation administrative
- Paiement à la livraison prévu pour la première version

## Stack
Next.js 15, React 19, TypeScript, Prisma, PostgreSQL, Tailwind CSS 3.

## Démarrage local
1. Installer Node.js LTS.
2. `npm install`
3. Copier `.env.example` vers `.env` et renseigner `DATABASE_URL`.
4. `npx prisma generate`
5. `npx prisma db push`
6. `npm run dev`
7. Vérifier `/api/health`.

## État honnête de cette livraison
Le socle contient la structure Next.js, l'accueil de démonstration, le schéma de données initial, le contrat d'architecture et un endpoint de santé. Ce n'est pas encore une marketplace de production. L'authentification réelle, les autorisations serveur, les formulaires et opérations CRUD, le processus de commande transactionnel, les données territoriales vérifiées, le paiement/livraison intégrés, la diffusion réelle, le chat, les outils d'administration et les tests de sécurité doivent encore être construits et validés.

Ne pas ouvrir au public ni traiter de vraies commandes avec cette version initiale.
