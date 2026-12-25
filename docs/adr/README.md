# Décisions d'architecture (ADR)

Une décision structurante par fichier. Chaque ADR dit **ce qui a été décidé, pourquoi, ce que ça coûte et ce qui a été écarté**.
Elles sont rédigées en français (le code et le README sont en anglais).

| N° | Décision | Statut |
|---|---|---|
| [0001](0001-pi-typescript.md) | TypeScript + Pi ; pas de LangChain ; LangGraph différé | Acceptée |
| [0002](0002-cerveau-local-sentinelle.md) | Le cerveau vit sur le Mac, un petit VPS sert de sentinelle sans contenu | Acceptée |
| [0003](0003-routage-des-modeles.md) | Le contenu des mails ne quitte jamais le modèle local ; s'il est indisponible, on attend | Acceptée |
| [0004](0004-propositions-et-validation.md) | L'agent propose, l'humain valide, un exécuteur sans IA agit | Acceptée |
| [0005](0005-injection-par-les-mails.md) | Casser la « trifecta mortelle » par construction | Acceptée |
| [0006](0006-interfaces.md) | Page web installable (PWA) pour lire et valider ; Telegram pour le chat et les compteurs | Acceptée |
| [0007](0007-classement-et-alertes.md) | Classement en 3 cases + « À trier », règles d'abord ; alertes groupées | Acceptée |
| [0008](0008-journal-et-etats.md) | Un journal d'événements append-only, source des états affichés | Acceptée |
| [0009](0009-conformite-executable.md) | Le registre des traitements est un fichier que le code applique | Acceptée |
| [0010](0010-tests-et-jeux-de-mails.md) | Boîtes de test, jeu de mails fictifs, tests adversariaux | Acceptée |
| [0011](0011-depot-public.md) | Un dépôt public se pense dès le premier commit | Acceptée |
| [0012](0012-memoire-du-courrier.md) | Ce qu'Iris retient d'un mail : des clés, pas des adresses, 90 jours | Acceptée |
| [0013](0013-qui-accepte.md) | Seule la page peut accepter : acceptation signée, états clos définitifs | Acceptée |
| [0014](0014-authentification-expediteur.md) | Un « client » doit être authentifié par notre propre serveur | Acceptée |
| [0015](0015-ouverture-de-la-vraie-boite.md) | Ouvrir la vraie boîte aux brouillons et aux envois, en deux crans datés | Acceptée |
| [0016](0016-tous-les-dossiers.md) | Iris lit tous les dossiers de la boîte, et suit un mail déplacé | Acceptée |
| [0017](0017-cto-conseiller-local.md) | Le CTO, un conseiller technique local qui n'agit jamais | Acceptée |
| [0018](0018-iris-sous-launchd.md) | Iris lancée par launchd, relancée seulement si elle plante, une seule à la fois | Acceptée |
| [0019](0019-services-sous-launchd.md) | Le serveur, le bot et la page lancés par launchd ; le jeton de la page ne passe plus par la console | Acceptée |
| [0020](0020-cto-en-service.md) | Le CTO devient un service local, que la page interroge | Acceptée |
| [0021](0021-outils-de-lecture-du-cto.md) | Le CTO lit le code avec trois outils de lecture seule, et relit une branche | Acceptée |
| [0022](0022-conformite-verifiee-par-le-code.md) | La concordance des registres, du cadre, du code et de la documentation est vérifiée par le code | Acceptée |
| [0023](0023-verrou-repris-apres-coupure.md) | Le verrou d'instance est surveillé, et repris après une coupure de la base | Acceptée |
| [0024](0024-veille-du-cto.md) | La veille du CTO : un programme à part, des flux publics, le modèle local | Acceptée |
| [0025](0025-agent-securite.md) | L'agent sécurité : des contrôles sans IA, des constats suivis, le CTO qui pilote | Acceptée |
| [0026](0026-delegations-et-carnet-de-confiance.md) | Délégations et carnet de confiance ; la fusion par mon bouton | Acceptée |
| [0027](0027-actions-sur-les-serveurs.md) | Agir sur les serveurs : un catalogue fermé, mon bouton, des garde-fous sur le serveur | Acceptée |
| [0028](0028-ollama-sert-le-modele-local.md) | Ollama sert le modèle local, à l'écoute du Mac seul ; deux filets contre son cloud | Acceptée |
| [0029](0029-courrier-de-masse.md) | Le courrier de masse va en « Bruit », par ses en-têtes ; une règle client l'emporte | Acceptée |
| [0030](0030-masse-d-un-domaine-administratif.md) | Le courrier de masse d'un domaine administratif va au modèle, plafonné à « Administratif » | Acceptée |
| [0031](0031-case-missions.md) | La case « Missions » : les alertes des plateformes, par l'adresse exacte de l'expéditeur | Acceptée |
| [0032](0032-agent-prospection.md) | L'agent prospection : la veille des missions, un tableau, aucun droit d'agir | Acceptée |
| [0033](0033-contexte-du-cto-selon-la-question.md) | Le contexte du CTO : un socle, une carte, et les documents de la question | Acceptée |
| [0034](0034-cartes-candidature.md) | Les cartes « Candidature », créées depuis les confirmations des plateformes | Acceptée |
| [0035](0035-plan-de-maintenance.md) | Le plan de maintenance : un récapitulatif, une validation, des gestes enchaînés | Acceptée |
| [0036](0036-confirmation-signee-des-actions.md) | Ma confirmation d'une action sur un serveur est signée par le bot, vérifiée par l'opérateur | Acceptée |
| [0037](0037-page-compilee-servie-par-l-api.md) | La page compilée, servie par le serveur de l'API | Acceptée |
| [0038](0038-proprietaire-sans-super-utilisateur.md) | Le propriétaire de la base n'est plus super-utilisateur | Acceptée |
| [0039](0039-mesures-du-parc.md) | Les mesures du parc : charge, mémoire, disques et machines virtuelles | Acceptée |
| [0040](0040-ronde-de-cenacle.md) | La ronde de Cénacle : ses propres bulletins, sans Legion | Acceptée |
| [0041](0041-rappels.md) | Les rappels : poser, garder l'heure, faire sonner, sans Legion | Acceptée |
| [0042](0042-agenda.md) | L'agenda : lu à la demande, jamais retenu, sans Legion | Acceptée |
| [0043](0043-veille-des-sauvegardes.md) | La veille des sauvegardes : lue par la ronde, sans root, sans Legion | Acceptée |
| [0044](0044-copie-de-la-base.md) | La copie de la base : ce qui ne se relit pas, chiffré, hors du Mac | Acceptée |
| [0045](0045-configurations-du-homelab.md) | Les configurations du homelab : rapatriées de Legion, à l'identique, sans vrai nom | Acceptée |
| [0046](0046-retrait-de-legion.md) | Le retrait de Legion : sa confiance révoquée, ses traces retirées, ses données tranchées | Acceptée |
| [0047](0047-mesure-de-la-maison.md) | La mesure de la maison : un verdict de plus pour la ronde, lu sans aucun autre droit | Acceptée |
| [0048](0048-liaison-avec-la-maison.md) | La liaison avec la maison : je confie un travail, je lis où il en est | Acceptée |
| [0049](0049-redaction-depuis-un-mail.md) | Une demande à la maison rédigée depuis un mail, par le modèle local, relue par moi | Acceptée |
| [0050](0050-attentes-de-la-maison.md) | Ce qui m'attend dans la maison : la liaison me prévient | Acceptée |
| [0051](0051-sauvegarde-et-magasin-de-la-maison.md) | La sauvegarde et le magasin de la maison : deux verdicts de plus pour la ronde | Acceptée |
| [0052](0052-pare-feu-des-vps.md) | Le pare-feu des deux VPS : le port 22 fermé à Internet, ouvert au tailnet | Acceptée |
| [0053](0053-tableau-de-la-maison.md) | Le tableau de la maison : ses coûts, ses tickets et ses alertes dans l'onglet « Maison » | Acceptée |
| [0054](0054-alertes-qui-tiennent.md) | Des alertes qui tiennent : une machine muette ne ferme rien, un rappel à trois jours, des messages jamais coupés | Acceptée |

Les règles dures qui s'appliquent à tout le code sont dans [`../charte.md`](../charte.md).
