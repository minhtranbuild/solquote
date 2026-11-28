const STORAGE_KEY = "solquote_v1";
const B58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

const USDC_MINTS = {
  mainnet: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  devnet: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
};

const DEFAULT_RPCS = {
  mainnet: ["https://api.mainnet-beta.solana.com", "https://rpc.ankr.com/solana"],
  devnet: ["https://api.devnet.solana.com"],
};

// Base58 Encode / Decode (pure JS, zero external SDK required)
function base58Encode(bytes) {
  const digits = [0];
  for (let i = 0; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let out = "";
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) out += "1";
  for (let i = digits.length - 1; i >= 0; i--) out += B58_ALPHABET[digits[i]];
  return out;
}

function base58Decode(str) {
  if (!str || typeof str !== "string") return null;
  const bytes = [0];
  for (let i = 0; i < str.length; i++) {
    const val = B58_ALPHABET.indexOf(str[i]);
    if (val < 0) return null;
    let carry = val;
    for (let j = 0; j < bytes.length; j++) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (let i = 0; i < str.length && str[i] === "1"; i++) bytes.push(0);
  return new Uint8Array(bytes.reverse());
}

function isValidSolanaPubkey(addr) {
  const decoded = base58Decode(String(addr || "").trim());
  return decoded !== null && decoded.length === 32;
}

function generateReferenceKey() {
  const arr = new Uint8Array(32);
  crypto.getRandomValues(arr);
  return base58Encode(arr);
}

function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function defaultState() {
  return {
    network: "devnet",
    token: "USDC",
    recipient: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
    invNo: "SQ-2026-001",
    due: todayISO(7),
    from: "Minh Tran Studio",
    to: "Solana Ecosystem Client",
    customRpc: "",
    discount: 0,
    notes: "Payment settles directly on Solana. Keep this invoice open or click Verify On-Chain after sending.",
    reference: generateReferenceKey(),
    items: [
      { desc: "Milestone 1 — Frontend MVP & Solana Pay Integration", qty: 1, rate: 150 },
      { desc: "QA Verification & Documentation", qty: 1, rate: 50 },
    ],
  };
}

function loadStateFromHashOrStorage() {
  try {
    if (window.location.hash && window.location.hash.startsWith("#inv=")) {
      const b64 = window.location.hash.slice(5);
      const parsed = JSON.parse(decodeURIComponent(escape(atob(b64))));
      return { ...defaultState(), ...parsed };
    }
  } catch {
    // Ignore malformed hash
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...defaultState(), ...JSON.parse(raw) };
  } catch {
    // Ignore storage error
  }
  return defaultState();
}

let state = loadStateFromHashOrStorage();

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

function computeTotal() {
  const subtotal = state.items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.rate) || 0), 0);
  const disc = Math.min(Math.max(Number(state.discount) || 0, 0), 100);
  return Math.max(subtotal * (1 - disc / 100), 0);
}

function encodeSolanaPayURL() {
  const recipient = (state.recipient || "").trim();
  const total = computeTotal();
  const amountStr = state.token === "USDC" ? total.toFixed(2) : Number(total.toFixed(6)).toString();
  const params = new URLSearchParams();
  if (total > 0) params.set("amount", amountStr);
  if (state.token === "USDC") {
    params.set("spl-token", USDC_MINTS[state.network] || USDC_MINTS.mainnet);
  }
  if (state.reference) params.set("reference", state.reference);
  if (state.from) params.set("label", state.from);
  if (state.invNo) {
    params.set("message", `Payment for ${state.invNo}`);
    params.set("memo", state.invNo);
  }
  return `solana:${recipient}?${params.toString()}`;
}

function renderItemsEditor() {
  const tbody = document.getElementById("items-body");
  tbody.innerHTML = "";
  state.items.forEach((it, idx) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><input type="text" data-idx="${idx}" data-f="desc" value="${escapeHtml(it.desc)}" /></td>
      <td><input type="number" min="0" step="0.5" data-idx="${idx}" data-f="qty" value="${Number(it.qty) || 0}" /></td>
      <td><input type="number" min="0" step="0.01" data-idx="${idx}" data-f="rate" value="${Number(it.rate) || 0}" /></td>
      <td><button type="button" class="btn btn-danger btn-sm" data-del="${idx}">X</button></td>
    `;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll("input").forEach((inp) => {
    inp.addEventListener("input", () => {
      const i = Number(inp.dataset.idx);
      const f = inp.dataset.f;
      state.items[i][f] = f === "desc" ? inp.value : Number(inp.value) || 0;
      saveState();
      renderInvoice();
    });
  });

  tbody.querySelectorAll("button[data-del]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.items.splice(Number(btn.dataset.del), 1);
      if (state.items.length === 0) state.items.push({ desc: "Deliverable", qty: 1, rate: 10 });
      saveState();
      renderItemsEditor();
      renderInvoice();
    });
  });
}

function renderQR(uri) {
  const wrap = document.getElementById("qr-container");
  if (typeof QRCode !== "undefined") {
    try {
      const qr = new QRCode({
        content: uri,
        padding: 2,
        width: 150,
        height: 150,
        color: "#0f172a",
        background: "#ffffff",
        ecl: "M",
      });
      wrap.innerHTML = qr.svg();
      return;
    } catch {}
  }
  wrap.innerHTML = `<div style="font-size:11px;text-align:center;color:#475569;padding:8px;">QR library unavailable offline.<br/>Use Copy URI or Open Wallet.</div>`;
}

function renderInvoice() {
  const validAddr = isValidSolanaPubkey(state.recipient);
  const errEl = document.getElementById("recipient-err");
  if (!validAddr) {
    errEl.textContent = "Invalid Solana Base58 public key (must decode to 32 bytes).";
    errEl.style.display = "block";
  } else {
    errEl.style.display = "none";
  }

  const total = computeTotal();
  const unit = state.token;
  document.getElementById("p-from").textContent = state.from || "Freelancer";
  document.getElementById("p-network-badge").textContent = `Solana ${state.network === "mainnet" ? "Mainnet-Beta" : "Devnet"}`;
  document.getElementById("p-inv-no").textContent = state.invNo || "SQ-001";
  document.getElementById("p-due").textContent = state.due || "";
  document.getElementById("p-asset").textContent = `${unit} (${state.network})`;
  document.getElementById("p-to").textContent = state.to || "Client";
  document.getElementById("p-recipient").textContent = state.recipient || "";

  document.getElementById("p-items").innerHTML = state.items
    .map((it) => {
      const sub = (Number(it.qty) || 0) * (Number(it.rate) || 0);
      return `<tr>
        <td>${escapeHtml(it.desc)}</td>
        <td class="num">${Number(it.qty) || 0}</td>
        <td class="num">${sub === 0 ? "0" : Number(it.rate).toFixed(2)} ${unit}</td>
        <td class="num"><strong>${sub.toFixed(2)} ${unit}</strong></td>
      </tr>`;
    })
    .join("");

  document.getElementById("p-total").textContent = `${total.toFixed(unit === "USDC" ? 2 : 4)} ${unit}`;
  document.getElementById("p-notes").textContent = state.notes || "";
  document.getElementById("p-ref").textContent = state.reference;

  const uri = encodeSolanaPayURL();
  document.getElementById("p-uri").textContent = uri;
  document.getElementById("btn-open-wallet").href = uri;
  renderQR(uri);
}

// ---------- On-Chain Solana JSON-RPC Settlement Verification ----------
async function rpcCall(endpoint, method, params) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${endpoint}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error.message || JSON.stringify(json.error));
  return json.result;
}

async function rpcCallWithFallback(method, params) {
  const endpoints = state.customRpc?.trim()
    ? [state.customRpc.trim(), ...(DEFAULT_RPCS[state.network] || [])]
    : [...(DEFAULT_RPCS[state.network] || [])];

  let lastErr = null;
  for (const ep of endpoints) {
    try {
      return await rpcCall(ep, method, params);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("All RPC endpoints failed");
}

function validateTransactionSettlement(txResult) {
  if (!txResult || !txResult.meta) {
    return { ok: false, reason: "Transaction not found or not yet confirmed." };
  }
  if (txResult.meta.err !== null) {
    return { ok: false, reason: "Transaction failed on-chain (meta.err != null)." };
  }

  const recipient = state.recipient.trim();
  const total = computeTotal();

  if (state.token === "SOL") {
    const expectedLamports = BigInt(Math.round(total * 1_000_000_000));
    const keys = (txResult.transaction?.message?.accountKeys || []).map((k) =>
      typeof k === "string" ? k : k.pubkey
    );
    const idx = keys.indexOf(recipient);
    if (idx < 0) return { ok: false, reason: "Recipient address not found in transaction accounts." };
    const pre = BigInt(txResult.meta.preBalances?.[idx] ?? 0);
    const post = BigInt(txResult.meta.postBalances?.[idx] ?? 0);
    const delta = post - pre;
    if (delta < expectedLamports) {
      return { ok: false, reason: `Received ${Number(delta) / 1e9} SOL, expected at least ${total} SOL.` };
    }
    return { ok: true, amountText: `${(Number(delta) / 1e9).toFixed(4)} SOL` };
  }

  // SPL USDC verification (6 decimals)
  const expectedUnits = BigInt(Math.round(total * 1_000_000));
  const mint = USDC_MINTS[state.network] || USDC_MINTS.mainnet;
  const preTokens = txResult.meta.preTokenBalances || [];
  const postTokens = txResult.meta.postTokenBalances || [];

  const sumByOwnerMint = (arr) =>
    arr
      .filter((b) => b.mint === mint && b.owner === recipient)
      .reduce((acc, b) => acc + BigInt(b.uiTokenAmount?.amount || "0"), 0n);

  const delta = sumByOwnerMint(postTokens) - sumByOwnerMint(preTokens);
  if (delta < expectedUnits) {
    return {
      ok: false,
      reason: `Received ${(Number(delta) / 1e6).toFixed(2)} USDC, expected at least ${total.toFixed(2)} USDC.`,
    };
  }
  return { ok: true, amountText: `${(Number(delta) / 1e6).toFixed(2)} USDC` };
}

// Exposed for automated unit/E2E verification as well as live RPC checks
window.__solquoteVerifyTxObject = validateTransactionSettlement;

function setStatus(kind, pillText, htmlMsg) {
  const pill = document.getElementById("pay-status");
  pill.className = "status-pill " + (kind === "ok" ? "st-ok" : kind === "err" ? "st-err" : "st-wait");
  pill.textContent = pillText;
  document.getElementById("verify-msg").innerHTML = htmlMsg;
}

async function verifySignature(sig) {
  setStatus("wait", "Checking Tx...", `Fetching transaction <code>${escapeHtml(sig.slice(0, 16))}...</code>`);
  try {
    const tx = await rpcCallWithFallback("getTransaction", [
      sig,
      { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" },
    ]);
    const verdict = validateTransactionSettlement(tx);
    const clusterParam = state.network === "devnet" ? "?cluster=devnet" : "";
    const explorerUrl = `https://explorer.solana.com/tx/${encodeURIComponent(sig)}${clusterParam}`;
    if (verdict.ok) {
      setStatus(
        "ok",
        "Settled On-Chain",
        `Verified <strong>${escapeHtml(verdict.amountText)}</strong> settled! <a href="${explorerUrl}" target="_blank" rel="noopener">View on Solana Explorer &rarr;</a>`
      );
    } else {
      setStatus("err", "Mismatch", `${escapeHtml(verdict.reason)} <a href="${explorerUrl}" target="_blank" rel="noopener">Inspect Tx</a>`);
    }
  } catch (err) {
    setStatus(
      "err",
      "RPC Blocked / Error",
      `Could not query RPC from browser (${escapeHtml(err.message)}). Paste a CORS-enabled Custom RPC URL (e.g., Helius free tier) above or check Solana Explorer directly.`
    );
  }
}

async function verifyByReference() {
  if (!isValidSolanaPubkey(state.recipient)) {
    setStatus("err", "Invalid Address", "Fix the recipient Solana public key first.");
    return;
  }
  setStatus("wait", "Querying Solana...", `Checking signatures for reference <code>${escapeHtml(state.reference.slice(0, 14))}...</code>`);
  try {
    const sigs = await rpcCallWithFallback("getSignaturesForAddress", [
      state.reference,
      { limit: 10, commitment: "confirmed" },
    ]);
    const validSig = Array.isArray(sigs) ? sigs.find((s) => s.err === null) : null;
    if (!validSig) {
      setStatus("wait", "Awaiting Payment", "No confirmed transaction found for this reference key yet.");
      return;
    }
    await verifySignature(validSig.signature);
  } catch (err) {
    const refUrl = `https://explorer.solana.com/address/${encodeURIComponent(state.reference)}${state.network === "devnet" ? "?cluster=devnet" : ""}`;
    setStatus(
      "err",
      "RPC Blocked / CORS",
      `Public RPC returned an error (${escapeHtml(err.message)}). Paste a free Helius/QuickNode RPC URL in Custom RPC above, or <a href="${refUrl}" target="_blank" rel="noopener">inspect reference on Solana Explorer &rarr;</a>.`
    );
  }
}

function bindEvents() {
  const fields = [
    ["sq-network", "network", "str"],
    ["sq-token", "token", "str"],
    ["sq-recipient", "recipient", "str"],
    ["sq-inv-no", "invNo", "str"],
    ["sq-due", "due", "str"],
    ["sq-from", "from", "str"],
    ["sq-to", "to", "str"],
    ["sq-rpc", "customRpc", "str"],
    ["sq-discount", "discount", "num"],
    ["sq-notes", "notes", "str"],
  ];

  fields.forEach(([id, key, type]) => {
    const el = document.getElementById(id);
    el.value = state[key] ?? "";
    const evt = el.tagName === "SELECT" ? "change" : "input";
    el.addEventListener(evt, () => {
      state[key] = type === "num" ? Number(el.value) || 0 : el.value;
      saveState();
      renderInvoice();
    });
  });

  document.getElementById("btn-add-item").addEventListener("click", () => {
    state.items.push({ desc: "Additional Milestone", qty: 1, rate: 50 });
    saveState();
    renderItemsEditor();
    renderInvoice();
  });

  document.getElementById("btn-new-ref").addEventListener("click", () => {
    state.reference = generateReferenceKey();
    saveState();
    renderInvoice();
    setStatus("wait", "Awaiting Payment", "Generated a fresh reference key for this invoice.");
  });

  document.getElementById("btn-copy-uri").addEventListener("click", async () => {
    const uri = encodeSolanaPayURL();
    try {
      await navigator.clipboard.writeText(uri);
      document.getElementById("btn-copy-uri").textContent = "Copied!";
      setTimeout(() => (document.getElementById("btn-copy-uri").textContent = "Copy URI"), 1500);
    } catch {
      alert(uri);
    }
  });

  document.getElementById("btn-share-link").addEventListener("click", async () => {
    const shareObj = { ...state, customRpc: "" };
    const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(shareObj))));
    const url = `${window.location.origin}${window.location.pathname}#inv=${encoded}`;
    try {
      await navigator.clipboard.writeText(url);
      document.getElementById("btn-share-link").textContent = "Link Copied!";
      setTimeout(() => (document.getElementById("btn-share-link").textContent = "Copy Client Pay Link"), 1800);
    } catch {
      alert(url);
    }
  });

  document.getElementById("btn-verify-tx").addEventListener("click", verifyByReference);
  document.getElementById("btn-verify-sig").addEventListener("click", () => {
    const sig = document.getElementById("manual-sig").value.trim();
    if (sig) verifySignature(sig);
  });
}

bindEvents();
renderItemsEditor();
renderInvoice();
