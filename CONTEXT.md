# ePortal 的 OpenWrt 集成

此 context 描述 OpenWrt 管理界面与受支持认证门户之间使用的领域语言，确保界面、配置和核心程序表达同一概念。

## Language（语言）

**接入服务（Access Service）**：
认证门户为当前网络实时提供、由用户在界面中选择用于登录的服务项；UCI 与运行配置沿用字段名 `service`。
_Avoid_：渠道、运营商线路

**受支持门户（Supported Portal）**：
通过核心程序定义的 ePortal 结构与安全边界检查、可由界面继续认证的门户实例。
_Avoid_：锐捷门户、任意认证页

**未知门户（Unknown Portal）**：
未满足受支持门户边界的认证页面；界面不得引导用户向其提交凭据。
_Avoid_：不兼容锐捷

**在线（Online）**：
核心程序确认当前网络能够访问互联网、界面可作为正常状态展示的结果。
_Avoid_：已登录

**网络不可达（Network Unavailable）**：
联网探测均未获得响应，界面不得将其解释为账号或密码错误的状态。
_Avoid_：掉线、认证失败

**受限网络（Restricted Network）**：
网络能够响应，但互联网访问与受支持门户均未被确认的状态。
_Avoid_：网络不可达、未知门户
