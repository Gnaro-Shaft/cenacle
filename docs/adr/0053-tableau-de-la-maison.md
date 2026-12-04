# ADR-0053 — Le tableau de la maison : ses coûts, ses tickets et ses alertes dans l'onglet « Maison »

**Statut** : acceptée (2026-12-04) — plan et choix validés par le responsable le 04/12 ; étend l'ADR-0039 (le bulletin, version 4), l'ADR-0043 et l'ADR-0051 (une source de plus, une liste de motifs corrigée) ; suit l'ADR-0041, qui renvoyait le tableau de bord de la maison à « un ADR à lui »

## Contexte

Le palier 5 de la maison (Legion v2) se dit réussi quand « le dashboard affiche coûts, tickets et alertes ». Le plan d'origine, OpenTelemetry vers Grafana, est écarté depuis le 24/11/2026 : Cénacle ne garde que des traces, l'ADR-0039 refuse un outil de plus pour un écran, l'ADR-0040 refuse Prometheus.

Depuis le 04/12/2026 (maison#13), la maison écrit chaque heure un **tableau**, au format de ses verdicts, dans `/var/lib/maison-tableau/tableau` (dossier `0750` root, passage `u:cenacle:--x`, fichier `0644`) :

    tableau=1
    version=1
    instant=<secondes epoch UTC>
    cout.<p>=<cents>  estime.<p>=<cents>  inconnus.<p>=<n>  runs.<p>=<n>  echecs.<p>=<n>
    tickets.backlog|todo|in_progress|in_review|blocked|autre=<n>
    tickets.fermes=<n>
    fin=1

`<p>` vaut `s0` (la semaine en cours, depuis lundi 00:00 UTC), `s1` à `s8` (les huit semaines écoulées) ou `mois` (le mois en cours) : 50 clés de coûts, 7 de tickets. Les coûts sont en cents de dollar, comme Paperclip ; `estime` est la part que Paperclip n'a pas payée (la maison l'estime) ; `inconnus` compte les runs au coût inconnu (le coût est alors un minimum). **Rien que des nombres** : ni identifiant, ni titre, ni nom.

La maison écrit aussi, depuis le 04/12, deux choses que Cénacle ne connaît pas :

- un **cinquième verdict**, `maison-purge-tickets` (`/var/lib/maison-purge-tickets/verdict`, dossier `0755`, fichier `0644`, chaque nuit à 05:30 UTC + 10 min), motifs `empreinte-changee`, `table-inconnue`, `cloture-sans-date`, `piece-jointe`, `base-echec`, `bilan-illisible`, `menage-echec`, `fichiers-echec` ;
- **trois motifs de plus pour le magasin** (sa purge mensuelle, maison#9) : `purges-rompue`, `purges-recule`, `purge-en-retard`. La liste fermée de l'ADR-0051 ne les a pas : le jour où l'un d'eux paraît, la ronde dit le magasin `illisible` au lieu de `MALADE`.

## Décision

1. **Le bulletin passe en version 4** et récite le tableau, s'il est là : `tableau.<clé>=<n>` pour chacune des 57 clés, plus `tableau.instant`. Lu par le compte `cenacle`, par son nom (le dossier ne se liste pas), jamais par `sudo`. **Lecture stricte** : la liste exacte des clés, chacune une fois, des entiers de 12 chiffres au plus, `tableau=1`, `version=1` et `fin=1` à leur place ; sinon `tableau.lecture=illisible` et aucun nombre. Un dossier absent : rien de récité. Un lien : `illisible`.

2. **Le Mac lit les versions 1 à 4.** Une clé `tableau.*` dans un bulletin de version 1 à 3 rend le bulletin illisible, comme une clé de version 3 dans un bulletin de version 2.

3. **La ronde juge l'âge du tableau** contre l'`instant` du bulletin : `perime` au-delà de **3 heures** (trois passages manqués), `futur` à plus de 5 minutes d'avance, `illisible`, `absent`. **Aucun constat** (*choisi le 04/12*) : un tableau qui vieillit ne menace rien ; les alertes passent par les verdicts. Il est montré, jamais compté sain par défaut.

4. **La ronde le laisse à la page** dans son fichier (`ronde.bulletins.json`), avec son jugement, relu aussi strictement que le reste : une machine porte au plus un tableau. **Aucun historique** (ADR-0039, point 3) : les huit semaines viennent de la maison, recalculées chaque heure.

5. **L'onglet « Maison » montre un bloc « Tableau »**, pour la machine dont le bulletin porte un tableau :
   - **Coûts** : la semaine en cours, la semaine dernière, le mois, en dollars ; neuf barres pour les neuf semaines ; la part estimée dite comme telle ; « au moins » quand des runs ont un coût inconnu.
   - **Tickets** : le nombre par statut ouvert, ceux clos depuis lundi ; un statut inconnu de la maison compté à part.
   - **Alertes** : les verdicts de la maison (mesure, sauvegarde, magasin, purge des tickets), tels que la ronde les a jugés, avec la commande pour lire leurs motifs sur la VM.
   - L'âge du tableau ; « périmé », « illisible » ou « absent » à la place des nombres, jamais des zéros.

6. **Une source de plus, `maison-purge-tickets`**, dans la liste fermée de l'ADR-0043 : chemin fixe, lecture stricte (ADR-0051, point 2) avec ses huit motifs, rythme de nuit (36 heures), lue sans `sudo`. Ses constats sont du type `sauvegarde`, de gravité **moyenne** (*choisi le 04/12*) : une purge refusée laisse un ticket quelques jours de trop, pas une donnée perdue. Titre : « <machine> : purge des tickets de la maison MALADE » (… « illisible », « sans verdict », etc.).

7. **La liste du magasin s'étend** de `purges-rompue`, `purges-recule` et `purge-en-retard`. Un recul de la trace des purges reste MALADE jusqu'à ce que je l'examine, comme un recul du journal.

8. **L'ordre de déploiement** est celui de l'ADR-0051, point 5 : la fusion, le checkout principal à jour (le Mac connaît la version 4, la source et les motifs), puis `install.sh --bulletin-seul` sur la VM, puis `maison-purge-tickets` ajouté aux sources déclarées.

9. **Aucune donnée personnelle, aucune IA de plus.** Des nombres, des mots fixes, des dates. Aucun modèle ne lit le tableau. Rien à inscrire aux registres de Cénacle ; côté maison, le registre T-002 décrit le tableau.

10. **Tests adversariaux exigés** :
    - le vrai bulletin, dans un conteneur Debian, en compte `cenacle` : un tableau lu ; une clé de trop, une clé manquante, une clé en double, une valeur négative, décimale ou trop longue, une ligne après `fin=1`, un `version=2`, un lien, un dossier sans passage : `illisible`, aucun nombre ; un dossier absent : rien ; la purge des tickets lue strictement, ses motifs jamais récités ; les trois motifs du magasin acceptés ;
    - sur le Mac : versions 1 à 4, une clé `tableau.*` hors de la version 4 refusée ; le tableau à 3 h pile sain, périmé à 3 h et une seconde ; le fichier de la ronde relu strictement (deux tableaux, un nombre hors forme) ; la page dit « périmé », jamais des zéros ; « au moins » avec des runs au coût inconnu ; les constats de la purge, leur gravité et leur commande sans `sudo`.

## Paliers

- **5C-1** — cet ADR (une PR).
- **5C-2** — le code et les tests (une PR). Avant la fusion, une épreuve sur la VM avec une copie du bulletin dans `/tmp`, en compte `cenacle`, jugée par le code de la branche.
- **5C-3** — après la fusion : le checkout à jour, le bulletin réinstallé, la source déclarée, la vraie ronde lue, l'onglet ouvert.

## Conséquences

- **Le critère du palier 5 de la maison est tenu sans outil de plus** : la page existante, la ronde existante, le compte existant.
- **Cénacle dépend de la forme du tableau** : une clé nouvelle le rend `illisible` jusqu'à un ADR ici. C'est voulu, comme pour les motifs.
- **Les coûts sont en dollars** : le budget de la maison est en euros ; aucune conversion, qui serait un taux de plus à tenir.
- **Hors périmètre** : des courbes gardées par Cénacle ; un seuil de coût jugé ici (la mesure de la maison le juge, ADR-0047) ; le dépôt de la maison ; le poste de commande (son palier 6).

## Options écartées

- **OpenTelemetry vers Grafana** (plan d'origine) : Cénacle n'a pas de chaîne de métriques (ADR-0039, ADR-0047).
- **Une page servie par la VM** : la maison ne joint rien, et une page de plus ouvrirait un port.
- **Lire le bilan hebdomadaire de la maison** (`bilan-*.json`) : il porte les identifiants des tickets et le nom des projets ; le tableau n'en porte aucun.
- **Garder un historique sur le Mac** pour tracer des courbes : contraire à l'ADR-0039 ; les huit semaines de la maison suffisent.
- **Un constat quand le tableau vieillit** : les verdicts alertent déjà ; un constat de plus pour un écran serait du bruit.
