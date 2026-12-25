# ADR-0054 — Des alertes qui tiennent : une machine muette ne ferme rien, un rappel à trois jours, des messages jamais coupés

**Statut** : acceptée (2026-12-25) — plan validé par le responsable le 25/12 ; précise l'ADR-0025 (le cycle des constats, les messages) et l'ADR-0040 (ce que dit une machine non jugée) ; ne change ni la ronde, ni le format de son verdict, ni la base

## Contexte

Du 12 au 19/12/2026, une purge de la maison a échoué chaque nuit sans que le responsable le remarque. Cénacle l'avait vue et dite, une fois. L'enquête du 19/12 a trouvé pourquoi le message n'a pas suffi, et le journal des constats a permis de compter :

1. **De faux « Résolu ».** Une machine qui ne répond pas donne au verdict un seul motif, « injoignable ». Ses autres motifs disparaissent, et `reconcile` en concluait que tout était réparé. Du 25/11 au 21/12, dix-sept constats ont été fermés à l'instant même où leur machine se taisait, en huit fois. Un faux « Résolu » est pire qu'un silence : il fait cesser de chercher.
2. **Une panne de machine presque muette.** « Injoignable » était un constat moyen : il attendait le rapport du matin. Le 17/12, trois machines se sont tues environ deux heures ; revenues avant le rapport suivant, aucune n'a été dite.
3. **Un constat dit une seule fois**, puis seulement le lundi.
4. **Des messages coupés.** Au-delà de 4096 caractères, le bilan du lundi comptait le reste sans le nommer : le 14/12, dix constats sur vingt-trois, dont la purge. Le rapport du matin avait le même défaut, en pire : il marquait « dits » des constats qu'il n'avait pas nommés.

## Décision

1. **Ce qui n'a pas été vu ne ferme rien.** Un contrôle qui a tourné dit aussi ce qu'il n'a pas pu voir (`unseen`) : une machine entière (injoignable, bulletin illisible, clé non utilisée, bulletin d'un autre hôte, motifs laissés de côté), ou une partie (ports, mises à jour, services, disques, quorum, sauvegardes non récités). Les constats de cette part restent comme ils sont, candidats compris. C'est la règle de l'ADR-0025 — « un contrôle qui ne tourne pas ne ferme rien » — appliquée machine par machine.
2. **Une machine muette est un constat élevé**, un seul par machine quelle que soit la raison. L'anti-rebond ne change pas (deux passages, dix minutes au moins) : les silences d'un seul passage, les plus fréquents, restent sans message. La nuit, il attend le rapport du matin, comme tout constat élevé.
3. **Un rappel, un seul, au bout de trois jours**, avec le rapport du matin : pour un constat critique ou élevé, et pour toute sauvegarde ou purge, même moyenne — elles perdent un peu chaque nuit. Pas de rappel pour un constat pris en charge, accepté ou refusé, ni le lundi : le bilan nomme déjà tout. Sur les 45 jours précédents, cette règle aurait fait huit rappels.
4. **Plusieurs messages plutôt qu'un message coupé**, cinq au plus. Un constat n'est « dit » que si le message qui le nomme est parti. Au-delà de cinq messages, le reste est compté et sera dit la fois suivante. L'avis sur les commentaires générés par l'IA est sur chaque message.
5. **Un bilan du lundi qui n'a pas pu partir repart au passage suivant** : le rapport n'est noté fait qu'après lui.

## Données et IA

Aucune donnée nouvelle, aucune donnée personnelle, aucun nouveau destinataire. Le journal ne reçoit toujours que des nombres (il gagne celui des rappels). Le commentaire du CTO ne change pas : modèle local, cinq constats au plus par passage, marqué comme généré.

## Options écartées

- **Un rappel chaque jour** : du bruit, écarté par l'ADR-0025 ; on ne lit plus ce qui se répète.
- **Une colonne « rappelé le »** : le rappel tombe entre le rapport précédent et celui-ci, ce que le journal sait déjà. Pas de migration.
- **Fermer les constats d'une machine muette sans le dire** : ils se rouvriraient au retour, avec une nouvelle date de début ; on perdrait depuis quand ils durent.
- **Rouvrir les constats fermés à tort** : ceux qui durent encore ont été revus et redits depuis.

## Limites

- Une machine que la ronde ne lit pas n'est pas surveillée : le silence d'une machine absente de `parc.local.toml` ne se voit pas.
- Un constat dont la machine reste muette n'est plus vérifié : il est dit « ouvert », pas « encore vrai ». Le constat de silence l'accompagne.
- `/constats`, dans le bot, coupe toujours sa liste à 4000 caractères : à revoir quand elle s'en approchera.
