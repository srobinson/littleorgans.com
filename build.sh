# The site's build: copies what the site serves into dist/, and nothing else.
# vercel.json's buildCommand runs it (sh build.sh); the Pages release runs that command from a
# git archive of the release commit (hosting/part2/rebuild-pages.sh). Every shipped file is already
# in its final form in the repo (minified, subset, versioned: tools/assets.py), so this only copies,
# once tools/assets.py --check has passed: every version current, no rule in _headers outside its
# generated block saying immutable or caching longer than a day, each .min.css its stylesheet
# minified (pinned esbuild through npm exec, so the build needs npm), and no page linking an
# unversioned file in a versioned folder. A file changed without the asset step would otherwise ship
# under its old URL, which browsers keep a year.
# sightline/, the stylesheet sources and assets/fonts/source/ are never copied: the home is
# index.html, its runtime files are assets/sightline/.
set -eu
python3 -I tools/assets.py --check
rm -rf dist
mkdir -p dist/assets/room dist/assets/fonts
cp -R writing index.html 404.html favicon.ico apple-touch-icon.png _headers _routes.json dist/
cd assets
out=../dist/assets
cp -R logo share sightline *.min.css $out/
cp fonts/*.woff2 fonts/OFL.txt $out/fonts/
cp room/one-job.svg room/briefing.svg room/wide.svg room/tall.svg room/short.svg room/square.svg $out/room/
rm -f ../dist/writing/sources.md
