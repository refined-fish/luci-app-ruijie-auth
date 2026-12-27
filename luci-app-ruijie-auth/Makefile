# SPDX-License-Identifier: GPL-2.0-only

include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-ruijie-auth
PKG_VERSION:=0.3.1
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0-only
PKG_MAINTAINER:=ruijie-auth maintainers

CORE_VERSION:=0.3.1

LUCI_TITLE:=锐捷自动认证
LUCI_DESCRIPTION:=锐捷 ePortal 自动认证的 LuCI、UCI、rpcd 与 procd 集成
LUCI_DEPENDS:=+ruijie-auth +luci-base +rpcd +rpcd-mod-ucode +ucode
LUCI_PKGARCH:=all
LUCI_URL:=https://github.com/refined-fish/luci-app-ruijie-auth
LUCI_MAINTAINER:=$(PKG_MAINTAINER)

define Build/Prepare/luci-app-ruijie-auth
	$(FIND) $(PKG_BUILD_DIR)/root $(PKG_BUILD_DIR)/htdocs -type d -exec chmod 0755 {} +
	$(FIND) $(PKG_BUILD_DIR)/root $(PKG_BUILD_DIR)/htdocs -type f -exec chmod 0644 {} +
	chmod 0755 $(PKG_BUILD_DIR)/root/etc/init.d/ruijie-auth
	chmod 0755 $(PKG_BUILD_DIR)/root/usr/libexec/ruijie-auth-control
	chmod 0755 $(PKG_BUILD_DIR)/root/usr/libexec/ruijie-auth-post-auth
	$(SED) 's/@PACKAGE_VERSION@/$(PKG_VERSION)-r$(PKG_RELEASE)/g; s/@CORE_VERSION@/$(CORE_VERSION)/g' \
		$(PKG_BUILD_DIR)/root/usr/share/ruijie-auth/build-info.json
endef

define Package/luci-app-ruijie-auth/conffiles
/etc/config/ruijie-auth
endef

define Package/luci-app-ruijie-auth/postinst
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] && exit 0
mkdir -p /etc/ruijie-auth
chmod 0700 /etc/ruijie-auth
if [ "$$(uci -q get ruijie-auth.main.enabled)" != "1" ]; then
	/etc/init.d/ruijie-auth stop >/dev/null 2>&1 || true
	/etc/init.d/ruijie-auth disable >/dev/null 2>&1 || true
fi
rm -f /tmp/luci-indexcache.*
rm -rf /tmp/luci-modulecache/
/etc/init.d/rpcd reload >/dev/null 2>&1 || true
exit 0
endef

define Package/luci-app-ruijie-auth/postrm
#!/bin/sh
[ "$${PKG_UPGRADE}" = "1" ] && exit 0
[ -n "$${IPKG_INSTROOT}" ] && exit 0
rm -f /etc/config/ruijie-auth
rm -rf /etc/ruijie-auth /var/run/ruijie-auth /var/lock/ruijie-auth-rpc.lock
rm -f /tmp/luci-indexcache.*
rm -rf /tmp/luci-modulecache/
/etc/init.d/rpcd reload >/dev/null 2>&1 || true
exit 0
endef

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
