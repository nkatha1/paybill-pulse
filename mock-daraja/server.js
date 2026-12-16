// Mock Safaricom Daraja C2B (paybill) callbacks, for local demos only.
// It is NOT Safaricom's service. It sends the same JSON shapes that Daraja sends
// to a business's Validation and Confirmation URLs.
const http = require("http");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 8090);
const SHORTCODE = process.env.SHORTCODE || "600999";
const VALIDATION_URL = process.env.VALIDATION_URL || "http://n8n:5678/webhook/daraja/validation";
const CONFIRMATION_URL = process.env.CONFIRMATION_URL || "http://n8n:5678/webhook/daraja/confirmation";

const sent = new Map(); // TransID -> confirmation payload, for /replay

function transId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";
  let id = "TL";
  for (let i = 0; i < 8; i++) id += chars[crypto.randomInt(chars.length)];
  return id;
}

function nairobiStamp() {
  const d = new Date(Date.now() + 3 * 3600 * 1000);
  return d.toISOString().replace(/[-:T]/g, "").slice(0, 14);
}

function maskPhone(phone) {
  const p = String(phone || "254700000000").replace(/\D/g, "");
  return p.slice(0, 6) + "****" + p.slice(-3);
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  try { return { status: res.status, body: JSON.parse(text) }; }
  catch { return { status: res.status, body: text }; }
}

async function simulate({ account, amount, name, phone }) {
  const [first = "Test", ...rest] = String(name || "Test Customer").trim().split(/\s+/);
  const payload = {
    TransactionType: "Pay Bill",
    TransID: transId(),
    TransTime: nairobiStamp(),
    TransAmount: Number(amount).toFixed(2),
    BusinessShortCode: SHORTCODE,
    BillRefNumber: String(account || ""),
    InvoiceNumber: "",
    OrgAccountBalance: "",
    ThirdPartyTransID: "",
    MSISDN: maskPhone(phone),
    FirstName: first.toUpperCase(),
    MiddleName: "",
    LastName: rest.join(" ").toUpperCase(),
  };

  const validation = await postJson(VALIDATION_URL, payload);
  const accepted = validation.body && String(validation.body.ResultCode) === "0";
  if (!accepted) {
    console.log(`[mock-daraja] ${payload.TransID} rejected at validation (${account})`);
    return { transId: payload.TransID, accepted: false, validation: validation.body };
  }
  const confirmation = await postJson(CONFIRMATION_URL, payload);
  sent.set(payload.TransID, payload);
  console.log(`[mock-daraja] ${payload.TransID} confirmed: KES ${payload.TransAmount} to ${account}`);
  return { transId: payload.TransID, accepted: true, validation: validation.body, confirmation: confirmation.body };
}

function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => { try { resolve(JSON.parse(raw || "{}")); } catch { resolve(null); } });
  });
}

http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") return send(res, 204, {});
    if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true });

    if (req.method === "POST" && req.url === "/simulate") {
      const body = await readBody(req);
      if (!body || !(Number(body.amount) > 0)) return send(res, 400, { error: "Send JSON with account and a positive amount." });
      return send(res, 200, await simulate(body));
    }

    // Daraja may send the same confirmation twice. This replays one to prove it is only counted once.
    if (req.method === "POST" && req.url === "/replay") {
      const body = await readBody(req);
      const payload = body && sent.get(body.transId);
      if (!payload) return send(res, 404, { error: "Unknown transId" });
      const confirmation = await postJson(CONFIRMATION_URL, payload);
      console.log(`[mock-daraja] replayed ${payload.TransID}`);
      return send(res, 200, { transId: payload.TransID, replayed: true, confirmation: confirmation.body });
    }

    send(res, 404, { error: "Not found" });
  } catch (err) {
    console.error("[mock-daraja]", err.message);
    send(res, 502, { error: "Could not reach n8n: " + err.message });
  }
}).listen(PORT, () => console.log(`[mock-daraja] listening on :${PORT}`));
