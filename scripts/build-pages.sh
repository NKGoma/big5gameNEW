#!/usr/bin/env bash
# Playtest site for GitHub Pages: the five games with development settings (study "dev", no log
# endpoint, so nothing is sent anywhere) and relative paths, plus a start page with links.
# Debug-capable (VITE_ALLOW_DEBUG) so ?version=B works in Wind Traveller; never a participant build
# (use `npm run build:research` for those). Output: _site/
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf _site
mkdir -p _site
for app in museum workshop festival kite taxi; do
  (cd "apps/$app" && npx tsc -p . && VITE_ALLOW_DEBUG=true npx vite build --base=./ --outDir "../../_site/$app" --emptyOutDir)
done
cp scripts/pages/index.html _site/index.html
touch _site/.nojekyll
echo "built _site/ (museum, workshop, festival, kite, taxi)"
