#!/usr/bin/env bash
# Copy book-library's format (types and cover colours) at a named git ref into src/format/.
#   npm run format:pull format-v1
# The format belongs to book-library; nothing in src/format/ is edited here.
set -euo pipefail
ref="${1:?usage: pull-format.sh <git ref, e.g. format-v1>}"
lib="${BOOK_LIBRARY:-$HOME/dev/book-library}"
here="$(cd "$(dirname "$0")/.." && pwd)"
commit="$(git -C "$lib" rev-parse "$ref^{commit}")"
for f in types.ts cover.ts; do
  git -C "$lib" show "$commit:format/$f" > "$here/src/format/$f"
done
cat > "$here/src/format/FORMAT_PIN" <<PIN
book-library format, copied by scripts/pull-format.sh
ref: $ref
commit: $commit
files: types.ts cover.ts
PIN
echo "src/format is now book-library $ref ($commit). Run: npm test"
