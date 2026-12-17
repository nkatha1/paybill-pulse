// Paybill Pulse, browser demo.
// The real system runs these rules in n8n and PostgreSQL (see db/init.sql and n8n/workflows).
// Here the same rules run in your browser, against made-up invoices, so the dashboard
// works on a static host. Refresh the page to start again.
(function () {
  "use strict";

  var normRef = function (t) { return String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); };

  var invoices = [
    ["INV-2001", "Amina Wanjiru", 4500], ["INV-2002", "Brian Otieno", 12000],
    ["INV-2003", "Cherono Kiplagat", 2500], ["INV-2004", "David Mwangi", 8000],
    ["INV-2005", "Esther Achieng", 3200], ["INV-2006", "Faith Njeri", 15000],
    ["INV-2007", "George Kamau", 6800], ["INV-2008", "Halima Abdi", 1500],
    ["INV-2009", "Ian Mutua", 9000], ["INV-2010", "Joy Wambui", 5000],
    ["INV-2011", "Kevin Omondi", 7500], ["INV-2012", "Lucy Chebet", 2000]
  ].map(function (r) {
    return { invoice_no: r[0], customer: r[1], email: r[1].toLowerCase().replace(" ", ".") + "@example.com", amount: r[2], paid: 0 };
  });
  var payments = [];     // like the payments table: one row per M-Pesa receipt
  var validations = [];  // like the validations table
  var sent = {};         // confirmations already sent, so they can be replayed
  var clock = Date.now() - 6 * 60 * 1000;

  function now() { clock = Math.max(clock + 1000, Date.now()); return clock; }
  function transId() {
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789", id = "TL";
    for (var i = 0; i < 8; i++) id += chars[Math.floor(Math.random() * chars.length)];
    return id;
  }
  function findInvoice(ref) {
    var k = normRef(ref);
    return invoices.filter(function (i) { return normRef(i.invoice_no) === k; })[0] || null;
  }

  // Workflow 1: Daraja asks "can this payment go ahead?"
  function validate(p) {
    var inv = findInvoice(p.BillRefNumber);
    var outcome = !inv ? "unknown_account" : inv.paid >= inv.amount ? "already_paid" : "accepted";
    validations.push({ trans_id: p.TransID, bill_ref: p.BillRefNumber, amount: Number(p.TransAmount),
      payer_name: p.name, outcome: outcome, invoice_no: inv && inv.invoice_no, at: p.at });
    return outcome === "accepted" ? { ResultCode: "0", ResultDesc: "Accepted" } : { ResultCode: "C2B00012", ResultDesc: "Rejected" };
  }

  // Workflow 2: Daraja reports a completed payment. Each TransID is counted once.
  function confirm(p) {
    if (payments.some(function (x) { return x.trans_id === p.TransID; })) return { ResultCode: 0, ResultDesc: "Success" };
    var inv = findInvoice(p.BillRefNumber), amount = Number(p.TransAmount);
    payments.push({ trans_id: p.TransID, amount: amount, bill_ref: p.BillRefNumber, payer_name: p.name,
      invoice_no: inv && inv.invoice_no, at: p.at });
    if (inv) {
      inv.paid += amount;
      var status = inv.paid === inv.amount ? "paid" : inv.paid > inv.amount ? "overpaid" : "underpaid";
      window.dispatchEvent(new CustomEvent("pulse:receipt", { detail: {
        to: inv.email, customer: inv.customer, invoice_no: inv.invoice_no, trans_id: p.TransID,
        amount: amount, invoice_amount: inv.amount, paid: inv.paid, balance: inv.amount - inv.paid, status: status } }));
    }
    return { ResultCode: 0, ResultDesc: "Success" };
  }

  // The mock Daraja service: validation first, confirmation only if accepted.
  function simulate(body) {
    var p = { TransID: transId(), TransAmount: Number(body.amount).toFixed(2), BillRefNumber: String(body.account || ""),
      name: String(body.name || "Test Customer").toUpperCase(), at: now() };
    var v = validate(p);
    if (v.ResultCode !== "0") return { transId: p.TransID, accepted: false, validation: v };
    sent[p.TransID] = p;
    return { transId: p.TransID, accepted: true, validation: v, confirmation: confirm(p) };
  }

  // Workflow 3: the numbers behind the dashboard (same shape as the SQL query).
  function data() {
    var running = {};
    var paidFeed = payments.slice().sort(function (a, b) { return a.at - b.at; }).map(function (p) {
      var inv = p.invoice_no && findInvoice(p.invoice_no);
      running[p.invoice_no] = (running[p.invoice_no] || 0) + p.amount;
      return { kind: "payment", trans_id: p.trans_id, amount: p.amount, bill_ref: p.bill_ref, payer_name: p.payer_name,
        invoice_no: p.invoice_no, at: new Date(p.at).toISOString(), outcome: null,
        paid_after: inv ? running[p.invoice_no] : null, invoice_amount: inv ? inv.amount : null };
    });
    var rejected = validations.filter(function (v) { return v.outcome !== "accepted"; }).map(function (v) {
      return { kind: "rejected", trans_id: v.trans_id, amount: v.amount, bill_ref: v.bill_ref, payer_name: v.payer_name,
        invoice_no: v.invoice_no, at: new Date(v.at).toISOString(), outcome: v.outcome, paid_after: null, invoice_amount: null };
    });
    var feed = paidFeed.concat(rejected).sort(function (a, b) { return a.at < b.at ? 1 : -1; }).slice(0, 30);
    var received = payments.reduce(function (s, p) { return s + p.amount; }, 0);
    return {
      generated_at: new Date().toISOString(),
      totals: { received: received, payments: payments.length,
        unmatched: payments.filter(function (p) { return !p.invoice_no; }).reduce(function (s, p) { return s + p.amount; }, 0) },
      rejected: rejected.length,
      invoices: invoices.map(function (i) { return { invoice_no: i.invoice_no, customer: i.customer, amount: i.amount, paid: i.paid }; }),
      feed: feed
    };
  }

  // A little history, so the page isn't empty on first load.
  [["INV-2011", 7500, "Kevin Omondi"], ["SCHOOL FEES", 1000, "Tom Wekesa"], ["inv 2005", 3200, "Esther Achieng"],
   ["INV2002", 6000, "Brian Otieno"]].forEach(function (r) { simulate({ account: r[0], amount: r[1], name: r[2] }); });

  var json = function (body) {
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } }));
  };
  var realFetch = window.fetch.bind(window);
  window.MOCK_DARAJA_URL = "demo://daraja";
  window.fetch = function (url, opts) {
    var u = String(url), body = opts && opts.body ? JSON.parse(opts.body) : {};
    if (/\/webhook\/pulse\/data$/.test(u)) return json(data());
    if (u === "demo://daraja/simulate") return json(simulate(body));
    if (u === "demo://daraja/replay") {
      var p = sent[body.transId];
      return json(p ? { transId: p.TransID, replayed: true, confirmation: confirm(p) } : { error: "Unknown transId" });
    }
    return realFetch(url, opts);
  };
})();
