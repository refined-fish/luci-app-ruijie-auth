# luci-app-ruijie-auth

面向 OpenWrt/ImmortalWrt 的锐捷 ePortal 自动认证 feed。仓库根目录下有两个独立包：

- `ruijie-auth/`：从固定版本发布源码交叉编译核心；
- `luci-app-ruijie-auth/`：原生 LuCI JavaScript 界面、UCI、rpcd/ucode 与 procd 集成。

选择 `luci-app-ruijie-auth` 时会自动带入 `ruijie-auth`。本仓库不复制 Go 源码或提交二进制；核心源码来自 [`refined-fish/ruijie-auth`](https://github.com/refined-fish/ruijie-auth) 的确定性 Release 归档。

## 支持范围

- 采用普通 OpenWrt feed 布局，不绑定固定发行版、SDK 或目标架构；
- 面向仍提供 JavaScript LuCI、ucode/rpcd、procd 和 `packages` feed Go 工具链的当前 OpenWrt/ImmortalWrt 构建树；
- 核心包受 OpenWrt Go 工具链支持的目标架构约束；
- 维护者会在代表性目标上验证，但不承诺所有发行版、分支和第三方固件都兼容。

暂不支持多实例、多 WAN、任意命令执行或在线更新。如果构建树接口变化，请先运行静态检查和 feed 索引检查，再提交兼容性修复。

## 普通用户使用

### 安装

把仓库添加到 OpenWrt/ImmortalWrt 源码树或 SDK 的 `feeds.conf.default`：

```sh
echo 'src-git ruijie_auth https://github.com/refined-fish/luci-app-ruijie-auth.git' >> feeds.conf.default
./scripts/feeds update ruijie_auth
./scripts/feeds install -p ruijie_auth ruijie-auth luci-app-ruijie-auth
```

之后运行 `make menuconfig`，在“LuCI → Applications”选择 `luci-app-ruijie-auth`。保存配置并按当前构建树的常规方式编译固件，或单独编译包：

```sh
make package/luci-app-ruijie-auth/compile V=s
```

安装后服务默认关闭，不会自动提交认证请求，也不会中断当前网络。

如果路由器启用了代理、透明代理或 VPN，请将本插件的联网探针地址和认证门户设置为直连，或加入代理插件的绕过列表。探针或认证请求被代理接管，可能导致网络状态误判或认证失败。

### 第一次设置

打开“服务 → 锐捷自动认证 → 设置与状态”：

1. 先点击“发现接入服务”。如果网络当前显示认证门户，页面重新载入后会给出实时接入服务列表；已经在线且没有历史缓存时，可按认证网页上的原文手工填写接入服务（渠道）。
2. 填写账号和密码，两项必须同时填写；在下拉框或输入框中确认接入服务（渠道）。
3. 确认“认证后刷新 IPv6 接口”（默认开启）与“刷新的网络接口”（默认“自动识别”）：当路由器因持久未认证导致上游 IPv6（如 `wan6` 设置为“尝试”）进入指数退避或回退无状态时，认证刚成功后会自动刷新关联的 IPv6 接口（常规 UCI 接口执行 `ifup`，`netifd` 动态子接口如 `wan_6` 向对应 `odhcp6c` 发送 `SIGUSR2` 立即重发 `SOLICIT` 与 `RS`）；也可在下拉框或输入框中指定自定义接口名。
4. 打开“启用自动认证”。插件专注于极简连续守护：在线期间对认证服务器零请求；掉线后 5 秒内自动发现并重登；若遭遇账号/密码/渠道错误或验证码，会以 `1m → 3m` 间隔低频重试，既防风控又能在外部改密或解除限制后自动恢复。
5. 点击页面底部“保存并应用”。如果只想暂存普通设置，也可以使用“保存”按钮。

UCI 确认完成后，后端会把设置和凭据组合成候选 JSON，并运行核心的 `validate-config`。只有校验通过才替换运行配置并重启服务；校验失败时，仍在工作的旧进程不会被停止。

### 凭据如何保存

- `/etc/config/ruijie-auth` 只保存非敏感选项，不含账号和密码。
- `/etc/ruijie-auth/credentials.json` 保存账号密码，目录权限为 `0700`，文件权限为 `0600`。
- `/var/run/ruijie-auth/config.json` 是启动时生成的完整运行配置，位于内存文件系统，权限为 `0600`。
- 页面只知道“凭据已配置/未配置”，不会读取、回显或显示掩码账号。
- 再次打开页面时两个输入框都为空；两项都留空表示不修改，更新时必须一起重填。

### 页面按钮

- **保存**：按 LuCI 原生行为暂存普通 UCI 设置，不立即应用。
- **保存并应用**：按 LuCI 原生流程显示变更确认和连接性保护，再提交设置并重启服务。
- **复位**：按 LuCI 原生行为放弃当前页面尚未保存的修改。
- **检查网络**：只读，检查互联网、受限网络和受支持的 ePortal。
- **发现接入服务**：只读，门户出现时读取实时接入服务；已在线时使用核心状态缓存。
- **认证一次**：只在守护服务未运行时执行；守护运行时后端会拒绝并提示由守护管理。
- **重启服务**：先验证候选配置，验证成功才重载服务。
- **注销并停用**：二次确认后关闭开机启动、停止守护并注销当前会话。
- **清除账号和密码**：二次确认后删除凭据并停用服务。

“运行日志”子页面固定显示本服务最近 200 条日志，每 5 秒刷新，可暂停。后端会再次隐藏账号、密码和会话字段。

### 高级设置

点击“显示高级设置”才会出现下列项目：

- **联网探测间隔**：默认 `5s`。在线期间只检测公网 HTTP 探针，对认证服务器零请求；链路或门户不可达时按此频率快速恢复。
- **连续失败次数**：默认 `1`。明确发现门户跳转后立即提交重登，缩短断网中断时间。
- **单次请求超时**：默认 `5s`。
- **门户拒绝后首次/最长重试等待**：默认 `1m` 和 `3m`。仅在账密、服务或验证码被服务器明确拒绝时启用冷却退避，既防止风控，又支持远程解决后自动恢复。
- **自定义联网探针**：必须使用纯 HTTP，默认内置四个国内高速探针并支持并发快返。

### 升级与卸载

UCI 配置注册为软件包配置文件；运行期创建的凭据目录通过 `keep.d` 规则保留。普通卸载脚本会主动删除 UCI 配置、凭据、运行数据和操作锁。

## 开发构建

### 本地静态检查

Windows：

```powershell
pwsh -File .\tests\check.ps1
```

Linux/SDK：

```sh
sh ./tests/check.sh
```

在已经配置并更新本 feed 的构建树中，可验证 feed 索引：

```sh
sh ./tests/feed-index-smoke.sh /path/to/openwrt ruijie_auth
```

## 维护入口

架构边界、RPC 契约和变更检查表见 [`docs/architecture.md`](docs/architecture.md)，贡献流程见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

## 许可证

本项目使用 `GPL-2.0-only`，见 [`LICENSE`](LICENSE)。核心源码采用相同许可证。
