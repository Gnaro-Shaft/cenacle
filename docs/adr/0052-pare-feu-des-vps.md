# ADR-0052 — Le pare-feu des deux VPS : le port 22 fermé à Internet, ouvert au tailnet

**Statut** : acceptée (2026-12-04) — plan validé par le responsable le 04/12, pour les deux VPS seulement ; s'ajoute aux configurations du homelab (ADR-0045), au même régime ; laisse fail2ban en place (`deploy/homelab/fail2ban/`)

## Contexte

Les deux VPS — celui du bot et celui du site public — sont les seules machines du parc exposées à Internet. Leur port 22 y est ouvert. fail2ban y bannit depuis le 24/09/2026 : en mode `aggressive`, 1010 échecs reconnus en 24 h sur le VPS du site public (relevé du 20/11). Mais fail2ban **réagit** : il bannit après quatre échecs. Les tentatives arrivent toujours, une adresse lente passe sous le seuil, et une faille de `sshd` serait exposée à tout Internet.

Le 04/12, le CTO (modèle local, avis à vérifier) a classé en premier conseil un pare-feu en amont de fail2ban. Ce qui le rend possible sans rien perdre :

- **Cénacle ne passe jamais par le port 22 public.** La ronde, l'opérateur et les bulletins joignent les VPS par leur nom du tailnet (`parc.local.toml`, `serveurs.local.toml`).
- **Les ports publics, relevés par la ronde le 04/12** : sur le VPS du bot, tcp/22, tcp/5403, udp/41641 (Tailscale), udp/68 (DHCP) ; sur celui du site public, tcp/22, tcp/80, tcp/443, udp/443, udp/41641, udp/68.
- **Un précédent** : `deploy/homelab/mnemo/fermer-au-reseau-local` ferme des ports, puis le prouve depuis une machine témoin.

Les quatre machines de la maison ne sont pas joignables depuis Internet : elles ne sont pas concernées.

## Décision

1. **nftables, une seule configuration pour les deux VPS** (Ubuntu et Debian 12), comme pour fail2ban : une configuration unique se relit, deux divergent. Elle vit dans `deploy/homelab/parefeu/`.

2. **Une table à elle, `inet cenacle_parefeu`, jamais `flush ruleset`.** fail2ban et Tailscale posent leurs propres règles : tout vider les effacerait. Le fichier ne touche que sa table, et il la remplace d'un bloc (une transaction de `nft`) : le reposer ne double rien. `inet` couvre IPv4 et IPv6 ensemble.

3. **En entrée, tout est refusé, sauf** : la boucle locale ; les connexions déjà établies ; l'interface `tailscale0`, entière ; ICMP et ICMPv6 (IPv6 en a besoin pour fonctionner) ; et les ports ouverts de **ce** VPS. Les refus sont comptés, sans adresse.

4. **La liste des ports ouverts vit sur le VPS**, dans un seul fichier, `/etc/parefeu-cenacle/ouverts.nft`, écrit à la main d'après `ouverts.exemple.nft` — comme `ignorer.local` pour fail2ban. La pose **refuse** un fichier qui porterait autre chose que des ports, ou qui ouvrirait tcp/22 à Internet.

5. **Ne jamais se fermer dehors.** `poser-parefeu` refuse, avant de rien poser :
   - si sa propre session SSH n'arrive pas par le tailnet (sinon il couperait la branche sur laquelle il est assis) ;
   - si `tailscale0` n'existe pas ;
   - si Docker est présent : les ports qu'il publie contournent la chaîne d'entrée, le pare-feu donnerait une fausse assurance.

   Puis il pose **avec un retour automatique** : sans confirmation sous 5 minutes, l'état d'avant revient seul. La confirmation vient d'une **nouvelle** connexion SSH, ouverte depuis le Mac par le tailnet, sans réutiliser la première.

6. **Au démarrage, par une unité à elle**, `parefeu-cenacle.service`, avant le réseau et après `nftables.service` — dont la configuration Debian par défaut commence par `flush ruleset` et effacerait la table si elle passait après.

7. **Prouvé depuis l'extérieur.** `eprouver-parefeu.sh` essaie le port 22 de chaque adresse publique du VPS **depuis l'autre VPS**, une seule fois, sans authentification. Le contrôle : le VPS répond au ping. S'il ne répond pas, l'épreuve ne juge pas (« rien à juger ») plutôt que de prendre l'injoignable pour un refus.

8. **fail2ban reste**, en seconde ligne : si le pare-feu tombe, il bannit comme avant. Il ne verra presque plus d'échecs ; son épreuve dira « rien à juger ». C'est attendu.

9. **Aucune donnée de personne, aucune IA, aucun tiers nouveau.** Les règles ne gardent aucune adresse ; le compteur des refus n'est qu'un nombre. Rien n'est ajouté au registre des traitements.

10. **Tests adversariaux** (`packages/homelab/src/parefeu*.adversarial.test.ts`), sur le vrai `nft`, dans un Debian jetable avec de vrais espaces réseau : le port 22 refusé depuis « Internet », ouvert depuis « le tailnet », les ports listés ouverts, en IPv4 et en IPv6 ; les tables des autres intactes ; une repose qui ne double rien ; chaque refus de la pose ; le retour automatique, sans confirmation ; la liste des ports qui ouvrirait le 22.

## Points à trancher avant la pose

- **tcp/5403 sur le VPS du bot** : ouvert à Internet, introuvable dans le dépôt. Le garder ouvert, ou le fermer, se décide en écrivant `ouverts.nft` sur ce VPS.
- **Docker sur un VPS** : la pose le détecte et refuse. Si l'un des deux en porte, il faudra une décision à part.
- **L'accès hors du tailnet** : une fois le 22 fermé, un appareil hors du tailnet n'entre plus. Le secours reste la console de l'hébergeur.
- **Qui pose** : la pose demande un compte avec `sudo` sur le VPS, que Cénacle n'a pas. Elle se fait de ma main (ADR-0045, point 7).

## Conséquences

- **Le port 22 n'est plus visible d'Internet** sur les deux VPS ; fail2ban n'a presque plus rien à bannir.
- **La ronde ne change pas** : elle lit les ports en écoute, pas le pare-feu ; `sshd` écoute toujours sur toutes les interfaces.
- **Un fichier de plus à écrire sur chaque VPS**, avant la pose. Un port ajouté plus tard sur un VPS devra y être ajouté aussi, sinon il restera fermé à Internet — c'est le comportement voulu.
- **Si Tailscale tombe**, plus de SSH vers les VPS, sauf la console de l'hébergeur. Le pare-feu échange une surface d'attaque contre cette dépendance.

## Alternatives écartées

- **`ufw`** : présent sur Ubuntu, absent de Debian 12 ; deux outils pour deux VPS. Et il réécrit ses propres chaînes à sa façon.
- **Le pare-feu du panneau de l'hébergeur** : il ne se versionne pas, ne s'éprouve pas dans un test, et ne connaît pas le tailnet.
- **Déplacer `sshd` sur un autre port** : cache le port aux scans de masse, ne le ferme pas.
- **Lier `sshd` à l'adresse du tailnet seulement** : `sshd` ne démarrerait plus si Tailscale démarre après lui. Le pare-feu ferme sans toucher `sshd`.
