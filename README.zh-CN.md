# quic

[English](README.md) | 简体中文

纯 Lin RFC 9000 / 9001 / 9002 QUIC v1、RFC 9114 HTTP/3 与 RFC 9204 QPACK 传输引擎（`v0.1.2`，`Lin >= 0.22.0-rc.1`），提供严格 Sans-IO 状态机、包头保护、易失密钥清零、防放大 Retry、连接迁移与批量原生 UDP 适配器。

## 核心特性

- **严格 Sans-IO 核心（`QuicConnection`）**：通过 `QuicUdpTransport` / `QuicBatchUdpTransport` DIP Trait 与操作系统套接字解耦；在 `native`、`x86_64-linux`、`x86_64-windows` 与 `wasm32-wasi` 上均可零警告编译。
- **RFC 9001 数据包与包头保护**：实现 QUIC v1 Initial salt（`0x38762cf7...`）、`HKDF-Expand-Label`（`client in`、`server in`、`quic key`、`quic iv`、`quic hp`、`quic ku`）、AES-128/256-GCM + AES-ECB 包头保护掩码、ChaCha20-Poly1305 + ChaCha20 包头保护掩码、X25519 + Ed25519 握手、恒定时间 Retry/Ed25519 校验、RFC 9001 §5.8 Retry Integrity Tag、丢弃/密钥更新/关闭时的易失密钥清零，以及 RFC 9001 Appendix A.1–A.5 逐字节黄金向量验证。
- **防放大与防重放**：严格执行验证前 `<= 3x` 防放大配额、无状态 HMAC-SHA256 Retry Token，默认关闭 0-RTT 早期数据（除非显式配置防重放守卫）。
- **RFC 9002 丢包恢复与拥塞控制**：包含 RTT/RTTVar 估算、指数 PTO 退避、包阈值（`3`）与时间阈值快速重传，以及带 pacing 的 NewReno / Cubic 拥塞窗口。
- **多流流控与连接迁移**：支持 `STREAM`、`MAX_DATA`、`MAX_STREAM_DATA`、`RESET_STREAM`、`STOP_SENDING`、`NEW_CONNECTION_ID`、`RETIRE_CONNECTION_ID`，以及 NAT 重绑定时的主动 `PATH_CHALLENGE` / `PATH_RESPONSE` 路径验证。
- **RFC 9114 HTTP/3 与 RFC 9204 QPACK**：完整 99 项 QPACK 静态表（O(1) 长度 + 首字节分派）+ FIFO 动态表、HTTP/3 控制流（`SETTINGS` / `GOAWAY`）与 `HEADERS` / `DATA` 流、零分配 `*Into` / span 编解码（`ParsePacketHeaderBounds`、`UnprotectPacketInto`、`EncodeStreamFrameSlice`、`DecodeFramesSpansInto`、`QpackEncodeHeadersInto`、`QpackDecodeHeadersInto`、`EncodeH3DataInto`、`EncodeH3HeadersInto`、`DecodeH3FrameSpan`）；并在 `@file:When(BuildTarget.HAS_NET && BuildTarget.HAS_THREADS)` 下提供基于 `std.net.UdpSocket` 的 `H3Server` / `H3Client`。

## 安装

在 `lin.toml` 中添加依赖（要求 `lin = ">=0.22.0-rc.1"`）：

```toml
[dependencies]
"lin-community/quic" = ">=0.1.2"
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

在 Apple M6（`aarch64-macos`，`Lin 0.22.0-rc.1`）下使用 `lin bench . --samples 5 --time 200ms` 实测，对比 `0.1.1` 基线与 `0.1.2`（内联本地 AES-ECB 包头保护掩码、展开式 RFC 9000 varint 解码、O(1) QPACK 静态表分派、零分配 `ParsePacketHeaderBounds` 与 `*Into` / span 编解码）：

| 基准项 | `0.1.1` 中位数 | `0.1.2` 中位数 | `0.1.2` 吞吐 | `0.1.2` 分配 | 加速比 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `BenchQuicVarintEncodeDecode` | `227.7 ns` | `218.6 ns` | `-` | `0 B / 0` | `1.04×` |
| `BenchQuic1RttProtectUnprotect1KB` | `6.4 us` | `5.3 us` | `184.1 MB/s` | `4.0 KB / 10` | `1.21×` |
| `BenchQuic1RttProtectUnprotectInto1KB`（零分配） | `6.4 us`* | `4.0 us` | `241.5 MB/s` | `0 B / 0` | `1.60×` |
| `BenchQuicFrameEncodeDecode` | `1.6 us` | `1.4 us` | `344.1 MB/s` | `976 B / 8` | `1.14×` |
| `BenchQuicFrameEncodeDecodeSpans`（零分配） | `1.6 us`* | `434.1 ns` | `1.10 GB/s` | `0 B / 0` | `3.69×` |
| `BenchQpackEncodeDecodeHeaders` | `9.5 us` | `2.1 us` | `-` | `514 B / 6` | `4.52×` |
| `BenchQpackEncodeDecodeHeadersInto` | `9.5 us`* | `1.7 us` | `-` | `31 B / 2` | `5.59×` |
| `BenchH3FrameEncodeDecode` | `512.7 ns` | `522.8 ns` | `1.82 GB/s` | `1.0 KB / 2` | `0.98×` |
| `BenchH3FrameEncodeDecodeSpan`（零分配） | `512.7 ns`* | `172.1 ns` | `5.54 GB/s` | `0 B / 0` | `2.98×` |

*\*与 `0.1.1` 同负载 / 同请求头集合的分配式往返基线对比。*

## 跨目标支持与状态说明

- 已通过 `native --include-tests`、`x86_64-linux --include-tests`、`x86_64-windows --include-tests`、`wasm32-wasi --include-tests` 零警告检查（原生 UDP `H3Server`/`H3Client` 仅在 `HAS_NET && HAS_THREADS` 下启用）。
- 依赖：`lin-community/tls`（`>=0.5.0`）、`lin-community/bytes`（`>=0.3.6`）。
- **状态与限制**：自回环测试（含 RFC 9001 Appendix A.1–A.5 黄金向量、安全与 DoS 压力测试、易失密钥清零、并发 UDP 回环 `--race` 压测、模拟 15% 丢包/乱序及 NAT 重绑定迁移）已全部通过（`26/26`）。与外部 `curl` / `quic-go` 的互通测试尚待开展。

## 验证

```bash
lin fmt --check .
lin check --deny-warnings --include-tests .
lin check --target x86_64-linux --deny-warnings --include-tests .
lin check --target x86_64-windows --deny-warnings --include-tests .
lin check --target wasm32-wasi --deny-warnings --include-tests .
lin test --no-cache .
lin test --no-cache --race .
```

## 许可证

Apache-2.0 — 详见 [LICENSE](LICENSE)。
