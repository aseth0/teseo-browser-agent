#!/bin/sh
# Looks for anything that could be a key, a token or a private key, by the shapes providers give them, and for
# files that hold such things by their names (a private key, a keystore, an environment file, a packed extension).
#   scripts/scan-secrets.sh <folder>   every file under it: the tree scripts/publish-public.sh is about to publish
#   scripts/scan-secrets.sh            the files git tracks here: scripts/security.sh, on every check
# Prints where each one is (the file, and the line for a text), never what was found, and fails; says nothing and
# succeeds when there is none. Binary files are not read, only named. A test's stand-in key must not look like a
# real one: `sk-test`, not twenty characters after `sk-`.
set -eu

dir=${1:-}
[ -z "$dir" ] || [ -d "$dir" ] || { echo "$dir is not a folder." >&2; exit 2; }

# One shape a line, its name first. Each starts at a word's start, so that a longer word that holds it is not one.
B='(^|[^A-Za-z0-9_-])'
SHAPES="private key|-----BEGIN ([A-Z0-9]+ )*PRIVATE KEY-----
OpenAI-style key|${B}sk-[A-Za-z0-9_-]{20,}
GitHub token|${B}(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})
GitLab token|${B}glpat-[A-Za-z0-9_-]{20,}
AWS access key|${B}(AKIA|ASIA)[0-9A-Z]{16}
Google API key|${B}AIza[0-9A-Za-z_-]{35}
Slack token|${B}xox[abposr]-[A-Za-z0-9-]{10,}
Groq key|${B}gsk_[A-Za-z0-9]{20,}
Hugging Face token|${B}hf_[A-Za-z0-9]{30,}
npm token|${B}npm_[A-Za-z0-9]{36}
Stripe key|${B}[rs]k_live_[A-Za-z0-9]{20,}
JSON Web Token|${B}eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}
registry token|_authToken[[:space:]]*=[[:space:]]*[^\$[:space:]]"
# By name: the files themselves, whatever they hold.
NAMES='(^|/)(id_(rsa|dsa|ecdsa|ed25519)[^/]*|[^/]*\.(pem|p12|pfx|jks|keystore|crx)|\.env(\.[^/]*)?|\.netrc|credentials\.json)$'

# The files looked at, one a line, as the places are shown: relative to the folder, or to the repository.
files() {
  if [ -n "$dir" ]; then (cd "$dir" && find . -type f ! -path './.git/*' ! -path './node_modules/*' | sed 's|^\./||')
  else git ls-files; fi
}
# The lines of the files that match one shape, as file:line.
matches() {
  if [ -n "$dir" ]; then (cd "$dir" && grep -rIEn --exclude-dir=.git --exclude-dir=node_modules -e "$1" . | cut -d: -f1,2 | sed 's|^\./||')
  else git ls-files -z | xargs -0 grep -IEn -e "$1" -- | cut -d: -f1,2; fi
}

found=0
named=$(files | grep -E "$NAMES" || true)
if [ -n "$named" ]; then
  found=1
  echo "$named" | sed 's/^/  a file that holds keys by its name: /' >&2
fi
echo "$SHAPES" | while IFS='|' read -r name shape; do
  at=$(matches "$shape" || true)
  [ -z "$at" ] || echo "$at" | sed "s/^/  $name: /"
done >"${TMPDIR:-/tmp}/scan-secrets.$$"
if [ -s "${TMPDIR:-/tmp}/scan-secrets.$$" ]; then
  found=1
  cat "${TMPDIR:-/tmp}/scan-secrets.$$" >&2
fi
rm -f "${TMPDIR:-/tmp}/scan-secrets.$$"

if [ "$found" = 1 ]; then
  echo "What could be a secret was found${dir:+ in $dir} (above: where, not what)." >&2
  exit 1
fi
