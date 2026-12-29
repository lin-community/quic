# quic

English | [简体中文](README.zh-CN.md)

Pure-Lin RFC 9000 / 9001 / 9002 QUIC v1, RFC 9114 HTTP/3, and RFC 9204 QPACK transport engine (`v0.1.2`, `Lin >= 0.22.0-rc.1`) with a strict Sans-IO state machine, header protection, volatile secret zeroization, anti-amplification Retry, connection migration, and batch native UDP adapter.

## Features

- **Strict Sans-IO Core (`QuicConnection`)**: Decoupled from OS sockets via the `QuicUdpTransport` / `QuicBatchUdpTransport` DIP traits; compiles cleanly on `native`, `x86_64-linux`, `x86_64-windows`, and `wasm32-wasi`.
- **RFC 9001 Packet & Header Protection**: QUIC v1 Initial salt (`0x38762cf7...`), `HKDF-Expand-Label` (`client in`, `server in`, `quic key`, `quic iv`, `quic hp`, `quic ku`), AES-128/256-GCM + AES-ECB HP mask, ChaCha20-Poly1305 + ChaCha20 HP mask, X25519 + Ed25519 handshake, constant-time Retry/Ed25519 verification, RFC 9001 §5.8 Retry Integrity Tag, volatile secret zeroization on discard/key-update/close, and byte-exact RFC 9001 Appendix A.1–A.5 vector verification.
- **Anti-Amplification & Anti-Replay**: Strict `<= 3x` pre-validation amplification budget, stateless HMAC-SHA256 Retry tokens, and 0-RTT early data disabled by default unless an explicit anti-replay guard is configured.
- **RFC 9002 Recovery & Congestion Control**: RTT/RTTVar estimator, exponential PTO backoff, packet-threshold (`3`) and time-threshold fast retransmit, NewReno & Cubic CWND with pacing.
- **Multi-Stream Flow Control & Connection Migration**: `STREAM`, `MAX_DATA`, `MAX_STREAM_DATA`, `RESET_STREAM`, `STOP_SENDING`, `NEW_CONNECTION_ID`, `RETIRE_CONNECTION_ID`, and active `PATH_CHALLENGE` / `PATH_RESPONSE` validation on NAT rebinding.
- **RFC 9114 HTTP/3 & RFC 9204 QPACK**: Full 99-entry QPACK static table (O(1) length + first-byte dispatch) + FIFO dynamic table, HTTP/3 Control (`SETTINGS` / `GOAWAY`) + `HEADERS` / `DATA` streams, zero-allocation `*Into` / span codecs (`ParsePacketHeaderBounds`, `UnprotectPacketInto`, `EncodeStreamFrameSlice`, `DecodeFramesSpansInto`, `QpackEncodeHeadersInto`, `QpackDecodeHeadersInto`, `EncodeH3DataInto`, `EncodeH3HeadersInto`, `DecodeH3FrameSpan`), plus `@file:When(BuildTarget.HAS_NET && BuildTarget.HAS_THREADS)` live `H3Server` / `H3Client` over `std.net.UdpSocket`.

## Installation

Add `quic` to your `lin.toml` (requires `lin = ">=0.22.0-rc.1"`):

```toml
[dependencies]
"lin-community/quic" = ">=0.1.2"
```

## Quick Start

```lin
import quic

let cfg = quic.QuicConfig.DefaultClient("example.local")
var conn = try quic.QuicConnection.NewClient("127.0.0.1:4433", cfg, 12345u64)
var h3 = quic.H3Connection.New(quic.H3Settings.Default())

// Sans-IO transmit/receive loop:
match try conn.PollTransmit(0) {
	.Some(dgram) => {
		// send dgram via your QuicUdpTransport implementation
	}
	.None => {}
}
// Once established:
// let req = quic.H3Request.Get("example.local", "/health")
// let sid = try h3.SendRequest(conn, req)
```

For native platforms (`HAS_NET && HAS_THREADS`), `quic.H3Server.Bind(...)` and `quic.H3Client.Connect(...)` wrap `NativeUdpTransport` directly.

## Benchmarks

Measured with `lin bench . --samples 5 --time 200ms` on Apple M6 (`aarch64-macos`, `Lin 0.22.0-rc.1`), comparing `0.1.1` baseline against `0.1.2` (inlined local AES-ECB HP mask, unrolled RFC 9000 varint decode, O(1) QPACK static table dispatch, zero-alloc `ParsePacketHeaderBounds` + `*Into` / span codecs):

| Benchmark | `0.1.1` Median | `0.1.2` Median | Throughput (`0.1.2`) | Allocs (`0.1.2`) | Speedup |
| --- | ---: | ---: | ---: | ---: | ---: |
| `BenchQuicVarintEncodeDecode` | `227.7 ns` | `218.6 ns` | `-` | `0 B / 0` | `1.04×` |
| `BenchQuic1RttProtectUnprotect1KB` | `6.4 us` | `5.3 us` | `184.1 MB/s` | `4.0 KB / 10` | `1.21×` |
| `BenchQuic1RttProtectUnprotectInto1KB` (zero-alloc) | `6.4 us`* | `4.0 us` | `241.5 MB/s` | `0 B / 0` | `1.60×` |
| `BenchQuicFrameEncodeDecode` | `1.6 us` | `1.4 us` | `344.1 MB/s` | `976 B / 8` | `1.14×` |
| `BenchQuicFrameEncodeDecodeSpans` (zero-alloc) | `1.6 us`* | `434.1 ns` | `1.10 GB/s` | `0 B / 0` | `3.69×` |
| `BenchQpackEncodeDecodeHeaders` | `9.5 us` | `2.1 us` | `-` | `514 B / 6` | `4.52×` |
| `BenchQpackEncodeDecodeHeadersInto` | `9.5 us`* | `1.7 us` | `-` | `31 B / 2` | `5.59×` |
| `BenchH3FrameEncodeDecode` | `512.7 ns` | `522.8 ns` | `1.82 GB/s` | `1.0 KB / 2` | `0.98×` |
| `BenchH3FrameEncodeDecodeSpan` (zero-alloc) | `512.7 ns`* | `172.1 ns` | `5.54 GB/s` | `0 B / 0` | `2.98×` |

*\*Compared against the `0.1.1` allocating round-trip baseline over the identical payload / header set.*

## Cross-Target Support & Status

- Checked with zero warnings on `native --include-tests`, `x86_64-linux --include-tests`, `x86_64-windows --include-tests`, and `wasm32-wasi --include-tests` (native UDP `H3Server`/`H3Client` are gated by `HAS_NET && HAS_THREADS`).
- Dependencies: `lin-community/tls` (`>=0.5.0`), `lin-community/bytes` (`>=0.3.6`).
- **Status / Honest Limits**: Self-loopback tests (including RFC 9001 Appendix A.1–A.5 golden vectors, DoS/security torture suite, volatile zeroization, concurrent UDP loopback `--race` stress, simulated 15% loss/reorder, and NAT-rebinding migration) pass (`26/26`). External interoperability testing against `curl` / `quic-go` is pending.

## Verification

```bash
lin fmt --check .
lin check --deny-warnings --include-tests .
lin check --target x86_64-linux --deny-warnings --include-tests .
lin check --target x86_64-windows --deny-warnings --include-tests .
lin check --target wasm32-wasi --deny-warnings --include-tests .
lin test --no-cache .
lin test --no-cache --race .
```

## License

Apache-2.0 — see [LICENSE](LICENSE).
