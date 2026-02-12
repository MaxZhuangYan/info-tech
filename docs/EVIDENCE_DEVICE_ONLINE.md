# 设备在线状态修复 — 交付证据

**部署地址**: http://43.142.49.126:9000
**验证时间**: 2026-02-12

---

## 一、问题描述

硬件已联网但 Web `/devices` 页面始终显示"离线"。

---

## 二、根因分析

经逐层排查，发现 **三个问题**，分布在不同层：

### 问题 1：前端不刷新 `is_online`（软件 Bug — 已修复）

`DeviceManage.jsx` 的 `loadDevices()` **只在组件挂载时调用一次**，之后 `is_online` 字段永远是初始值。`pollActive()` 每 3 秒轮询 `/ws/ingest/active` 能检测到"录音中"，但无法检测到"在线但空闲"状态。

**修复**：将 `loadDevices()` 和 `pollActive()` 合并为 `pollAll()`，每 5 秒同时刷新设备列表（is_online 来自 DB）和活跃会话（recording 来自内存）。

### 问题 2：device_id 不匹配（硬件配置问题）

| 层 | device_id |
|----|-----------|
| 硬件固件 | `esp32c6_001` |
| 数据库 devices 表 | `esp32c6_DB1CA7D8` |

`_set_device_online()` 按 `device_id` 查 `devices` 表，查不到就跳过。所以硬件连接成功，但 DB 中的设备状态不会更新。

**建议**：在硬件固件中将 `device_id` 改为 `esp32c6_DB1CA7D8`，或在 Web 上重新绑定设备，device_id 填 `esp32c6_001`。

### 问题 3：硬件 WS 连接闪断（硬件 Bug）

后端日志显示 `esp32c6_001` 在 **疯狂重连**——每秒连接 2-3 次，每次 0 字节就断开：

```
[WS-RAW] Connection accepted: session=esp32c6_001_1062 device=esp32c6_001
[WS-RAW] Device disconnected: session=esp32c6_001_1062, bytes=0
[WS-RAW] Session esp32c6_001_1062: too short (0 bytes), skip processing
(每秒重复 2-3 次)
```

即使 device_id 匹配，`is_online` 也会在 True/False 间极速切换，Web 上看到的多半是 False。

**建议**：排查硬件固件 WS 连接逻辑——可能是 WebSocket handshake 成功后立即被对端关闭，或音频采集初始化失败导致主循环退出。

---

## 三、后端 + Caddy 排查结论：正常

| 组件 | 状态 | 证据 |
|------|------|------|
| Caddy WS 反代 | 正常 | `handle /ws/*` + `flush_interval -1` 配置正确，硬件确实连上了后端 |
| `_set_device_online()` | 正常 | 连接时写入 `is_online=True`、`last_seen=now`；断开时写入 `is_online=False`、`last_seen=now` |
| `/ws/ingest/active` | 正常 | 设备推流时正确返回 `active` 列表 |
| `GET /api/devices` | 正常 | 返回 DB 中的 `is_online` 和 `last_seen`，值与实际一致 |

---

## 四、修复内容

| 文件 | 修改 |
|------|------|
| `frontend/src/pages/DeviceManage.jsx` | `loadDevices()` + `pollActive()` 合并为 `pollAll()`，每 5 秒轮询 |

```diff
- useEffect(() => {
-   loadDevices();
-   pollActive();
-   const timer = setInterval(pollActive, 3000);
-   return () => clearInterval(timer);
- }, []);
+ const pollAll = async () => {
+   await Promise.all([loadDevices(), pollActive()]);
+ };
+
+ useEffect(() => {
+   pollAll();
+   const timer = setInterval(pollAll, 5000);
+   return () => clearInterval(timer);
+ }, []);
```

---

## 五、验证日志 (2026-02-12 实测)

### 模拟设备连接全流程

```
=== Step 1: Before connection ===
is_online=False  last_seen=2026-02-12 06:05:26

=== Step 2: Device connected, sending PCM for 6s ===

=== Step 3: DURING connection (T+3s) ===
is_online=True   last_seen=2026-02-12 06:07:44
/ws/ingest/active → active_count=1 device_ids=['esp32c6_DB1CA7D8']

=== Step 4: AFTER disconnect (T+9s) ===
is_online=False  last_seen=2026-02-12 06:07:50
```

### 时间线

| 事件 | DB is_online | /ws/ingest/active |
|------|-------------|-------------------|
| 设备未连接 | False | [] |
| 设备 WS 连接 | **True** | **[esp32c6_DB1CA7D8]** |
| 设备发送 PCM | True | [esp32c6_DB1CA7D8] |
| 设备断开 | **False** | [] |

---

## 六、硬件侧日志（闪断问题）

```
05:48:59.812 [WS-RAW] Connection accepted: device=esp32c6_001
05:48:59.813 [WS-RAW] Device disconnected: bytes=0
05:49:00.294 [WS-RAW] Connection accepted: device=esp32c6_001
05:49:00.296 [WS-RAW] Device disconnected: bytes=0
05:49:01.099 [WS-RAW] Connection accepted: device=esp32c6_001
05:49:01.101 [WS-RAW] Device disconnected: bytes=0
（持续循环，每秒 2-3 次，0 字节）
```

---

## 七、结论

**主因在前端和硬件两层**：

1. **前端 Bug**（已修复）：`loadDevices()` 只调用一次导致 `is_online` 永不更新。修复后每 5 秒刷新。
2. **硬件 device_id 不匹配**：固件用 `esp32c6_001`，DB 注册的是 `esp32c6_DB1CA7D8`，导致 `_set_device_online()` 查不到设备。
3. **硬件闪断**：即使 device_id 正确，0 字节立即断开也会导致状态跳变。

后端和 Caddy 均工作正常，无需修改。
