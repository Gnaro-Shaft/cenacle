# Le pare-feu des deux VPS

Le port 22 des deux VPS fermé à Internet, ouvert au tailnet ([ADR-0052](../../../docs/adr/0052-pare-feu-des-vps.md)). Le reste de ce que chaque VPS sert à Internet reste ouvert : c'est sa liste, écrite sur lui.

fail2ban reste en place, en seconde ligne (`../fail2ban/`). Il ne verra presque plus d'échecs ; son épreuve dira « rien à juger ». C'est attendu.

## Ce qui passe

Une table nftables à elle, `inet cenacle_parefeu`. En entrée, tout est refusé, sauf :

- la boucle locale, et les connexions déjà établies ;
- l'interface `tailscale0`, entière : la ronde, l'opérateur, moi ;
- ICMP et ICMPv6 : IPv6 ne fonctionne pas sans ;
- les ports de **ce** VPS, dans `/etc/parefeu-cenacle/ouverts.nft`.

Les refus sont comptés (`nft list table inet cenacle_parefeu`, la ligne `comment "refus"`), sans aucune adresse.

## Les pièges

**Jamais `flush ruleset`.** fail2ban et Tailscale posent leurs propres règles. Tout vider les effacerait, sans rien dire. Le fichier ne touche que sa table, et la remplace d'un bloc : le reposer ne double rien.

**`nftables.service` passe avant.** Sa configuration Debian par défaut commence par `flush ruleset`. L'unité `parefeu-cenacle.service` est donc rangée après lui. Mais un `systemctl restart nftables`, plus tard, effacerait ce pare-feu — et fail2ban. La pose le signale s'il est actif.

**Docker contourne la chaîne d'entrée.** Les ports qu'il publie passent par d'autres chemins. La pose refuse un VPS qui porte Docker : le pare-feu y donnerait une fausse assurance.

**Ne pas couper la branche sur laquelle on est assis.** La pose refuse si sa propre session SSH n'arrive pas par le tailnet.

**nft lit un zéro en tête en octal.** `026`, pour lui, c'est 22. La pose refuse tout port écrit avec un zéro en tête, même un `080` sans danger.

**Au démarrage, nft ne relit pas les garde-fous.** Un `ouverts.nft` modifié à la main après la pose n'est plus contrôlé. S'il porte une faute, nft refuse tout le fichier : le VPS démarre **sans** pare-feu, port 22 ouvert, fail2ban seul. C'est le sens choisi : ouvert plutôt qu'enfermé dehors. Après toute modification, reposer avec `poser-parefeu`.

**udp/68, le DHCP.** Sans lui, un VPS qui prend son adresse par DHCP la perdrait au renouvellement, des heures après la pose. La pose avertit s'il manque.

## Poser

**D'abord, sur le VPS**, sa liste de ports, d'après `ouverts.exemple.nft` :

```bash
sudo install -d -m 755 /etc/parefeu-cenacle
sudoedit /etc/parefeu-cenacle/ouverts.nft
```

Rien d'autre que des lignes `add element inet cenacle_parefeu tcp_ouverts { … }` (ou `udp_ouverts`) et des commentaires. Jamais tcp/22. Le fichier et son dossier sont à root, écrits par lui seul : nft les charge en root à chaque démarrage.

Pour chaque port que la ronde voit ouvert à Internet (`ports` dans `parc.local.toml`, sans le préfixe `tailnet/` ni `local/`), se demander : doit-il rester ouvert ? Un port oublié restera fermé à Internet — c'est voulu, mais c'est à savoir.

**Puis, depuis le Mac**, à la racine du dépôt, **par le nom du tailnet du VPS** :

```bash
deploy/homelab/parefeu/poser-parefeu <compte@vps>
```

Le compte a `sudo` sans mot de passe, comme pour fail2ban. Le script :

1. refuse, avant de rien poser : une session hors du tailnet, pas de `tailscale0`, Docker, une pose qui attend déjà, un `ouverts.nft` qui porte autre chose que des ports, ouvre tcp/22, ou s'écrit par un autre que root ;
2. fait juger le nouveau pare-feu par nft (`nft -c`) ;
3. **arme un retour automatique**, puis charge le pare-feu — sans rien écrire pour le démarrage ;
4. ouvre une **nouvelle** connexion SSH — jamais une connexion partagée, qui passerait même si le chemin était coupé. Par elle, il vérifie ce qui est chargé, écrit le pare-feu pour le démarrage, active l'unité, puis confirme.

Sans confirmation sous 5 minutes (`PAREFEU_DELAI`, en secondes), l'état d'avant revient seul : l'ancienne table, ou aucune. Si l'ancienne table ne revient pas, la table est retirée : ouvert plutôt qu'enfermé dehors. La confirmation et le retour prennent le même verrou : jamais les deux à la fois.

**Un redémarrage pendant l'attente** repart de l'état d'avant : rien n'était écrit pour le démarrage. Le retour, lui, ne survit pas au redémarrage, et `en-attente` reste : la pose suivante le refuse. Le retirer à la main (`sudo rm -r /var/lib/parefeu-cenacle/en-attente`), puis reposer. La trace de ce qui a été défait reste dans `/var/lib/parefeu-cenacle/retour-<date>/` ; celle d'une pose confirmée, dans `avant-<date>/`.

## Éprouver

**Que la table soit chargée ne prouve pas que le port est fermé.** Ce qui compte est ce que voit Internet :

```bash
deploy/homelab/parefeu/eprouver-parefeu.sh <compte@vps> <compte@autre-vps>
```

L'autre VPS sert de témoin. Pour chaque adresse publique du VPS, lue sur lui : le contrôle d'abord — le VPS répond-il au ping du témoin ? Sinon, rien à juger. Puis **une** connexion au port 22, sans authentification.

- fermé sur **chaque** adresse publique : code 0 ;
- le 22 répond : **ECHEC**, code 1 ;
- une adresse au moins n'a pas pu être jugée — souvent l'IPv6, quand le témoin n'en a pas : code 3, avec ce qui a été jugé. Jamais « fermé » pour ce qui ne l'a pas été.

« Fermé » peut aussi venir d'ailleurs : un bannissement du témoin par fail2ban, un filtre de l'hébergeur. Avant d'y croire, vérifier sur le VPS que le témoin n'est pas banni : `sudo fail2ban-client banned <adresse du témoin>` doit répondre 0.

Si le pare-feu laissait passer cette connexion, fail2ban la compterait au plus une fois pour le témoin. Il en faut quatre pour bannir.

## Revenir en arrière

Sur le VPS :

```bash
sudo systemctl disable parefeu-cenacle.service
sudo nft delete table inet cenacle_parefeu
```

Le port 22 est rouvert à Internet ; fail2ban reprend la main. Si le tailnet est tombé et que SSH ne passe plus, la console de l'hébergeur reste le secours.

## Les tests

`packages/homelab/src/parefeu.adversarial.test.ts` et `parefeu-retour.adversarial.test.ts` éprouvent tout sur le vrai nft, dans un Debian jetable, avec de vrais espaces réseau : « dehors » joue Internet, « tailnet » le tailnet. Ce qui passe vraiment, en IPv4 et en IPv6 ; les tables des autres, et leurs bannissements, intacts ; une repose qui ne double rien ; chaque refus de la pose ; le retour automatique, qui remet la version d'avant et pas rien ; l'épreuve qui ne dit jamais « fermé » quand le témoin ne voit pas le VPS.
