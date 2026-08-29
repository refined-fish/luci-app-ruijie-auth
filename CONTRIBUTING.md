# 贡献指南

感谢帮助改进 `luci-app-ruijie-auth`。本仓库按普通 OpenWrt feed 维护两个包，提交前请先阅读 [`docs/architecture.md`](docs/architecture.md)。

## 开发边界

- 认证协议、接入服务发现和守护状态机属于独立的 `ruijie-auth` 核心仓库。
- 本仓库只维护核心的 OpenWrt 源码包配方，以及 LuCI、UCI、rpcd 和 procd 集成。
- 不复制核心 Go 源码，不提交预编译核心、SDK、固件或软件包。
- 不为单个本地环境固定 OpenWrt/ImmortalWrt 版本；兼容性改动应尽量遵循上游当前打包接口。

## 安全与隐私

Issue、提交、测试和文档不得包含真实账号、密码、接入服务名称、HAR、私网地址、SSH 凭据、完整门户查询串或运行日志。请使用 `example.invalid`、RFC 5737 测试地址和明显虚构的数据。

不要扩大 rpcd 的命令面。任何 RPC 方法变更都必须同时审查 ACL、参数白名单、日志脱敏和凭据是否可能被回读。

## 检查

Linux：

```sh
sh tests/check.sh
```

Windows：

```powershell
pwsh -File .\tests\check.ps1
```

如果改动了包 Makefile、目录布局、核心版本或依赖，请在已配置本 feed 的一次性 OpenWrt/ImmortalWrt 构建树中继续运行：

```sh
sh tests/feed-index-smoke.sh /path/to/openwrt ruijie_auth
make package/ruijie-auth/compile V=s
make package/luci-app-ruijie-auth/compile V=s
```

影响服务、凭据事务或页面保存流程的变更还需要设备或虚拟机测试。请在合并请求中写明所用分支、目标和已覆盖行为，但不要上传机器路径或运行状态。

## 更新核心版本

1. 在核心仓库创建 SemVer 标签并生成确定性源码归档。
2. 将归档作为 `ruijie-auth-<version>.tar.gz` 发布附件并计算 SHA-256。
3. 更新 `ruijie-auth/Makefile` 中的 `PKG_VERSION`、`PKG_HASH` 和版本注入值。
4. 若 LuCI 集成依赖新契约，更新其版本、构建信息、README 和对应测试。
5. 运行静态检查、feed 索引检查和至少一个代表性目标构建。

`PKG_HASH:=skip` 不可用于正式或临时绕过；发布附件尚未就绪时应让构建明确失败。
