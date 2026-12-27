# 架构与维护约束

本文件记录公开、稳定且会影响后续开发的技术边界。阶段性验证结果、个人环境路径和对话过程不属于本文档。

## 项目边界

- 核心仓库负责认证协议、接入服务发现、认证/注销和极简连续守护状态机。
- 本仓库是普通 OpenWrt feed，负责核心源码包配方以及 LuCI、UCI、rpcd 和 procd 集成。
- 本仓库不复制 Go 源码、不注入预编译核心，也不让 LuCI 猜测门户协议、接入服务内部值或认证结果。
- feed 不锁定 OpenWrt/ImmortalWrt 发行版、SDK 或目标架构。兼容性取决于当前构建树提供的 LuCI、ucode 和 Go 打包接口，应通过代表性目标持续验证。

## Feed 布局

| 路径 | 职责 |
|---|---|
| `ruijie-auth/Makefile` | 固定核心 SemVer、Release 源码 URL 和 SHA-256，使用 `golang/host` 交叉编译 |
| `luci-app-ruijie-auth/Makefile` | 架构无关的界面包，依赖 `ruijie-auth` |
| `luci-app-ruijie-auth/root/etc/config/ruijie-auth` | 非敏感 UCI 默认值，首次安装保持 `enabled=0` |
| `luci-app-ruijie-auth/root/etc/init.d/ruijie-auth` | procd 启停，先生成并验证配置再替换进程，并挂载固定认证后钩子 |
| `luci-app-ruijie-auth/root/usr/libexec/ruijie-auth-control` | UCI 到 JSON、固定核心动作、认证后 IPv6 接口自动识别与刷新、服务事务和日志脱敏 |
| `luci-app-ruijie-auth/root/usr/libexec/ruijie-auth-post-auth` | 固定无参认证后钩子脚本，仅转发至 `ruijie-auth-control post-auth` |
| `luci-app-ruijie-auth/root/usr/share/rpcd/ucode/luci.ruijie-auth` | 固定 RPC 白名单、凭据候选文件和并发锁 |
| `luci-app-ruijie-auth/htdocs/.../config.js` | 状态、快捷操作、常用设置（启用、账号、密码、接入服务、认证后刷新接口）、高级折叠设置与不回读凭据输入 |
| `luci-app-ruijie-auth/htdocs/.../log.js` | 固定最近 200 条日志和轮询界面 |

用户在 `menuconfig` 中选择 `luci-app-ruijie-auth` 时，包依赖会自动选择 `ruijie-auth`。核心包由目标构建树下载、校验并交叉编译；包格式和目标 ABI 由该构建树决定。

## 数据与权限

```text
/etc/config/ruijie-auth                 UCI 非敏感配置
/etc/ruijie-auth/credentials.json       账号密码，0600；目录 0700
/var/run/ruijie-auth/config.json        完整运行配置，0600，tmpfs
/var/run/ruijie-auth/state.json         核心脱敏状态
```

凭据页面只返回 `configured` 布尔值。更新时 rpcd 写固定候选文件，控制层生成候选运行配置并执行核心 `validate-config`；验证通过才替换凭据和运行配置，替换失败恢复旧凭据。错误候选不得停止旧进程。

UCI、公开文档、测试夹具和日志样例均不得包含真实账号、密码、接入服务名称、私网部署地址、HAR 内容或完整门户查询串。

## RPC 契约

对象固定为 `luci.ruijie-auth`：

```text
只读：status, credential_status, discover, services, logs
写入：apply_credentials, clear_credentials, once,
      logout_and_disable, restart
```

不得增加任意命令、任意文件路径或任意日志参数。新增方法必须同步修改 ucode、ACL、JavaScript、README 和静态测试。

行为约束：

- `discover/services` 不提交凭据；
- 守护运行时 `once` 返回 `managed_by_daemon`；
- `logout_and_disable` 先持久停用服务再注销，避免守护立即重登；
- `clear_credentials` 同时停用服务；
- 日志后端固定 `logread -l 200 -e ruijie-auth`，返回前再次脱敏。

## 构建与版本

- 核心版本使用 SemVer 标签。Release 必须提供文件名稳定的确定性源码归档，feed 使用真实 SHA-256；禁止 `PKG_HASH:=skip`。
- 核心包与 LuCI 包分别维护 `PKG_VERSION` 和 `PKG_RELEASE`。只修改某一包的打包内容时，只递增对应 release。
- 更新核心版本时，同步更新核心包版本、归档哈希、Go 版本注入值，以及 LuCI 构建信息中的兼容核心版本。
- 普通验证在 Windows 可运行 `pwsh -File tests/check.ps1`，在 Linux/构建环境可运行 `sh tests/check.sh`。
- 核心包必须使用 `$(TOPDIR)/feeds/packages/lang/golang/golang-package.mk` 和 `golang/host`，不能依赖开发机预装 Go 交叉编译目标程序。
- LuCI 包必须保持 `LUCI_PKGARCH:=all`，不得重新嵌入目标相关二进制。
- 本仓库只维护普通 feed 结构；不要恢复固定 SDK 锁、SDK 签名证据或固定多目标构建矩阵。
- 下载缓存、SDK、工具链、固件、APK/IPK、日志、凭据和运行状态不得进入 Git。

## 尚需运行环境验证

1. feed 更新、索引和两个包的依赖解析；
2. 代表性 OpenWrt/ImmortalWrt 目标上的源码下载、Go 交叉编译和打包；
3. 安装后 `ubus -v list luci.ruijie-auth` 的方法和参数签名；
4. rpcd 并发锁、候选凭据事务和失败清理；
5. procd 启停、reload、respawn 及安装后默认禁用；
6. LuCI Save & Apply 时序、日志轮询、升级保留和普通卸载清理；
7. 受支持接入服务上的发现、认证与断网快速恢复。

## 修改检查表

- 先判断改动属于核心认证逻辑还是 OpenWrt 系统集成，避免跨越仓库边界。
- 变更 UCI 字段时同步生成器、UI、默认配置、README 和测试；敏感字段不得进入 UCI。
- 变更 RPC 时同步 ACL、UI 和 `tests/check.*` 中的精确方法集合。
- 变更包 Makefile、依赖或布局时运行 `tests/check.sh` 和 feed 索引 smoke；选择代表性构建树实际编译。
- 变更服务生命周期或凭据事务时，除静态检查外还要做设备或虚拟机验证。
- 发布前核对仓库中没有 agent 配置、过程材料、构建产物或敏感数据。
