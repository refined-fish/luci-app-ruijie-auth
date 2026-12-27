# SPDX-License-Identifier: GPL-2.0-only

include $(TOPDIR)/rules.mk

PKG_NAME:=ruijie-auth
PKG_VERSION:=0.3.1
PKG_RELEASE:=1

PKG_SOURCE:=$(PKG_NAME)-$(PKG_VERSION).tar.gz
PKG_SOURCE_URL:=https://github.com/refined-fish/ruijie-auth/releases/download/v$(PKG_VERSION)
PKG_HASH:=599a98f780dad85217808c4563b993b9ff3e4b87e44e4603db080c69a15295af

PKG_MAINTAINER:=ruijie-auth maintainers
PKG_LICENSE:=GPL-2.0-only
PKG_LICENSE_FILES:=LICENSE
PKG_BUILD_DEPENDS:=golang/host
PKG_BUILD_PARALLEL:=1
PKG_BUILD_FLAGS:=no-mips16

GO_PKG:=github.com/refined-fish/ruijie-auth
GO_PKG_BUILD_PKG:=$(GO_PKG)/cmd/ruijie-auth
GO_PKG_LDFLAGS_X:=main.version=$(PKG_VERSION)

include $(INCLUDE_DIR)/package.mk
include $(TOPDIR)/feeds/packages/lang/golang/golang-package.mk

define Package/ruijie-auth
  SECTION:=net
  CATEGORY:=Network
  TITLE:=Ruijie ePortal authentication client
  URL:=https://github.com/refined-fish/ruijie-auth
  DEPENDS:=$(GO_ARCH_DEPENDS) +ca-bundle
endef

define Package/ruijie-auth/description
  A command-line client and daemon for supported Ruijie ePortal access services.
endef

define Package/ruijie-auth/install
	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) $(GO_PKG_BUILD_BIN_DIR)/ruijie-auth $(1)/usr/bin/ruijie-auth
endef

$(eval $(call BuildPackage,ruijie-auth))
