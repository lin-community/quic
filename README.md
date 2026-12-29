# quic

Pure-Lin RFC 9000 / 9001 / 9002 QUIC v1, RFC 9114 HTTP/3, and RFC 9204 QPACK transport engine.

## Features

- **Strict Sans-IO Core (`QuicConnection`)**: Decoupled from OS sockets via `QuicUdpTransport` DIP trait; compiles cleanly on `native`, `x86_64-linux`, and `wasm32-wasi`.
- **RFC 9001 Packet & Header Protection**: QUIC v1 Initial salt (`0x38762cf7...`), `HKDF-Expand-Label` (`client in`, `server in`, `quic key`, `quic iv`, `quic hp`, `quic ku`), AES-128/256-GCM + AES-ECB HP mask, ChaCha20-Poly1305 + ChaCha20 HP mask, X25519 + Ed25519 handshake, and RFC 9001 §5.8 Retry Integrity Tag.
- **Anti-Amplification & Anti-Replay**: Strict `<= 3x` pre-validation amplification budget, stateless HMAC-SHA256 Retry tokens, and 0-RTT early data disabled by default unless an explicit anti-replay guard is configured.
- **RFC 9002 Recovery & Congestion Control**: RTT/RTTVar estimator, exponential PTO backoff, packet-threshold (3) & time-threshold fast retransmit, NewReno & Cubic CWND + pacing.
- **Multi-Stream Flow Control & Connection Migration**: `STREAM`, `MAX_DATA`, `MAX_STREAM_DATA`, `RESET_STREAM`, `STOP_SENDING`, `NEW_CONNECTION_ID`, `RETIRE_CONNECTION_ID`, and active `PATH_CHALLENGE`/`PATH_RESPONSE` validation on NAT rebinding.
- **RFC 9114 HTTP/3 & RFC 9204 QPACK**: Full 99-entry QPACK static table + FIFO dynamic table, HTTP/3 Control (`SETTINGS`/`GOAWAY`) + `HEADERS`/`DATA` streams, plus `@file:When(BuildTarget.HAS_NET && BuildTarget.HAS_THREADS)` live `H3Server` / `H3Client` over `std.net.UdpSocket`.

## License

Apache-2.0
