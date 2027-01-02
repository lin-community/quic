# quic

[English](README.md) | 简体中文

纯 Lin RFC 9000 / 9001 / 9002 QUIC v1、RFC 9114 HTTP/3 与 RFC 9204 QPACK 传输引擎（`v0.1.7`，`Lin >= 0.22.0`），提供严格 Sans-IO 状态机、包头保护、易失密钥清零、防放大 Retry、无状态重置与版本协商编解码、连接迁移与批量原生 UDP 适配器。

## 核心特性

- **严格 Sans-IO 核心（`QuicConnection`）**：通过 `QuicUdpTransport` / `QuicBatchUdpTransport` DIP Trait 与操作系统套接字解耦；在 `native`、`x86_64-linux`、`x86_64-windows` 与 `wasm32-wasi` 上均可零警告编译。
- **RFC 9001 数据包与包头保护**：实现 QUIC v1 Initial salt（`0x38762cf7...`）、`HKDF-Expand-Label`（`client in`、`server in`、`quic key`、`quic iv`、`quic hp`、`quic ku`）、AES-128/256-GCM + AES-ECB 包头保护掩码、ChaCha20-Poly1305 + ChaCha20 包头保护掩码、X25519 + Ed25519 握手、恒定时间 Retry/Ed25519 校验、RFC 9001 §5.8 Retry Integrity Tag、丢弃/密钥更新/关闭时的易失密钥清零，以及 RFC 9001 Appendix A.1–A.5 逐字节黄金向量验证。
- **防放大、无状态重置与版本协商**：严格执行验证前与迁移后 `<= 3x` 防放大配额、无状态 HMAC-SHA256 Retry Token、RFC 9000 §10.3 恒定时间无状态重置令牌派生与校验（`DeriveStatelessResetToken`、`BuildStatelessResetPacket`、`VerifyStatelessResetPacket`、`QuicConnection.VerifyStatelessReset`）、RFC 9000 §17.2.1 版本协商包编解码（`BuildVersionNegotiationPacket`、`ParseVersionNegotiationPacket`），默认关闭 0-RTT 早期数据（除非显式配置防重放守卫）。
- **RFC 9002 丢包恢复与拥塞控制**：包含 RTT/RTTVar 估算、指数 PTO 退避、包阈值（`3`）与时间阈值快速重传，以及带 pacing 的 NewReno / Cubic 拥塞窗口。
- **多流流控与连接迁移**：支持 `STREAM`、`MAX_DATA`、`MAX_STREAM_DATA`、`MAX_STREAMS`、`RESET_STREAM`、`STOP_SENDING`、`NEW_CONNECTION_ID`、`RETIRE_CONNECTION_ID`，以及 NAT 重绑定时的主动 `PATH_CHALLENGE` / `PATH_RESPONSE` 路径验证。
- **RFC 9114 HTTP/3 与 RFC 9204 QPACK**：完整 99 项 QPACK 静态表（O(1) 长度 + 首字节分派）+ FIFO 动态表、HTTP/3 控制流（`SETTINGS` / `GOAWAY`）与 `HEADERS` / `DATA` 流、零分配 `*Into` / span 编解码（`ParsePacketHeaderBounds`、`UnprotectPacketInto`、`EncodeStreamFrameSlice`、`DecodeFramesSpansInto`、`QpackEncodeHeadersInto`、`QpackDecodeHeadersInto`、`EncodeH3DataInto`、`EncodeH3HeadersInto`、`DecodeH3FrameSpan`）；并在 `@file:When(BuildTarget.HAS_NET && BuildTarget.HAS_THREADS)` 下提供基于 `std.net.UdpSocket` 的 `H3Server` / `H3Client`。

## 安装

在 `lin.toml` 中添加依赖（要求 `lin = ">=0.22.0"`）：

```toml
[dependencies]
"lin-community/quic" = ">=0.1.7"
```

## 快速上手

```lin
import quic

let cfg = quic.QuicConfig.DefaultClient("example.local")
var conn = try quic.QuicConnection.NewClient("127.0.0.1:4433", cfg, 12345u64)
var h3 = quic.H3Connection.New(quic.H3Settings.Default())

// Sans-IO 收发循环：
match try conn.PollTransmit(0) {
	.Some(dgram) => {
		// 通过你的 QuicUdpTransport 实现发送 dgram
	}
	.None => {}
}
// 握手建立后：
// let req = quic.H3Request.Get("example.local", "/health")
// let sid = try h3.SendRequest(conn, req)
```

在支持网络与线程的原生平台（`HAS_NET && HAS_THREADS`），可直接使用封装 `NativeUdpTransport` 的 `quic.H3Server.Bind(...)` 与 `quic.H3Client.Connect(...)`。

## 基准测试

在 `aarch64-macos`（`Lin 0.22.0`，`quic 0.1.7`）下使用 `lin bench --opt speed --time 200ms --samples 5 .` 实测：

| 基准项 | 中位数 | 均值 | 吞吐 | 分配 |
| --- | ---: | ---: | ---: | ---: |
| `BenchQuicVarintEncodeDecode` | `316.8 ns` | `363.9 ns` | `-` | `0 B / 0` |
| `BenchQuic1RttProtectUnprotect1KB` | `8.3 us` | `8.4 us` | `118.1 MB/s` | `2.5 KB / 8` |
| `BenchQuic1RttProtectUnprotectInto1KB`（零分配） | `2.1 us` | `2.4 us` | `459.0 MB/s` | `0 B / 0` |
| `BenchQuicFrameEncodeDecode` | `3.8 us` | `4.2 us` | `129.9 MB/s` | `930 B / 8` |
| `BenchQuicFrameEncodeDecodeSpans`（零分配） | `484.7 ns` | `532.9 ns` | `1007.4 MB/s` | `0 B / 0` |
| `BenchQpackEncodeDecodeHeaders` | `3.7 us` | `5.3 us` | `-` | `506 B / 6` |
| `BenchQpackEncodeDecodeHeadersInto` | `1.9 us` | `1.9 us` | `-` | `34 B / 2` |
| `BenchH3FrameEncodeDecode` | `631.9 ns` | `635.2 ns` | `1.51 GB/s` | `1.0 KB / 2` |
| `BenchH3FrameEncodeDecodeSpan`（零分配） | `135.1 ns` | `135.6 ns` | `7.06 GB/s` | `0 B / 0` |

## 跨目标支持与状态说明

- 已通过 `native --include-tests`、`x86_64-linux --include-tests`、`x86_64-windows --include-tests`、`wasm32-wasi --include-tests` 零警告检查（原生 UDP `H3Server`/`H3Client` 仅在 `HAS_NET && HAS_THREADS` 下启用）。
- 依赖：`lin-community/tls`（`>=0.5.0`）、`lin-community/bytes`（`>=0.3.6`）。纯 Lin 实现（`0` `unsafe`、`0` 非测试 FFI）。
- **状态与限制**：全部 `31/31` 单元测试、RFC 9001 Appendix A.1–A.5 黄金向量、安全与故障注入套件（篡改包头、固定位/保留位、截断包与 varint、3x 防放大、无状态重置、版本协商、流/连接流控、`MAX_STREAMS`、选择性 ACK 与丢包恢复边界）、易失密钥清零、并发 UDP 回环 `--race` 压测、模拟 15% 丢包/乱序及 NAT 重绑定迁移测试均在默认、`--opt speed` 与 `--race` 模式下全部通过。与外部 `curl` / `quic-go` 的互通测试以及 24 小时 `x86_64-linux` 生产长稳压测尚未开展。

## 验证

```bash
lin fmt --check .
lin check --deny-warnings --include-tests .
lin check --target x86_64-linux --deny-warnings --include-tests .
lin check --target x86_64-windows --deny-warnings --include-tests .
lin check --target wasm32-wasi --deny-warnings --include-tests .
lin test --no-cache .
lin test --no-cache --opt speed .
lin test --no-cache --race .
```

## 许可证

Apache-2.0 — 详见 [LICENSE](LICENSE)。
