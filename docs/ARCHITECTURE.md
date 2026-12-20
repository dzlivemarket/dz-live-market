# Architecture & règles métier

## Marché
- Pays unique : Algérie (`DZ`).
- Devise persistée : DZD uniquement. Aucun montant utilisateur ne doit être accepté comme devise arbitraire.
- Langue initiale : français (`fr`), arabe (`ar`) disponible.
- Fuseau métier : `Africa/Algiers`.
- Référentiel territorial : 69 wilayas et communes, à importer depuis un jeu de données administratif vérifié et daté. Ne pas fabriquer les communes manuantes.

## Rèles
- `CUSTOMER`: achats, avis, suivi des vendeurs.
- `SELLER`: boutique, catalogue, stocks, commandes de sa boutique et création de lives aps