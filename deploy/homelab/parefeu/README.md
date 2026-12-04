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
3. **arme un retour automatique**, puis pose, et active l'unité ;
4. ouvre une **nouvelle** connexion SSH — jamais une connexion partagée, qui passerait même si le chemin était coupé. Par elle, il vérifie ce qui est chargé, puis confirme.

Sans confirmation sous 5 minutes (`PAREFEU_DELAI`, en secondes), l'état d'avant revient seul : l'ancienne table, ou aucune. La trace de ce qui a été défait reste dans `/var/lib/parefeu-cenacle/retour-<date>/` ; celle d'une pose confirmée, dans `avant-<date>/`.

## Éprouver

**Que la table soit chargée ne prouve pas que le port est fermé.** Ce qui compte est ce que voit Internet :

```bash
deploy/homelab/parefeu/eprouver-parefeu.sh <compte@vps> <compte@autre-vps>
```

L'autre VPS sert de témoin. Pour chaque adresse publique du VPS, lue sur lui : le contrôle d'abord — le VPS répond-il au ping du témoin ? Sinon, rien à juger. Puis **une** connexion au port 22, sans authentification.

- fermé partout où l'on a pu juger : code 0 ;
- le 22 répond : **ECHEC**, code 1 ;
- aucune adresse joignable depuis le témoin : « rien à juger », code 3. Jamais « fermé ».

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
