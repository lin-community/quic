(() => {
  "use strict";
  const root = document.documentElement;
  const isZh = root.dataset.defaultLang === "zh" || root.lang.toLowerCase().startsWith("zh");
  const t = (en, zh) => (isZh ? zh : en);

  const themeBtn = document.getElementById("themeBtn");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      try { localStorage.setItem("lin-doc-theme", next); } catch {}
    });
  }

  const menuBtn = document.getElementById("menuBtn");
  const mainNav = document.getElementById("mainNav");
  if (menuBtn && mainNav) {
    menuBtn.addEventListener("click", () => {
      const open = !mainNav.classList.contains("open");
      mainNav.classList.toggle("open", open);
      menuBtn.setAttribute("aria-expanded", String(open));
    });
    mainNav.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => {
      mainNav.classList.remove("open");
      menuBtn.setAttribute("aria-expanded", "false");
    }));
  }

  async function copyText(text, btn) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    const label = btn && btn.querySelector("[data-copy-label]");
    if (label) {
      const orig = label.textContent;
      label.textContent = t("Copied", "已复制");
      setTimeout(() => { label.textContent = orig; }, 1400);
    }
  }

  document.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const v = btn.getAttribute("data-copy");
      if (v) copyText(v, btn);
    });
  });

  // QUIC v1 / HTTP/3 Packet & Loss-Recovery Frame Inspector
  const wireBar = document.getElementById("quicWireBar");
  const wireMeta = document.getElementById("quicWireMeta");
  const metricsEl = document.getElementById("quicMetrics");
  const flowEl = document.getElementById("quicFlow");
  const badgesEl = document.getElementById("quicBadges");
  const codeOut = document.getElementById("quicCodeOut");
  const benchOut = document.getElementById("quicBenchOut");
  const copyBtn = document.getElementById("copyQuicCode");
  if (!wireBar || !codeOut) return;

  const st = { space: "1rtt", layer: "h3", loss: "cubic0" };

  const SPACES = {
    initial: {
      meta: ["Long Header · Initial (0xC0) · QUIC v1 · 1200 B min datagram", "长包头 · Initial (0xC0) · QUIC v1 · 最小 1200 B 数据报"],
      segs: [
        ["hdr", 18, "Long Hdr (7B)", "长包头 (7B)"],
        ["cid", 20, "DCID+SCID+Tok", "DCID+SCID+Token"],
        ["pay", 44, "CRYPTO + PADDING (>=1157B)", "CRYPTO + PADDING (>=1157B)"],
        ["tag", 18, "AEAD Tag (16B)", "AEAD 标签 (16B)"]
      ],
      overhead: ["43 B + pad", "43 B + 填充"],
      crypto: ["Initial Salt + AES-128-GCM", "Initial Salt + AES-128-GCM"],
      hp: ["AES-ECB HP Mask", "AES-ECB 包头掩码"],
      flow: [
        ["Derive initial keys via HKDF-Expand-Label (0x38762cf7... salt).", "使用 QUIC v1 盐值 (0x38762cf7...) 与 HKDF-Expand-Label 派生 Initial 密钥。"],
        ["Enforce <= 3x anti-amplification budget before address validation.", "地址验证完成前严格执行 <= 3x 防放大配额（RFC 9000 s8.1）。"],
        ["Carry X25519 CRYPTO ClientHello and zeroize Initial secrets on discard.", "携带 X25519 CRYPTO 握手并在丢弃阶段对 Initial 密钥易失清零。"]
      ]
    },
    handshake: {
      meta: ["Long Header · Handshake (0xE0) · X25519 + Ed25519 transcript", "长包头 · Handshake (0xE0) · X25519 + Ed25519 握手抄本"],
      segs: [
        ["hdr", 18, "Long Hdr (7B)", "长包头 (7B)"],
        ["cid", 20, "DCID+SCID+PN", "DCID+SCID+PN"],
        ["pay", 44, "CRYPTO Finished + ACK", "CRYPTO Finished + ACK"],
        ["tag", 18, "AEAD Tag (16B)", "AEAD 标签 (16B)"]
      ],
      overhead: ["42 B fixed", "42 B 固定"],
      crypto: ["HKDF quic key / quic iv", "HKDF quic key / quic iv"],
      hp: ["AES-ECB / ChaCha20 HP", "AES-ECB / ChaCha20 掩码"],
      flow: [
        ["Verify Ed25519 signature in constant time over handshake transcript.", "以恒定时间校验对端 Ed25519 签名与 TLS 1.3 握手抄本。"],
        ["Track Handshake ACK ranges in dedicated RFC 9002 packet space.", "在独立 Handshake 包号空间跟踪选择性 ACK 与丢包恢复。"],
        ["Install 1-RTT app keys and volatile-zeroize discarded Handshake secrets.", "安装 1-RTT 应用密钥并对废弃 Handshake 密钥执行易失清零。"]
      ]
    },
    "1rtt": {
      meta: ["Short Header · 1-RTT (0x40 + Key Phase) · Zero-alloc span hotpath", "短包头 · 1-RTT (0x40 + Key Phase) · 零分配 span 热路径"],
      segs: [
        ["hdr", 14, "Flags (1B)", "标志位 (1B)"],
        ["cid", 18, "DCID+PN (10B)", "DCID+PN (10B)"],
        ["pay", 50, "STREAM / H3 HEADERS+DATA / ACK", "STREAM / H3 HEADERS+DATA / ACK"],
        ["tag", 18, "AEAD Tag (16B)", "AEAD 标签 (16B)"]
      ],
      overhead: ["27 B / pkt", "27 B / 包"],
      crypto: ["AES-128/256-GCM / ChaCha20", "AES-128/256-GCM / ChaCha20"],
      hp: ["Key Update (quic ku)", "密钥轮换 (quic ku)"],
      flow: [
        ["Unprotect 1 KB 1-RTT in-place via UnprotectPacketInto (2.1 us, 0 B).", "通过 UnprotectPacketInto 原地解密 1 KB 1-RTT 包（2.1 us，0 B）。"],
        ["Decode frames via DecodeFramesSpansInto (484.7 ns, 1007.4 MB/s, 0 B).", "使用 DecodeFramesSpansInto 零分配解码帧（484.7 ns，1007.4 MB/s）。"],
        ["Enforce MAX_DATA / MAX_STREAM_DATA / MAX_STREAMS & key-phase rotation.", "执行 MAX_DATA / MAX_STREAM_DATA / MAX_STREAMS 流控与密钥更新。"]
      ]
    },
    retry: {
      meta: ["Long Header · Retry (0xF0) · HMAC-SHA256 Token + RFC 9001 s5.8 Tag", "长包头 · Retry (0xF0) · HMAC-SHA256 令牌 + RFC 9001 s5.8 标签"],
      segs: [
        ["hdr", 18, "Retry Hdr (7B)", "Retry 头 (7B)"],
        ["cid", 20, "DCID+SCID (16B)", "DCID+SCID (16B)"],
        ["pay", 40, "HMAC-SHA256 Retry Token", "HMAC-SHA256 Retry 令牌"],
        ["tag", 22, "Integrity Tag (16B)", "完整性标签 (16B)"]
      ],
      overhead: ["39 B + token", "39 B + 令牌"],
      crypto: ["AES-128-GCM Fixed Key", "AES-128-GCM 固定密钥"],
      hp: ["Constant-Time Verify", "恒定时间校验"],
      flow: [
        ["Server emits stateless Retry when cfg.requireRetry = true.", "开启 cfg.requireRetry = true 时服务端先签发无状态 Retry。"],
        ["Seals RFC 9001 s5.8 Retry Integrity Tag with QUIC v1 fixed key & nonce.", "使用 RFC 9001 s5.8 固定密钥与 nonce 生成 16 字节完整性标签。"],
        ["Client verifies tag in constant time and retries Initial with token.", "客户端恒定时间验签后携带令牌重发 Initial 解除 3x 放大限制。"]
      ]
    }
  };

  function buildCode() {
    const alg = st.loss === "newreno_nat" ? ".NewReno" : ".Cubic";
    const lines = [
      "import quic",
      "",
      "var cfg = quic.QuicConfig.DefaultClient(\"example.local\")",
      "cfg.congestionAlgorithm = " + alg
    ];
    if (st.space === "retry") lines.push("cfg.requireRetry = true // RFC 9001 s5.8 Retry");
    lines.push("var conn = try quic.QuicConnection.NewClient(\"127.0.0.1:4433\", cfg, 12345u64)");
    if (st.loss === "cubic15") {
      lines.push("var sim = quic.MemoryLossyTransport.New(\"127.0.0.1:50001\", 150, 4, 42u64) // 15% loss/reorder");
    } else if (st.loss === "newreno_nat") {
      lines.push("var sim = quic.MemoryLossyTransport.New(\"127.0.0.1:50001\", 0, 0, 42u64)");
      lines.push("sim.RebindLocalAddr(\"127.0.0.1:50002\") // PATH_CHALLENGE / PATH_RESPONSE");
    }
    if (st.layer === "h3") {
      lines.push("var h3 = quic.H3Connection.New(quic.H3Settings.Default())");
      lines.push("let req = quic.H3Request.Get(\"example.local\", \"/health\")");
      lines.push("// let sid = try h3.SendRequest(var conn, req)");
    } else {
      lines.push("// let sid = try conn.OpenStream(true)");
      lines.push("// try conn.StreamWrite(sid, payload, true)");
    }
    lines.push("match try conn.PollTransmit(0) {");
    lines.push("    .Some(dgram) => { /* send via QuicUdpTransport / QuicBatchUdpTransport */ }");
    lines.push("    .None => {}");
    lines.push("}");
    return lines.join("\n");
  }

  function render() {
    const sp = SPACES[st.space];
    const idx = isZh ? 1 : 0;
    wireMeta.textContent = sp.meta[idx];

    wireBar.innerHTML = "";
    sp.segs.forEach(([cls, flex, en, zh]) => {
      const d = document.createElement("div");
      d.className = "wire-seg " + cls;
      d.style.flex = String(flex);
      d.textContent = isZh ? zh : en;
      wireBar.appendChild(d);
    });

    const lossTxt = st.loss === "cubic0"
      ? t("Cubic · 0% Loss", "Cubic · 0% 丢包")
      : st.loss === "cubic15"
        ? t("Cubic · 15% Loss/Reorder", "Cubic · 15% 丢包/乱序")
        : t("NewReno · NAT Rebind", "NewReno · NAT 重绑定");

    metricsEl.innerHTML = "";
    [
      [sp.overhead[idx], t("Header + Tag Overhead", "包头与 AEAD 开销")],
      [sp.crypto[idx], t("Protection Suite", "加密与保护套件")],
      [lossTxt, t("Recovery / CC Preset", "恢复与拥塞预设")]
    ].forEach(([v, l]) => {
      const tile = document.createElement("div");
      tile.className = "metric-tile";
      const s = document.createElement("strong");
      s.textContent = v;
      const p = document.createElement("span");
      p.textContent = l;
      tile.append(s, p);
      metricsEl.appendChild(tile);
    });

    const extra = st.loss === "cubic15"
      ? t("RFC 9002: kPacketThreshold = 3 + time threshold 9/8*max(srtt,latest) + exponential PTO.", "RFC 9002：包阈值 3 + 时间阈值 9/8*max(srtt,latest) + 指数 PTO 退避。")
      : st.loss === "newreno_nat"
        ? t("NAT Migration: PATH_CHALLENGE / PATH_RESPONSE + <= 3x amplification budget until validated.", "NAT 迁移：触发 PATH_CHALLENGE / PATH_RESPONSE，验证前重启 <= 3x 防放大配额。")
        : st.layer === "h3"
          ? t("HTTP/3 + QPACK: 99-entry O(1) static table + FIFO dynamic table + Control SETTINGS/GOAWAY.", "HTTP/3 + QPACK：99 项 O(1) 静态表 + FIFO 动态表 + 控制流 SETTINGS/GOAWAY。")
          : t("Raw QUIC Streams: head-of-line-free bidi/uni STREAM frames + RESET_STREAM / STOP_SENDING.", "原生 QUIC 流：无队头阻塞双向/单向 STREAM 帧，支持 RESET_STREAM 与 STOP_SENDING。");

    flowEl.innerHTML = "";
    sp.flow.map((f) => f[idx]).concat([extra]).forEach((line) => {
      const d = document.createElement("div");
      d.className = "flow-step";
      d.textContent = line;
      flowEl.appendChild(d);
    });

    badgesEl.innerHTML = "";
    [
      t("Strict Sans-IO · 0 FFI", "严格 Sans-IO · 0 FFI"),
      "RFC 9001 A.1-A.5",
      sp.hp[idx],
      st.layer === "h3" ? "RFC 9114 H3 + RFC 9204 QPACK" : "RFC 9000 STREAM Mux"
    ].forEach((b) => {
      const el = document.createElement("span");
      el.className = "posture-badge";
      el.textContent = b;
      badgesEl.appendChild(el);
    });

    const snippet = buildCode();
    codeOut.textContent = snippet;
    if (copyBtn) copyBtn.setAttribute("data-copy", snippet);
    if (benchOut) {
      benchOut.textContent = st.layer === "h3"
        ? [
            "BenchH3FrameEncodeDecodeSpan (0-alloc):  135.1 ns | 7.06 GB/s  | 0 B / 0",
            "BenchQpackEncodeDecodeHeadersInto:       1.9 us   | 99-entry   | 34 B / 2",
            "BenchQuic1RttProtectUnprotectInto1KB:    2.1 us   | 459.0 MB/s | 0 B / 0"
          ].join("\n")
        : [
            "BenchQuicFrameEncodeDecodeSpans (0-alloc): 484.7 ns | 1007.4 MB/s | 0 B / 0",
            "BenchQuic1RttProtectUnprotectInto1KB:      2.1 us   | 459.0 MB/s  | 0 B / 0",
            "BenchQuicVarintEncodeDecode:               316.8 ns | RFC 9000    | 0 B / 0"
          ].join("\n");
    }
  }

  document.querySelectorAll("[data-group]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const g = btn.getAttribute("data-group");
      const v = btn.getAttribute("data-value");
      if (!g || !v) return;
      st[g] = v;
      document.querySelectorAll('[data-group="' + g + '"]').forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
      render();
    });
  });

  render();
})();
