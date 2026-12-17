"""Builds demo/index.html from dashboard/index.html.

The demo is the same dashboard, with demo/engine.js standing in for n8n, PostgreSQL
and the mock Daraja service, so it can be hosted as a static page.
Run from the repo root:  python3 scripts/build-demo.py
"""
from pathlib import Path

root = Path(__file__).resolve().parent.parent
html = (root / "dashboard" / "index.html").read_text(encoding="utf-8")

STYLE = """
.demo-bar{background:var(--ink);color:var(--sheet);font-size:.92rem}
.demo-bar .wrap{display:flex;flex-wrap:wrap;gap:.4rem 1.2rem;align-items:center;justify-content:space-between;padding:.65rem 0}
.demo-bar a{color:var(--sheet);font-weight:700}
.receipts{margin-top:1.5rem}
.receipts ul{list-style:none;margin:0;padding:0}
.receipts li{display:grid;grid-template-columns:1fr auto;gap:.2rem 1rem;padding:.75rem 0;border-top:1px solid var(--rule)}
.receipts li:first-child{border-top:0}
.receipts .to{font-family:var(--slip);font-size:.9rem;color:var(--muted)}
.receipts .what{font-weight:700}
.receipts .empty{display:block;color:var(--muted)}
"""

BAR = """<div class="demo-bar"><div class="wrap">
  <span><b>Browser demo.</b> The same rules as the real n8n and PostgreSQL system, running on this page with made-up customers. Refresh to start again.</span>
  <a href="https://github.com/nkatha1/paybill-pulse">See the real code on GitHub</a>
</div></div>
"""

RECEIPTS = """
  <section class="panel sim receipts" aria-labelledby="rc-title">
    <h2 id="rc-title">Receipts emailed</h2>
    <p class="help">In the real system n8n emails these. Here you see what would have been sent.</p>
    <ul id="receipts" aria-live="polite"><li class="empty">Send a payment to see its receipt.</li></ul>
  </section>
"""

RECEIPT_JS = """<script>
(function () {
  var list = document.getElementById("receipts");
  var label = { paid: "Paid in full", underpaid: "Part payment", overpaid: "Overpaid" };
  var money = new Intl.NumberFormat("en-KE", { maximumFractionDigits: 0 });
  window.addEventListener("pulse:receipt", function (e) {
    var r = e.detail, li = document.createElement("li");
    var bal = r.balance > 0 ? "Balance KES " + money.format(r.balance) : r.balance < 0 ? "KES " + money.format(-r.balance) + " extra" : "Nothing left to pay";
    li.innerHTML = '<span class="what"></span><span class="to"></span><span class="to"></span>';
    li.children[0].textContent = label[r.status] + ": KES " + money.format(r.amount) + " for " + r.invoice_no;
    li.children[1].textContent = r.to;
    li.children[2].textContent = bal + ", receipt " + r.trans_id;
    var empty = list.querySelector(".empty"); if (empty) empty.remove();
    list.insertBefore(li, list.firstChild);
    while (list.children.length > 6) list.removeChild(list.lastChild);
  });
})();
</script>
"""

def swap(text, old, new):
    assert text.count(old) == 1, old
    return text.replace(old, new)

html = swap(html, "<title>Paybill Pulse: live M-Pesa payments</title>",
            "<title>Paybill Pulse demo: M-Pesa payments, live</title>")
html = swap(html, "</style>", STYLE + "</style>")
html = swap(html, "<body>\n", "<body>\n" + BAR)
html = swap(html, "This goes through the mock Daraja service, which calls the same validation and confirmation webhooks Safaricom would.",
            "Each payment is checked first (validation), then recorded (confirmation), the same two steps Safaricom's Daraja API uses.")
html = swap(html, "\n  <footer>", RECEIPTS + "\n  <footer>")
html = swap(html, "Can't reach n8n. Retrying…", "Demo paused. Retrying…")
html = swap(html, "<script>\n(function () {\n  \"use strict\";",
            '<script src="engine.js"></script>\n' + RECEIPT_JS + "<script>\n(function () {\n  \"use strict\";")

out = root / "demo" / "index.html"
out.write_text(html, encoding="utf-8")
print("wrote", out.relative_to(root))
