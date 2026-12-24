#!/usr/bin/env bash
# Checks that a deployed copy of the site serves the pages readers and tools
# actually request. Usage: scripts/smoke-check.sh BASE_URL [ATTEMPTS]
#
# BASE_URL has no trailing slash, e.g. https://happyview.dev or
# https://sites.wisp.place/happyview.dev/happyview-docs. A fresh deploy takes a
# moment to reach wisp.place's edge, so the whole set is retried every 15
# seconds, up to ATTEMPTS times (default 8). With BUILD_SHA set, / and /docs/
# must also name that commit in their hv-build meta tag, so a copy still
# serving the last deploy fails and is retried.
set -uo pipefail

base="${1:?usage: smoke-check.sh BASE_URL [ATTEMPTS]}"
base="${base%/}"
attempts="${2:-8}"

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
if [ -n "${BUILD_SHA:-}" ]; then
  checks+=(
    "/|<meta name=\"hv-build\" content=\"$BUILD_SHA\">"
    "/docs/|<meta name=\"hv-build\" content=\"$BUILD_SHA\">"
  )
fi

run_checks() {
  local failed=0 entry path expected body result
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
      if [ "$result" = "$expected" ]; then
        echo "  ok   $path -> $result"
      else
        echo "  FAIL $path: expected $expected, got $result"
        failed=1
      fi
    else
      body=$(mktemp)
      result=$(curl -sS -L --max-redirs 3 -o "$body" -w '%{http_code}' --max-time 15 "$base$path" 2>&1 || true)
      if [ "$result" = "200" ] && grep -qF -- "$expected" "$body"; then
        echo "  ok   $path -> 200"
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

for attempt in $(seq 1 "$attempts"); do
  echo "Attempt $attempt/$attempts against $base"
  if run_checks; then
    exit 0
  fi
  [ "$attempt" -lt "$attempts" ] && sleep 15
done

echo "::error::$base failed the smoke check after $attempts attempts"
exit 1
