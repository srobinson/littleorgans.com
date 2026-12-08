# The site's build: copies what the site serves into dist/, and nothing else.
# vercel.json's buildCommand runs it (sh build.sh); the Pages release runs that command from a
# git archive of the release commit (hosting/part2/rebuild-pages.sh). sightline/ holds the home's
# sources and is never copied: the home is index.html, its runtime files are assets/sightline/.
set -eu
rm -rf dist
mkdir -p dist/assets/room
cp -R writing index.html 404.html favicon.ico apple-touch-icon.png dist/
cd assets
out=../dist/assets
cp -R fonts logo share sightline *.css $out/
cp room/*.svg $out/room/
rm -f ../dist/writing/sources.md
