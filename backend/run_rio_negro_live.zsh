#!/bin/zsh
# Uses the environment, a private local config, or macOS Keychain.
unsetopt XTRACE VERBOSE
setopt ERR_EXIT NO_UNSET
umask 077
cd -- "${0:A:h}/.."
config=.env.gravelworks.local
prefix='GRAVELWORKS_OPENAI_API_KEY='
valid_local_key() {
  [[ "$1" == sk-* && "$1" != *[^a-zA-Z0-9_-]* ]]
}
work=backend/fixtures/rio_negro_astra_work.json
owner=data/Rio-Negro_y_Chaiten/GravelWorks-MercadoPublico/656-33-O125_Rio-Negro/mandante
result_prefix=rio-negro-astra-live
args=()
engine=backend/astra_baseline.py
args+=(--live)
if [[ "${1:-}" == --configure ]] && (( $# == 1 )); then
  if ! git check-ignore -q -- "$config" || [[ -e "$config" || -L "$config" ]]; then
    print -ru2 -- "No se sobrescribió ni creó $config: existe o Git no lo ignora."
    exit 1
  fi
  read -rs 'key?Clave API de GravelWorks: ' || exit 1
  print
  if ! valid_local_key "$key"; then
    print -ru2 -- "La entrada no tiene formato de clave OpenAI."
    exit 1
  fi
  ( unsetopt CLOBBER; print -r -- "$prefix$key" > "$config" )
  print -r -- "Configuración guardada en $config (ignorada por Git)."
  exit 0
elif [[ "${1:-}" == --work ]] && (( $# == 2 )); then
  work="$2"
elif [[ "${1:-}" == --boldos || "${1:-}" == --boldos-rich || "${1:-}" == --boldos-staged ]] && (( $# == 1 )); then
  owner=data/Hackathon/Parque_Los_Boldos/parque_los_boldos_mandante
  work="$owner/encargo_sin_cantidades.json"
  result_prefix=parque-los-boldos-astra-live
  if [[ "$1" == --boldos-rich ]]; then
    result_prefix=parque-los-boldos-v2-astra-live
    args+=(--rich)
  elif [[ "$1" == --boldos-staged ]]; then
    result_prefix=parque-los-boldos-staged-astra-live
    engine=backend/staged_takeoff.py
    args=()
  fi
elif [[ "${1:-}" == --boldos-resume ]] && (( $# == 2 )); then
  owner=data/Hackathon/Parque_Los_Boldos/parque_los_boldos_mandante
  work="$owner/encargo_sin_cantidades.json"
  result_prefix=parque-los-boldos-resumed-astra-live
  engine=backend/staged_takeoff.py
  args=(--resume "$2")
elif (( $# != 0 )); then
  print -ru2 -- "Uso: zsh backend/run_rio_negro_live.zsh [--configure | --work encargo.json | --boldos | --boldos-rich | --boldos-staged | --boldos-resume resultado.json]"
  exit 2
fi
if [[ ! -d "$owner" ]]; then
  print -ru2 -- "No se encontró la carpeta de planos del mandante."
  exit 1
fi
key="${GRAVELWORKS_OPENAI_API_KEY:-}"
if [[ -z "$key" && ( -e "$config" || -L "$config" ) ]]; then
  if [[ ! -f "$config" || -L "$config" ]] ||
     ! git check-ignore -q -- "$config" ||
     ! IFS= read -r line < "$config" ||
     [[ "$line" != "$prefix"* ]] ||
     ! valid_local_key "${line#"$prefix"}"; then
    print -ru2 -- "Configuración local inválida o no ignorada por Git: $config."
    exit 1
  fi
  key="${line#"$prefix"}"
elif [[ -z "$key" ]]; then
  if ! key=$(/usr/bin/security find-generic-password -s 'GravelWorks OpenAI API' -a 'gravelworks' -w) || [[ -z "$key" ]]; then
    print -ru2 -- "Sin clave. Ejecuta el comando con --configure para guardarla localmente."
    exit 1
  fi
fi
mkdir -p data/_eval
out=$(mktemp "data/_eval/$result_prefix.XXXXXX")
trap 'rm -f -- "$out"' EXIT
if GRAVELWORKS_OPENAI_API_KEY="$key" python3 -B "$engine" \
    "$work" --owner-root "$owner" "${args[@]}" > "$out"; then
  trap - EXIT
  print -r -- "Itemizado guardado en $out"
else
  exit 1
fi
