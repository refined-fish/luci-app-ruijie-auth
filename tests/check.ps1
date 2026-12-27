$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$core = Join-Path $root 'ruijie-auth'
$luci = Join-Path $root 'luci-app-ruijie-auth'

$required = @(
    'LICENSE', 'README.md', 'CONTRIBUTING.md',
    'ruijie-auth/Makefile', 'luci-app-ruijie-auth/Makefile',
    'luci-app-ruijie-auth/root/etc/config/ruijie-auth',
    'luci-app-ruijie-auth/root/etc/init.d/ruijie-auth',
    'luci-app-ruijie-auth/root/usr/libexec/ruijie-auth-control',
    'luci-app-ruijie-auth/root/usr/libexec/ruijie-auth-post-auth',
    'luci-app-ruijie-auth/root/usr/share/rpcd/ucode/luci.ruijie-auth',
    'luci-app-ruijie-auth/root/usr/share/rpcd/acl.d/luci-app-ruijie-auth.json',
    'luci-app-ruijie-auth/root/usr/share/luci/menu.d/luci-app-ruijie-auth.json',
    'luci-app-ruijie-auth/root/lib/upgrade/keep.d/ruijie-auth',
    'luci-app-ruijie-auth/htdocs/luci-static/resources/view/ruijie-auth/config.js',
    'luci-app-ruijie-auth/htdocs/luci-static/resources/view/ruijie-auth/log.js'
)
foreach ($relative in $required) {
    if (-not (Test-Path -LiteralPath (Join-Path $root $relative) -PathType Leaf)) {
        throw "missing required file: $relative"
    }
}

$obsolete = @('Makefile', 'core.lock', 'sdk.lock.json', 'sdk-evidence', 'scripts/build-in-sdk.sh', 'docs/verification-baseline.md', 'htdocs', 'root')
foreach ($relative in $obsolete) {
    if (Test-Path -LiteralPath (Join-Path $root $relative)) {
        throw "obsolete four-target path remains: $relative"
    }
}

Get-ChildItem -LiteralPath $root -Recurse -Filter '*.json' | Where-Object { $_.FullName -notmatch '[\\/]\.git[\\/]' } | ForEach-Object {
    $null = Get-Content -Raw -LiteralPath $_.FullName | ConvertFrom-Json
}

$uci = Get-Content -Raw -LiteralPath (Join-Path $luci 'root/etc/config/ruijie-auth')
if ($uci -match '(?m)^\s*(option|list)\s+(username|password)\b') {
    throw 'username/password must not be stored in UCI'
}

$acl = Get-Content -Raw -LiteralPath (Join-Path $luci 'root/usr/share/rpcd/acl.d/luci-app-ruijie-auth.json') | ConvertFrom-Json
$entry = $acl.'luci-app-ruijie-auth'
$actualRead = @($entry.read.ubus.'luci.ruijie-auth') | Sort-Object
$actualWrite = @($entry.write.ubus.'luci.ruijie-auth') | Sort-Object
if (Compare-Object (@('status','credential_status','discover','services','logs') | Sort-Object) $actualRead) { throw 'ACL read methods differ' }
if (Compare-Object (@('apply_credentials','clear_credentials','once','logout_and_disable','restart') | Sort-Object) $actualWrite) { throw 'ACL write methods differ' }

$coreMakefile = Get-Content -Raw -LiteralPath (Join-Path $core 'Makefile')
$hash = [regex]::Match($coreMakefile, '(?m)^PKG_HASH:=(\S+)$').Groups[1].Value
if ($hash -eq 'skip' -or $hash -notmatch '^[0-9a-f]{64}$') {
    throw 'core release hash is invalid'
}
if ($coreMakefile -notmatch '(?m)^PKG_BUILD_DEPENDS:=golang/host$' -or
    -not $coreMakefile.Contains('include $(TOPDIR)/feeds/packages/lang/golang/golang-package.mk') -or
    $coreMakefile -notmatch '(?m)^GO_PKG_LDFLAGS_X:=main\.version=\$\(PKG_VERSION\)$') {
    throw 'core package must use the packages feed Go toolchain and inject main.version'
}

$luciMakefile = Get-Content -Raw -LiteralPath (Join-Path $luci 'Makefile')
if ($luciMakefile -notmatch '(?m)^LUCI_DEPENDS:=.*\+ruijie-auth(?:\s|$)' -or
    $luciMakefile -notmatch '(?m)^LUCI_PKGARCH:=all$' -or
    -not $luciMakefile.Contains('include $(TOPDIR)/feeds/luci/luci.mk') -or
    -not $luciMakefile.Contains('chmod 0755 $(PKG_BUILD_DIR)/root/usr/libexec/ruijie-auth-post-auth')) {
    throw 'LuCI package must be architecture-independent, depend on ruijie-auth, and mark post-auth hook executable'
}

if (Test-Path -LiteralPath (Join-Path $luci 'root/usr/bin/ruijie-auth')) {
    throw 'core binary must not be committed to the LuCI package'
}

$configJs = Get-Content -Raw -LiteralPath (Join-Path $luci 'htdocs/luci-static/resources/view/ruijie-auth/config.js')
if (-not $configJs.Contains('option.retain = true;')) {
    throw 'advanced options must set retain = true so collapsing them never deletes UCI values'
}

$controlScript = Get-Content -Raw -LiteralPath (Join-Path $luci 'root/usr/libexec/ruijie-auth-control')
if (-not $controlScript.Contains('match(text, /^-?[0-9]+$/)') -or
    -not $controlScript.Contains('select_refresh_interface')) {
    throw 'control script must validate integer strings and provide post-auth interface selection'
}

$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) {
    Get-ChildItem -LiteralPath (Join-Path $luci 'htdocs') -Recurse -Filter '*.js' | ForEach-Object {
        & $node.Source --check $_.FullName
        if ($LASTEXITCODE -ne 0) { throw "JavaScript syntax check failed: $($_.FullName)" }
    }
}

Write-Host 'OK: feed layout and LuCI security checks passed.'
