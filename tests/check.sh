#!/bin/sh
# SPDX-License-Identifier: GPL-2.0-only
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
CORE="$ROOT/ruijie-auth"
LUCI="$ROOT/luci-app-ruijie-auth"

for file in \
	LICENSE README.md CONTRIBUTING.md \
	ruijie-auth/Makefile \
	luci-app-ruijie-auth/Makefile \
	luci-app-ruijie-auth/root/etc/config/ruijie-auth \
	luci-app-ruijie-auth/root/etc/init.d/ruijie-auth \
	luci-app-ruijie-auth/root/usr/libexec/ruijie-auth-control \
	luci-app-ruijie-auth/root/usr/libexec/ruijie-auth-post-auth \
	luci-app-ruijie-auth/root/usr/share/rpcd/ucode/luci.ruijie-auth \
	luci-app-ruijie-auth/root/usr/share/rpcd/acl.d/luci-app-ruijie-auth.json \
	luci-app-ruijie-auth/root/usr/share/luci/menu.d/luci-app-ruijie-auth.json \
	luci-app-ruijie-auth/root/lib/upgrade/keep.d/ruijie-auth \
	luci-app-ruijie-auth/htdocs/luci-static/resources/view/ruijie-auth/config.js \
	luci-app-ruijie-auth/htdocs/luci-static/resources/view/ruijie-auth/log.js \
	tests/feed-index-smoke.sh
do
	[ -f "$ROOT/$file" ] || { echo "missing required file: $file" >&2; exit 1; }
done

for obsolete in \
	Makefile core.lock sdk.lock.json sdk-evidence \
	scripts/build-in-sdk.sh scripts/sdk_tree_fingerprint.py \
	scripts/verify-sdk-archive.py docs/verification-baseline.md \
	htdocs root
do
	[ ! -e "$ROOT/$obsolete" ] || { echo "obsolete four-target path remains: $obsolete" >&2; exit 1; }
done

if grep -Eq '^[[:space:]]*(option|list)[[:space:]]+(username|password)\b' "$LUCI/root/etc/config/ruijie-auth"; then
	echo 'username/password must not be stored in UCI' >&2
	exit 1
fi

[ ! -e "$LUCI/root/usr/bin/ruijie-auth" ] || { echo 'core binary must be built by the ruijie-auth package' >&2; exit 1; }

python3 - "$ROOT" <<'PY'
import json
import pathlib
import re
import sys

root = pathlib.Path(sys.argv[1])
luci = root / 'luci-app-ruijie-auth'
for path in root.rglob('*.json'):
    if '.git' not in path.parts:
        json.loads(path.read_text(encoding='utf-8'))

acl = json.loads((luci / 'root/usr/share/rpcd/acl.d/luci-app-ruijie-auth.json').read_text())['luci-app-ruijie-auth']
read = sorted(acl['read']['ubus']['luci.ruijie-auth'])
write = sorted(acl['write']['ubus']['luci.ruijie-auth'])
assert read == sorted(['status', 'credential_status', 'discover', 'services', 'logs'])
assert write == sorted(['apply_credentials', 'clear_credentials', 'once', 'logout_and_disable', 'restart'])

core_makefile = (root / 'ruijie-auth/Makefile').read_text()
match = re.search(r'^PKG_HASH:=(\S+)$', core_makefile, re.MULTILINE)
assert match and match.group(1) != 'skip', 'core source hash must never be skipped'
assert re.fullmatch(r'[0-9a-f]{64}', match.group(1)), 'core source hash must be a finalized SHA-256'
PY

[ "$(tr -d '\r\n' < "$LUCI/root/lib/upgrade/keep.d/ruijie-auth")" = '/etc/ruijie-auth/' ] || {
	echo 'sysupgrade keep.d path is invalid' >&2
	exit 1
}

if grep -Eq 'popen[[:space:]]*\([[:space:]]*\[' \
	"$LUCI/root/usr/libexec/ruijie-auth-control" \
	"$LUCI/root/usr/share/rpcd/ucode/luci.ruijie-auth"; then
	echo 'ucode fs.popen does not support argv arrays on supported systems' >&2
	exit 1
fi

grep -Eq "apply_credentials:[[:space:]]*'apply-credentials'" \
	"$LUCI/root/usr/share/rpcd/ucode/luci.ruijie-auth" || {
	echo 'credential action mapping is missing' >&2
	exit 1
}
! grep -Eq 'mtime[[:space:]]*>[[:space:]]*120' "$LUCI/root/usr/share/rpcd/ucode/luci.ruijie-auth"
grep -Fq "process_identity('/proc/self')" "$LUCI/root/usr/share/rpcd/ucode/luci.ruijie-auth"
grep -q 'remove_owned_lock' "$LUCI/root/usr/share/rpcd/ucode/luci.ruijie-auth"
! grep -q 'ui\.changes\.apply' "$LUCI/htdocs/luci-static/resources/view/ruijie-auth/config.js"
grep -q 'uci\.apply(10)' "$LUCI/htdocs/luci-static/resources/view/ruijie-auth/config.js"
grep -q 'configurationIssue' "$LUCI/htdocs/luci-static/resources/view/ruijie-auth/config.js"
grep -Fq 'option.retain = true;' "$LUCI/htdocs/luci-static/resources/view/ruijie-auth/config.js"
grep -Fq 'match(text, /^-?[0-9]+$/)' "$LUCI/root/usr/libexec/ruijie-auth-control"
grep -Fq 'select_refresh_interface' "$LUCI/root/usr/libexec/ruijie-auth-control"
grep -q 'captured\.exitcode != 0' "$LUCI/root/usr/libexec/ruijie-auth-control"
grep -q 'res\.ok !== true' "$LUCI/htdocs/luci-static/resources/view/ruijie-auth/log.js"
grep -Fq 'procd_running "$NAME" main' "$LUCI/root/etc/init.d/ruijie-auth"
grep -Fq -- '--post-auth-hook "$HOOK"' "$LUCI/root/etc/init.d/ruijie-auth"

grep -q '^PKG_NAME:=ruijie-auth$' "$CORE/Makefile"
grep -q '^PKG_VERSION:=0\.3\.1$' "$CORE/Makefile"
grep -Fq 'PKG_SOURCE_URL:=https://github.com/refined-fish/ruijie-auth/releases/download/v$(PKG_VERSION)' "$CORE/Makefile"
grep -q '^PKG_BUILD_DEPENDS:=golang/host$' "$CORE/Makefile"
grep -Fq 'include $(TOPDIR)/feeds/packages/lang/golang/golang-package.mk' "$CORE/Makefile"
grep -q '^GO_PKG:=github.com/refined-fish/ruijie-auth$' "$CORE/Makefile"
grep -q '^GO_PKG_BUILD_PKG:=$(GO_PKG)/cmd/ruijie-auth$' "$CORE/Makefile"
grep -q '^GO_PKG_LDFLAGS_X:=main\.version=$(PKG_VERSION)$' "$CORE/Makefile"

grep -q '^PKG_NAME:=luci-app-ruijie-auth$' "$LUCI/Makefile"
grep -q '^LUCI_PKGARCH:=all$' "$LUCI/Makefile"
grep -Eq '^LUCI_DEPENDS:=.*\+ruijie-auth([[:space:]]|$)' "$LUCI/Makefile"
grep -Fq 'include $(TOPDIR)/feeds/luci/luci.mk' "$LUCI/Makefile"
grep -Fq 'chmod 0755 $(PKG_BUILD_DIR)/root/etc/init.d/ruijie-auth' "$LUCI/Makefile"
grep -Fq 'chmod 0755 $(PKG_BUILD_DIR)/root/usr/libexec/ruijie-auth-control' "$LUCI/Makefile"
grep -Fq 'chmod 0755 $(PKG_BUILD_DIR)/root/usr/libexec/ruijie-auth-post-auth' "$LUCI/Makefile"

if command -v node >/dev/null 2>&1; then
	find "$LUCI/htdocs" -type f -name '*.js' -exec node --check {} \;
fi

if command -v ucode >/dev/null 2>&1; then
	TMP_DIR=$(mktemp -d)
	cleanup_ucode_test() {
		rm -f "$TMP_DIR/control.ucb" "$TMP_DIR/rpc.ucb"
		rmdir "$TMP_DIR"
	}
	trap cleanup_ucode_test EXIT HUP INT TERM
	# Host ucode lacks the target uci.so; dynlink still parses the whole source.
	ucode -c,dynlink=uci -o "$TMP_DIR/control.ucb" "$LUCI/root/usr/libexec/ruijie-auth-control"
	ucode -c -o "$TMP_DIR/rpc.ucb" "$LUCI/root/usr/share/rpcd/ucode/luci.ruijie-auth"
	ucode -e "import { readfile } from 'fs'; let r = readfile('/proc/self/stat'); let m = match(r, /^([0-9]+) [(][^)]*[)] [^ ]+ ([^ ]+ ){18}([^ ]+)/); if (!m || !m[1] || !m[3]) exit(1);"
	ucode -e "function int_value(v, f) { if (v == null) return f; let t = trim('' + v); if (!match(t, /^-?[0-9]+$/)) return f; return int(t); } if (int_value(null, 1) !== 1 || int_value('', 1) !== 1 || int_value('abc', 1) !== 1 || int_value('0', 1) !== 0 || int_value('2', 1) !== 2) exit(1);"
	cleanup_ucode_test
	trap - EXIT HUP INT TERM
fi

sh -n "$LUCI/root/etc/init.d/ruijie-auth"
sh -n "$LUCI/root/usr/libexec/ruijie-auth-post-auth"
sh -n "$ROOT/tests/feed-index-smoke.sh"

echo 'OK: feed layout and LuCI security checks passed.'
