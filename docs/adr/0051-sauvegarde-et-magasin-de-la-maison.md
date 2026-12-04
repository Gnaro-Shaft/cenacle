# ADR-0051 — La sauvegarde et le magasin de la maison : deux verdicts de plus pour la ronde

**Statut** : acceptée (2026-12-04) — plan et choix validés par le responsable le 04/12 ; étend l'ADR-0043 (la liste fermée des sources) et l'ADR-0047 (la maison, `install.sh --bulletin-seul`) ; suit l'ADR-0050

## Contexte

La maison (Legion v2, sa VM du homelab) écrit depuis le 04/12/2026 deux verdicts de plus, au format commun de l'ADR-0043 (son palier 5, lot 5A). Son dépôt les décrit dans `docs/surveillance.md` :

| Source | Chemin | Écrivain | Rythme | Motifs |
|---|---|---|---|---|
| `maison-sauvegarde` | `/var/lib/maison-sauvegarde/verdict` | `maison-sauvegarde.timer`, root | chaque nuit, vers 03:30 | `identifiants-echec`, `base-echec`, `fichiers-echec`, `menage-echec`, `controle-echec` |
| `maison-magasin` | `/var/lib/maison-magasin/verdict` | `maison-garde.timer`, compte `magasin` | chaque nuit, 04:30 (+10 min) | `service-arrete`, `service-illisible`, `journal-absent`, `journal-illisible`, `decisions-rompue`, `baux-rompue`, `decisions-recule`, `baux-recule`, `etat-illisible` |

Ce qui les distingue des sources de Legion :

- **Les motifs sont des mots fixes**, écrits par un seul écrivain (`maison/verdict.py`) : minuscules, chiffres, point, tiret, 64 au plus ; **aucun quand le verdict est SAIN, au moins un quand il est MALADE**. Jamais un texte d'erreur, jamais sur deux lignes.
- **Les dossiers sont en `0755`, les fichiers en `0644`** : le compte `cenacle` les lit sans `sudo` ni ACL (vérifié sur la VM le 04/12).
- **Leur chemin suit la règle de l'ADR-0043** : `/var/lib/<source>/verdict`.

Aujourd'hui, le bulletin ne les connaît pas : elles ne sont ni récitées ni jugées.

## Décision

1. **Deux sources de plus dans la liste fermée**, `maison-sauvegarde` et `maison-magasin`, dans le bulletin (`cenacle-bulletin`, toujours version 3) et sur le Mac (`bulletin-backups.ts`, `parc-backups.ts`). Chacune à son chemin fixe, `/var/lib/<source>/verdict`, lue par le compte lui-même, jamais par `sudo`. Aucune clé propre : le socle commun seul. Le bulletin n'en récite, comme des autres, que le verdict, ses deux dates et **le nombre** de motifs.

2. **Une lecture stricte, pour ces deux sources seulement** (*choisi le 04/12*). Leur écrivain promet une forme fermée ; le bulletin la revérifie (charte, règle 5) et dit la source `illisible`, jamais un verdict, quand :
   - un motif n'est pas dans la **liste fermée de sa source** (tableau plus haut), même s'il a la bonne forme ;
   - une ligne qui n'est pas une clé suit un motif : les sources de Legion tolèrent un motif sur plusieurs lignes (un message d'erreur cité), celles de la maison non — une ligne forgée sous un motif ne passe plus pour sa suite ;
   - le verdict est SAIN avec un motif, ou MALADE sans motif ;
   - et tout ce qui rend déjà une source illisible (ADR-0043) : une clé inconnue, une clé en double, pas de `fin=1`, un `instant` ou un `depuis` hors forme, un `depuis` après l'`instant`, un lien.

   Un motif nouveau, ajouté par la maison sans que Cénacle le connaisse, rend la source `illisible` : la machine est MALADE, jamais saine par défaut, et la liste s'étend ici par un ADR. La source `maison` (la mesure, ADR-0047) garde sa lecture : ses motifs portent des nombres (`cout-hebdo-<x>-usd`), une liste fermée ne les décrirait pas.

3. **La ronde les juge comme les sources de nuit** de l'ADR-0043 : MALADE, illisible, absente, plus vieille que **36 heures** ou datée de plus de 5 minutes dans le futur, contre l'`instant` du bulletin. Le `depuis` du verdict est repris tel quel : la page dit depuis quand la panne dure, pas depuis la dernière nuit.

4. **Leurs constats** sont du type `sauvegarde`, de gravité **élevée** (*choisi le 04/12*) : une sauvegarde perdue, ou un journal de décisions rompu ou reculé, se voit au rapport du matin. Leurs titres disent « <machine> : sauvegarde de la maison MALADE » et « <machine> : magasin de la maison MALADE » (… « illisible », « sans verdict », « sans verdict depuis 36 h », « datée du futur »). La commande donnée pour lire les motifs est `cat /var/lib/<source>/verdict`, **sans `sudo`**. Un recul du magasin (`decisions-recule`, `baux-recule`) reste MALADE jusqu'à ce que je l'examine : c'est la garde de la maison qui le veut, Cénacle ne fait que le montrer.

5. **L'ordre de déploiement** est celui de l'ADR-0047, M1 : le Mac connaît les sources **avant** que la VM ne les récite (une clé inconnue rend tout le bulletin illisible) et **avant** qu'elles ne soient déclarées (`parc.local.toml` refuse une source inconnue, et la ronde avec lui). Donc : la fusion, le checkout principal à jour, puis `install.sh --bulletin-seul` sur la VM, puis `sauvegardes = ["maison", "maison-sauvegarde", "maison-magasin"]`.

6. **Aucune donnée personnelle, aucune IA de plus.** Des mots, des dates, des nombres ; les motifs restent sur la VM et ne nomment que des étapes. Aucun modèle ne lit ces verdicts. Rien à inscrire aux registres de Cénacle.

7. **Tests adversariaux exigés** :
   - le vrai bulletin, dans un conteneur Debian, en compte `cenacle` : un SAIN et un MALADE de chaque source lus, leurs motifs jamais récités ; un motif inconnu, un motif d'une autre source, une ligne forgée sous un motif, une clé inconnue, un SAIN avec motif, un MALADE sans motif, un lien : `illisible` ; un fichier absent : rien de récité ; la mesure garde sa lecture ;
   - sur le Mac : les sources lues, déclarées, un nom approchant refusé ; SAIN à 36 h pile, périmée à 36 h et une seconde ; un `depuis` qui se garde d'un passage à l'autre ; titres, gravité et commande sans `sudo` ; le constat ne s'ouvre qu'à la seconde observation.

## Paliers

- **5B-1** — cet ADR, le code et les tests (une PR). Avant la fusion, une épreuve sur la VM avec une copie du bulletin dans `/tmp`, lancée en compte `cenacle`, jugée par le code de la branche ; le MALADE écrit par le vrai écrivain de la maison dans un dossier d'essai, jamais sur le verdict en service.
- **5B-2** — après la fusion : le checkout principal à jour, le bulletin réinstallé (`install.sh --bulletin-seul`), les deux sources déclarées, la vraie ronde lue.

## Conséquences

- **Une nuit sans sauvegarde ou un journal abîmé arrive sur Telegram et au rapport du matin**, par le chemin existant.
- **Cénacle dépend de la liste des motifs de la maison** : un motif nouveau se voit `illisible` jusqu'à un ADR ici. C'est voulu : une ligne inattendue n'est jamais lue comme un verdict.
- **Le mot « sauvegarde » couvre un verdict de plus qui n'en est pas un** (le magasin) dans les clés et la configuration ; les titres et la page disent le vrai nom.
- **Hors périmètre** : le dépôt de la maison ; la lecture de la mesure (ADR-0047) ; le renommage des « sauvegardes » en « verdicts veillés », que l'ADR-0047 envisageait pour une seconde source qui n'est pas une sauvegarde — toujours pas assez pour les migrations de constats et de pages qu'il faudrait.

## Options écartées

- **La lecture commune, motifs sur plusieurs lignes tolérés** : une ligne inconnue placée sous un motif serait avalée comme sa suite, sans rien dire ; la maison n'écrit jamais deux lignes.
- **Ne vérifier que la forme du motif, pas sa liste** : plus souple quand la maison ajoute un motif, mais un mot inattendu de forme correcte serait compté sans que rien ne le dise.
- **Gravité moyenne, comme la mesure** : une sauvegarde manquée ou un journal reculé n'est pas une semaine de coûts.
- **Installer le bulletin avant la fusion** : la ronde en service dirait la VM illisible, et une déclaration anticipée arrêterait la ronde entière.
