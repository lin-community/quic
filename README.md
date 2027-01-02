# quic

English | [简体中文](README.zh-CN.md)

Pure-Lin RFC 9000 / 9001 / 9002 QUIC v1, RFC 9114 HTTP/3, and RFC 9204 QPACK transport engine (`v0.1.7`, `Lin >= 0.22.0`) with a strict Sans-IO state machine, header protection, volatile secret zeroization, anti-amplification Retry, Stateless Reset & Version Negotiation codecs, connection migration, and batch native UDP adapter.

## Features

- **Strict Sans-IO Core (`QuicConnection`)**: Decoupled from OS sockets via the `QuicUdpTransport` / `QuicBatchUdpTransport` DIP traits; compiles cleanly on `native`, `x86_64-linux`, `x86_64-windows`, and `wasm32-wasi`.
- **RFC 9001 Packet & Header Protection**: QUIC v1 Initial salt (`0x38762cf7...`), `HKDF-Expand-Label` (`client in`, `server in`, `quic key`, `quic iv`, `quic hp`, `quic ku`), AES-128/256-GCM + AES-ECB HP mask, ChaCha20-Poly1305 + ChaCha20 HP mask, X25519 + Ed25519 handshake, constant-time Retry/Ed25519 verification, RFC 9001 §5.8 Retry Integrity Tag, volatile secret zeroization on discard/key-update/close, and byte-exact RFC 9001 Appendix A.1–A.5 vector verification.
- **Anti-Amplification, Stateless Reset & Version Negotiation**: Strict `<= 3x` pre-validation and post-migration amplification budget, stateless HMAC-SHA256 Retry tokens, RFC 9000 §10.3 constant-time Stateless Reset token derivation & verification (`DeriveStatelessResetToken`, `BuildStatelessResetPacket`, `VerifyStatelessResetPacket`, `QuicConnection.VerifyStatelessReset`), RFC 9000 §17.2.1 Version Negotiation codec (`BuildVersionNegotiationPacket`, `ParseVersionNegotiationPacket`), and 0-RTT early data disabled by default unless an explicit anti-replay guard is configured.
- **RFC 9002 Recovery & Congestion Control**: RTT/RTTVar estimator, exponential PTO backoff, packet-threshold (`3`) and time-threshold fast retransmit, NewReno & Cubic CWND with pacing.
- **Multi-Stream Flow Control & Connection Migration**: `STREAM`, `MAX_DATA`, `MAX_STREAM_DATA`, `MAX_STREAMS`, `RESET_STREAM`, `STOP_SENDING`, `NEW_CONNECTION_ID`, `RETIRE_CONNECTION_ID`, and active `PATH_CHALLENGE` / `PATH_RESPONSE` validation on NAT rebinding.
- **RFC 9114 HTTP/3 & RFC 9204 QPACK**: Full 99-entry QPACK static table (O(1) length + first-byte dispatch) + FIFO dynamic table, HTTP/3 Control (`SETTINGS` / `GOAWAY`) + `HEADERS` / `DATA` streams, zero-allocation `*Into` / span codecs (`ParsePacketHeaderBounds`, `UnprotectPacketInto`, `EncodeStreamFrameSlice`, `DecodeFramesSpansInto`, `QpackEncodeHeadersInto`, `QpackDecodeHeadersInto`, `EncodeH3DataInto`, `EncodeH3HeadersInto`, `DecodeH3FrameSpan`), plus `@file:When(BuildTarget.HAS_NET && BuildTarget.HAS_THREADS)` live `H3Server` / `H3Client` over `std.net.UdpSocket`.

## Installation

Add `quic` to your `lin.toml` (requires `lin = ">=0.22.0"`):

```toml
[dependencies]
"lin-community/quic" = ">=0.1.7"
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

Measured with `lin bench --opt speed --time 200ms --samples 5 .` on `aarch64-macos` (`Lin 0.22.0`, `quic 0.1.7`):

| Benchmark | Median | Mean | Throughput | Allocs |
| --- | ---: | ---: | ---: | ---: |
| `BenchQuicVarintEncodeDecode` | `316.8 ns` | `363.9 ns` | `-` | `0 B / 0` |
| `BenchQuic1RttProtectUnprotect1KB` | `8.3 us` | `8.4 us` | `118.1 MB/s` | `2.5 KB / 8` |
| `BenchQuic1RttProtectUnprotectInto1KB` (zero-alloc) | `2.1 us` | `2.4 us` | `459.0 MB/s` | `0 B / 0` |
| `BenchQuicFrameEncodeDecode` | `3.8 us` | `4.2 us` | `129.9 MB/s` | `930 B / 8` |
| `BenchQuicFrameEncodeDecodeSpans` (zero-alloc) | `484.7 ns` | `532.9 ns` | `1007.4 MB/s` | `0 B / 0` |
| `BenchQpackEncodeDecodeHeaders` | `3.7 us` | `5.3 us` | `-` | `506 B / 6` |
| `BenchQpackEncodeDecodeHeadersInto` | `1.9 us` | `1.9 us` | `-` | `34 B / 2` |
| `BenchH3FrameEncodeDecode` | `631.9 ns` | `635.2 ns` | `1.51 GB/s` | `1.0 KB / 2` |
| `BenchH3FrameEncodeDecodeSpan` (zero-alloc) | `135.1 ns` | `135.6 ns` | `7.06 GB/s` | `0 B / 0` |

## Cross-Target Support & Status

- Checked with zero warnings on `native --include-tests`, `x86_64-linux --include-tests`, `x86_64-windows --include-tests`, and `wasm32-wasi --include-tests` (native UDP `H3Server`/`H3Client` are gated by `HAS_NET && HAS_THREADS`).
- Dependencies: `lin-community/tls` (`>=0.5.0`), `lin-community/bytes` (`>=0.3.6`). Pure Lin (`0` `unsafe`, `0` non-test FFI).
- **Status / Honest Limits**: All `31/31` unit, RFC 9001 Appendix A.1–A.5 golden vector, security/fault-injection (tampered headers, fixed/reserved bits, truncated packets/varints, 3x anti-amplification, stateless reset, version negotiation, stream/connection flow control, `MAX_STREAMS`, selective ACK & loss-recovery edges), volatile zeroization, concurrent UDP loopback `--race`, simulated 15% loss/reorder, and NAT-rebinding migration tests pass under default, `--opt speed`, and `--race` modes. External interoperability testing against `curl` / `quic-go` and 24-hour `x86_64-linux` production soak testing have not yet been run.

## Verification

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

## License

Apache-2.0 — see [LICENSE](LICENSE).
