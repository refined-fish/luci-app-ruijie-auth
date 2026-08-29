#!/bin/sh
# SPDX-License-Identifier: GPL-2.0-only
# Rebuild this feed's index in an existing disposable OpenWrt/ImmortalWrt tree.
set -eu

if [ "$#" -lt 1 ] || [ "$#" -gt 2 ]; then
	echo "usage: $0 OPENWRT_ROOT [FEED_NAME]" >&2
	exit 2
fi

OPENWRT_ROOT=$(CDPATH= cd -- "$1" && pwd)
FEED_NAME=${2:-ruijie_auth}

[ -x "$OPENWRT_ROOT/scripts/feeds" ] || {
	echo "not an OpenWrt/ImmortalWrt build tree: $OPENWRT_ROOT" >&2
	exit 1
}
[ -d "$OPENWRT_ROOT/feeds/$FEED_NAME" ] || {
	echo "feed is not present at $OPENWRT_ROOT/feeds/$FEED_NAME; run scripts/feeds update first" >&2
	exit 1
}

(
	cd "$OPENWRT_ROOT"
	./scripts/feeds update -i "$FEED_NAME"
)

INDEX="$OPENWRT_ROOT/feeds/$FEED_NAME.index"
[ -s "$INDEX" ] || { echo "feed index was not created: $INDEX" >&2; exit 1; }
grep -q '^Package: ruijie-auth$' "$INDEX" || { echo 'ruijie-auth is missing from the feed index' >&2; exit 1; }
grep -q '^Package: luci-app-ruijie-auth$' "$INDEX" || { echo 'luci-app-ruijie-auth is missing from the feed index' >&2; exit 1; }

echo "OK: $FEED_NAME indexes both packages."
