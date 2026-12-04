#!/bin/bash
# Eprouver le pare-feu d'un VPS (ADR-0052) : depuis l'autre VPS, par Internet,
# son port 22 ne doit plus repondre.
#
#   deploy/homelab/parefeu/eprouver-parefeu.sh <compte@vps> <compte@temoin>
#
# Depuis le Mac. <temoin> : l'autre VPS. Il frappe aux adresses PUBLIQUES du
# VPS, lues sur lui par le tailnet (aucune dans le depot).
#
# Pour chaque adresse, le controle d'abord : le VPS repond-il au ping du
# temoin ? Sinon « ferme » voudrait seulement dire « injoignable » : rien a
# juger. Puis UNE connexion TCP au port 22, sans authentification. Si le
# pare-feu la laissait passer, fail2ban la compterait au plus une fois pour le
# temoin : il en faut quatre pour bannir.
#
# Codes : 0 ferme partout ou l'on a pu juger ; 1 ECHEC ; 2 usage ;
# 3 rien a juger (aucune adresse joignable depuis le temoin).
set -euo pipefail
export LC_ALL=C

COMPTE='^[a-z_][a-z0-9_-]*@[A-Za-z0-9._-]+$'
[ $# -eq 2 ] && [[ "$1" =~ $COMPTE ]] && [[ "$2" =~ $COMPTE ]] && [ "${1#*@}" != "${2#*@}" ] || {
    echo "usage : eprouver-parefeu.sh <compte@vps> <compte@temoin>  (deux machines differentes)" >&2
    exit 2
}
VPS="$1"
TEMOIN="$2"

ok()    { printf '  ok     %s\n' "$1"; }
info()  { printf '  --     %s\n' "$1"; }
echec() { printf '  ECHEC  %s\n' "$1" >&2; }

echo "-- le VPS, par une nouvelle connexion du tailnet --"
LIENS="$(ssh -o ControlMaster=no -o ControlPath=none -o ConnectTimeout=20 "$VPS" 'ip -o addr show scope global')" || {
    echec "le VPS ne repond pas par le tailnet"
    exit 1
}
ok "le VPS repond par le tailnet"
# Ses adresses publiques : ni le tailnet, ni un reseau prive.
PUBLIQUES="$(awk '$2 != "tailscale0" && ($3 == "inet" || $3 == "inet6") { sub(/\/.*/, "", $4); print $4 }' <<< "$LIENS" |
    grep -v -i -E '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.|f[cd][0-9a-f]{2}:)' || true)"
[ -n "$PUBLIQUES" ] || {
    info "le VPS n'a aucune adresse publique : rien a juger"
    exit 3
}

echo "-- depuis le temoin, par Internet --"
JUGEES=0
ECHECS=0
for a in $PUBLIQUES; do
    [[ "$a" =~ ^[0-9.]+$ || "$a" =~ ^[0-9A-Fa-f:]+$ ]] || {
        info "une adresse hors forme, laissee"
        continue
    }
    R="$(ssh "$TEMOIN" "bash -s -- $a" <<'TEMOIN'
A="$1"
ping -c 2 -W 3 "$A" >/dev/null 2>&1 || { echo injoignable; exit 0; }
if timeout 5 bash -c 'exec 3<>"/dev/tcp/$0/22"' "$A" 2>/dev/null; then echo ouvert; else echo ferme; fi
TEMOIN
)" || R=""
    case "$R" in
        ferme) ok "$a : le VPS repond au ping, pas son port 22"; JUGEES=$((JUGEES + 1)) ;;
        ouvert) echec "$a : le port 22 repond depuis Internet"; JUGEES=$((JUGEES + 1)); ECHECS=$((ECHECS + 1)) ;;
        injoignable) info "$a : pas de reponse au ping depuis le temoin — rien a juger" ;;
        *) echec "le temoin ne repond pas"; exit 1 ;;
    esac
done

[ "$ECHECS" -eq 0 ] || exit 1
[ "$JUGEES" -gt 0 ] || exit 3
echo "Ferme a Internet, sur $JUGEES adresse(s)."
