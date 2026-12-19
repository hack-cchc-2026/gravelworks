#!/bin/zsh
# Requires the user to create the GravelWorks item in macOS Keychain Access.
unsetopt XTRACE VERBOSE
setopt ERR_EXIT NO_UNSET
umask 077
cd -- "${0:A:h}/.."
owner=data/Rio-Negro_y_Chaiten/GravelWorks-MercadoPublico/656-33-O125_Rio-Negro/mandante
if [[ ! -d "$owner" ]]; then
  print -ru2 -- "No se encontraron los planos de Río Negro en data/."
  exit 1
fi
if ! key=$(/usr/bin/security find-generic-password -s 'GravelWorks OpenAI API' -a 'gravelworks' -w) || [[ -z "$key" ]]; then
  print -ru2 -- "No pude leer la clave del Llavero. Revisa el nombre, la cuenta y el permiso de acceso."
  exit 1
fi
mkdir -p data/_eval
out=$(mktemp data/_eval/rio-negro-astra-live.XXXXXX)
trap 'rm -f -- "$out"' EXIT
if GRAVELWORKS_OPENAI_API_KEY="$key" python3 -B backend/astra_baseline.py \
    backend/fixtures/rio_negro_astra_work.json --owner-root "$owner" --live > "$out"; then
  trap - EXIT
  print -r -- "Itemizado guardado en $out"
else
  exit 1
fi
