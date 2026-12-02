# ADR-0050 — Ce qui m'attend dans la maison : la liaison me prévient

**Statut** : acceptée (2026-12-01) — plan et choix validés par le responsable le 01/12 ; prolonge l'ADR-0048 (la liaison avec la maison), sans en changer les gestes ; élargit le traitement T-12

## Contexte

Le 01/12/2026, j'ai découvert que 19 tickets de la maison m'attendaient depuis une semaine, certains depuis le 24/11. C'étaient des relectures et des conformités qui m'étaient rendues. Deux questions d'agents avaient aussi expiré sans réponse. Paperclip ne prévient que dans sa propre boîte, que je n'ouvre pas : rien ne m'en a rien dit.

La maison ne joint rien vers l'extérieur ; c'est la liaison de Cénacle qui la lit. Côté maison, la veille est écrite (son dépôt, `docs/liaison.md`, « `attentes` »). Un minuteur calcule toutes les 2 minutes ce qui m'attend, sans aucun modèle et sans aucun texte, et la commande imposée le rend par un troisième verbe : `ssh liaison@<la VM> attentes`. Elle rend `{"ok", "lu", "attentes": [{nature, ticket, ref, statut, depuis}]}` ou un refus `{"ok": false, "categorie", "motif"}`.

| Nature | Ce qui m'attend |
|---|---|
| `ticket` | un ticket qui m'est assigné, ni `done` ni `cancelled` |
| `question` | une question ou une confirmation d'un agent, en attente |
| `question_expiree`, `question_echouee` | une telle question perdue dans les 7 derniers jours |
| `approbation` | une approbation en attente |
| `coince` | un ticket bloqué que rien ne fera avancer (bloquants clos, cycle) |

## Décision

1. **La liaison lit `attentes` toutes les 5 minutes**, à chaque passage où l'interrupteur le permet, qu'une demande soit en cours ou non : ce qui m'attend ne vient pas que de mes demandes.

2. **Un second interrupteur versionné**, `[liaison] attentes`, dans `liaison.toml`. Absent, il vaut « coupé » ; `true` l'allume ; toute autre valeur est illisible et se dit, et coupe aussi. Il reste coupé tant que la maison n'a pas déployé son verbe (après sa semaine d'observation, le 03/12) : sans lui, Cénacle crierait « veille muette » à une VM qui ne sait pas encore répondre.

3. **Tout est revérifié** (charte, règle 5), comme pour `etat` :
   - un numéro de ticket de forme fixe, ou `null` ;
   - une nature et une catégorie de refus dans des listes fermées ;
   - un statut de forme fixe ;
   - une `ref` de 8 chiffres hexadécimaux, ou `null` ;
   - des instants avec leur fuseau ;
   - une lecture (`lu`) de moins de 15 minutes, et pas datée du futur.

   Une ligne qui ne passe pas est écartée et comptée, jamais réparée. Un doublon est écarté. La réponse entière a un plafond, et le nombre d'éléments aussi.

4. **La dernière lecture seulement**, dans `liaison_attentes` : une ligne par élément, identifié par `(nature, ticket, ref)`, remplacée d'un bloc à chaque lecture. Un élément que la maison ne rend plus est effacé ; s'il revient, il est annoncé de nouveau.

5. **Une alerte Telegram par élément nouveau**, à toute heure (*choisi le 01/12* : le problème est justement que je n'étais pas prévenu, et le volume est faible). Elle dit le numéro, la nature, le statut et l'heure : **jamais un titre**, la veille n'en a pas, ni **aucun lien vers Paperclip** (*choisi le 01/12* : le nom du tailnet ne part pas chez Telegram). Elle part d'abord, l'élément est marqué ensuite : au pire deux fois, jamais perdu. Telegram injoignable : l'élément reste à annoncer au passage suivant.

6. **Un silence ne veut jamais dire « rien n'attend ».** Sans lecture réussie depuis 30 minutes, alors que l'interrupteur est allumé, la liaison m'écrit une fois « veille de la maison muette », avec la catégorie du dernier échec. Elle m'écrit une fois aussi quand la veille répond de nouveau. Une lecture refusée, périmée ou illisible n'est pas une lecture réussie. Ces deux messages partent à toute heure.

7. **Un rappel chaque jour à 9 h** (heure de Paris), *choisi le 01/12* : ce qui attend depuis plus de 24 heures, 20 éléments au plus, puis leur nombre. Un seul par jour ; un Mac endormi à 9 h l'envoie à son réveil, le même jour. Rien à rappeler : rien n'est envoyé.

8. **La page** montre, dans l'onglet « Maison », ce qui m'attend, l'âge de la dernière lecture, et le dit quand la veille est muette ou coupée.

9. **Le journal garde des faits** : issue de la lecture, catégorie d'un échec, nombre d'éléments, d'écartés, d'annonces ; envoi d'un rappel, d'un « muette », d'un retour. Ce sont des événements déclarés (`liaison.attentes*`).

10. **Aucun modèle**, ni ici ni à la maison pour ce geste.

11. **Tests adversariaux exigés** :
    - une réponse piégée (titre ou HTML glissé dans un champ, nature inconnue, `ref` mal formée, numéro mal formé, doublon, lecture périmée ou datée du futur, sortie trop longue ou sur deux lignes, catégorie hors liste) : écartée ou refusée, jamais affichée telle quelle ;
    - un élément annoncé une seule fois, et de nouveau s'il revient ; Telegram en panne : annoncé plus tard ;
    - « muette » après 30 minutes, une seule fois ; « revenue » une seule fois ; rien de tout cela interrupteur coupé ;
    - le rappel de 9 h : une fois par jour, rattrapé au réveil, jamais avant 9 h, jamais vide ;
    - l'interrupteur : absent, faux, illisible.

## Conséquences

- **Je suis prévenu de ce qui m'attend**, où que ce soit dans la maison, en 7 minutes au plus (2 de la veille, 5 de la liaison).
- **Le Mac doit être allumé**, comme pour toute la liaison : éteint, rien ne part, et le retard se rattrape au réveil.
- **Une clé volée** lit en plus des numéros et des statuts : rien d'autre.
- **Les messages restent dans ma conversation Telegram** : à moi de les y effacer.

## Options écartées

- **Respecter les heures calmes d'Iris** (20 h–8 h, week-end) : écarté le 01/12, voir le point 5.
- **Un lien vers la page du ticket dans Paperclip** : il donnerait le nom du tailnet à Telegram, pour un gain mince : le numéro suffit.
- **La page lit `attentes` elle-même** : il lui faudrait la clé, qui sait aussi déposer.
- **Ranger les attentes dans `liaison_etats`** : `etat` décrit mes demandes et porte des titres écrits par un modèle ; les attentes couvrent toute la maison, sans aucun texte. Deux contrats, deux tables.
