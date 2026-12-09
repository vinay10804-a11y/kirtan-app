#!/bin/bash
# Downloads Sacinandana Swami's japa collections. Already-downloaded items are skipped.
#   • audio  → Kirtans/Japa/<Collection>/   (for offline listening in the app)
#   • MP4    → KC/Japa Videos/<Collection>/ (to watch offline on the Mac or phone)
#
#   tools/fetch-japa.sh [KirtansFolder]               # everything (./publish.sh --download)
#   tools/fetch-japa.sh [KirtansFolder] --soundcloud  # only Japa Inspirations and Living Name
#
# Japa Inspirations and Living Name Meditations play in the app's own player (owner, 9 Dec 2026:
# "download all of them and put them natively in the app … keep the exact same thumbnails"), so
# every ./publish.sh fetches any new ones from SoundCloud: small files (about 1 MB a minute),
# each with its SoundCloud artwork inside, which the build turns into its cover. The [id] in the
# file name links it to its entry in site/videos.json (title and place in the set).
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
KIRTANS="$(cd "$(dirname "$0")/../.." && pwd)/Kirtans"
ONLY_SC=0
for arg in "$@"; do
  case "$arg" in
    --soundcloud) ONLY_SC=1 ;;
    *) KIRTANS="$arg" ;;
  esac
done
AUDIO="$KIRTANS/Japa"
VIDEO="$(dirname "$KIRTANS")/Japa Videos"
mkdir -p "$AUDIO"

name='%(upload_date>%Y-%m-%d|undated)s %(title)s [%(id)s].%(ext)s'
quiet=(--ignore-errors --no-overwrites --quiet --progress --no-warnings)

audio() { # collection, then yt-dlp source args
  local col="$1"; shift
  yt-dlp "${quiet[@]}" -f 'bestaudio[ext=m4a]/bestaudio' -x --embed-thumbnail \
    --download-archive "$AUDIO/.downloaded.txt" -o "$name" -P "$AUDIO/$col" "$@"
}
video() {
  local col="$1"; shift
  mkdir -p "$VIDEO"
  yt-dlp "${quiet[@]}" -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b' --merge-output-format mp4 \
    --download-archive "$VIDEO/.downloaded.txt" -o "$name" -P "$VIDEO/$col" "$@"
}

if [ "$ONLY_SC" = 0 ]; then
  echo "→ Guided Japa: audio, then MP4 video (each session is roughly 1 GB at 720p)"
  audio "Guided Japa" --batch-file "$HERE/guided-japa.txt"
  video "Guided Japa" --batch-file "$HERE/guided-japa.txt"
fi

echo "→ Japa Inspirations (SoundCloud, audio only)"
audio "Japa Inspirations" "https://soundcloud.com/sacinandanaswami/sets/japa-inspirations"

echo "→ Living Name Meditations (SoundCloud, audio only)"
audio "Living Name Meditations" "https://soundcloud.com/sacinandanaswami/sets/meditations-from-the-living"

# yt-dlp exits non-zero when any single item fails (private/removed videos);
# the rest still downloaded, so don't stop the publish over it.
exit 0
