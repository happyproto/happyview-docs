#!/usr/bin/env bash
# Checks that a deployed copy of the site serves the pages readers and tools
# actually request. Usage: scripts/smoke-check.sh BASE_URL [SECONDS]
#
# BASE_URL has no trailing slash, e.g. https://happyview.dev or
# https://sites.wisp.place/happyview.dev/happyview-docs. wisp.place answers
# every path with 503 "Site is updating" for a minute or so after a deploy,
# and when a download fails it keeps the last build live until a retry hours
# later. So the whole set is retried every 15 seconds for up to SECONDS
# (default 300), and with BUILD_ID set, / must name it in its hv-build meta
# tag.
set -uo pipefail

base="${1:?usage: smoke-check.sh BASE_URL [SECONDS]}"
base="${base%/}"
limit="${2:-300}"

# Each check is "path|expected". An expected value of "301 <url>" means the
# path must answer that redirect itself, after following any 307 or 308 that
# keeps the same path on another host: wisp.place now sends its path-style
# sites.wisp.place URLs to a per-site subdomain that way. Anything else is
# text that the page must contain after following redirects, which must end
# in a 200.
checks=(
  "/|<title>HappyView: an open-source AppView for atproto"
  "/docs|<title>Introduction | HappyView"
  "/docs/|<title>Introduction | HappyView"
  "/docs/guides/backfill|<title>Backfill | HappyView"
  "/docs/guides/backfill/|<title>Backfill | HappyView"
  "/llms.txt|# HappyView"
  "/sitemap-index.xml|<sitemapindex"
  "/guides/backfill|301 https://v2.happyview.dev/guides/backfill"
)
if [ -n "${BUILD_ID:-}" ]; then
  checks+=("/|<meta name=\"hv-build\" content=\"$BUILD_ID\">")
fi

updating=0
stale=0

run_checks() {
  local failed=0 entry path expected body result live
  updating=0
  stale=0
  for entry in "${checks[@]}"; do
    path="${entry%%|*}"
    expected="${entry#*|}"
    if [[ "$expected" == "301 "* ]]; then
      url="$base$path"
      for _ in 1 2 3; do
        result=$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' --max-time 15 "$url" 2>&1 || true)
        case "$result" in
          "307 "*"$path" | "308 "*"$path") url="${result#* }" ;;
          *) break ;;
        esac
      done
      if [ "${result%% *}" = "503" ]; then
        echo "  wait $path: wisp is still updating the site (HTTP 503)"
        updating=1
        failed=1
      elif [ "$result" = "$expected" ]; then
        echo "  ok   $path -> $result"
      else
        echo "  FAIL $path: expected $expected, got $result"
        failed=1
      fi
    else
      body=$(mktemp)
      result=$(curl -sS -L --max-redirs 3 -o "$body" -w '%{http_code}' --max-time 15 "$base$path" 2>&1 || true)
      if [ "$result" = "503" ] || grep -qF 'Site is updating' "$body"; then
        echo "  wait $path: wisp is still updating the site (HTTP $result)"
        updating=1
        failed=1
      elif [ "$result" = "200" ] && grep -qF -- "$expected" "$body"; then
        echo "  ok   $path -> 200"
      elif [ "$result" = "200" ] && [[ "$expected" == '<meta name="hv-build"'* ]]; then
        live=$(grep -o '<meta name="hv-build" content="[^"]*"' "$body" | sed 's/.*content="//; s/"$//' || true)
        echo "  wait $path: serves build ${live:-(none)}, not $BUILD_ID"
        stale=1
        failed=1
      elif [ "$result" = "200" ]; then
        echo "  FAIL $path: 200, but the page doesn't contain \"$expected\""
        failed=1
      else
        echo "  FAIL $path: HTTP $result"
        failed=1
      fi
      rm -f "$body"
    fi
  done
  return $failed
}

attempt=0
while true; do
  attempt=$((attempt + 1))
  echo "Attempt $attempt at ${SECONDS}s against $base"
  if run_checks; then
    exit 0
  fi
  [ $((SECONDS + 15)) -le "$limit" ] || break
  sleep 15
done

if [ "$stale" = 1 ]; then
  echo "::error::wisp is still serving the previous build at $base after ${SECONDS}s (expected hv-build $BUILD_ID)"
elif [ "$updating" = 1 ]; then
  echo "::error::$base still says the site is updating after ${SECONDS}s"
else
  echo "::error::$base failed the smoke check after ${SECONDS}s"
fi
exit 1
