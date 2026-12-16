# Paybill Pulse

Real-time M-Pesa paybill automation with **n8n** and **PostgreSQL**. Every payment is checked **before** the customer's money moves, recorded exactly once, matched to its invoice, and answered with an emailed receipt. A live dashboard shows it all as it happens.

![Payments arriving on the live dashboard](docs/demo.gif)

Runs entirely on your machine with Docker, against a **mock** of Safaricom's Daraja C2B API. No Safaricom account needed.

## The problem

Businesses that take M-Pesa paybill payments deal with the same three problems every day:

1. **Wrong account numbers.** A customer types `RENT DEC` instead of an invoice number. The money arrives, and someone has to work out who it's from.
2. **Duplicate callbacks.** Daraja can send the same payment confirmation more than once. Count it twice and your books are wrong.
3. **Slow follow-up.** Customers don't know their payment was received, and finance doesn't know which invoices are still open.

## What Paybill Pulse does

| When | What happens |
|---|---|
| A customer starts a payment | Daraja asks the **validation** webhook first. An unknown account number, or an invoice already paid in full, is **rejected**, so the money never moves. |
| The payment completes | The **confirmation** webhook saves it **once per M-Pesa receipt**, matches it to the invoice, and updates the balance, all in one SQL statement. |
| Daraja resends the same payment | It's recognised and ignored. No double count, no second email. |
| A new payment is recorded | The customer is emailed a receipt: paid in full, part payment, or overpaid. |
| Any time | The live dashboard shows payments arriving, rejections, and each invoice filling up. |

Account numbers are matched however the customer types them: `INV-2002`, `INV2002` and `inv 2002` are the same invoice.

| Live dashboard | Receipt email |
|---|---|
| ![Dashboard](docs/dashboard.png) | ![Receipt](docs/receipt-email.png) |

## Architecture

```mermaid
sequenceDiagram
    participant C as Customer (M-Pesa)
    participant D as Daraja (mock)
    participant N as n8n
    participant P as PostgreSQL
    participant M as Email (Mailpit)

    C->>D: Pay bill, account "INV 2002", KES 5,000
    D->>N: POST /webhook/daraja/validation
    N->>P: Is there an open invoice INV-2002?
    P-->>N: yes
    N-->>D: ResultCode 0 (accept)
    D->>N: POST /webhook/daraja/confirmation
    N->>P: Insert payment ON CONFLICT DO NOTHING, update balance
    P-->>N: new payment, 5,000 of 12,000
    N->>M: Receipt: part payment
    N-->>D: Success
```

| Workflow | Webhook | Job |
|---|---|---|
| **Pulse 1 – Daraja validation** | `POST /webhook/daraja/validation` | Accept or reject the account number before payment |
| **Pulse 2 – Daraja confirmation** | `POST /webhook/daraja/confirmation` | Record once, update the invoice, email a receipt |
| **Pulse 3 – Live dashboard** | `GET /webhook/pulse` and `/webhook/pulse/data` | Serve the dashboard page and its live data |

## Quick start

You need **Docker Desktop** and **Git**.

1. Clone the repo:
   ```bash
   git clone https://github.com/nkatha1/paybill-pulse.git
   cd paybill-pulse
   ```
2. Create your settings file:
   ```bash
   cp .env.example .env        # Windows PowerShell: copy .env.example .env
   ```
3. Open `.env` and replace `change-me-to-a-long-random-string` with your own random text.
4. Start everything:
   ```bash
   docker compose up -d --build
   ```
5. Wait about a minute, then open the dashboard: **http://localhost:5678/webhook/pulse**
6. Click **Send payment**, **Pay with a wrong account number**, or **Send 5 random payments**, and watch it update.
7. Read the receipts at **http://localhost:8025**.

To replay a scripted story instead (Git Bash on Windows):

```bash
./scripts/run-demo.sh
```

The workflows and credentials are imported and published automatically on first start.

## Design decisions

- **Reject at the door.** Validation stops a bad account number before the customer pays, which is cheaper than tracing the money afterwards.
- **The M-Pesa receipt is the key.** `trans_id` is the primary key, and inserts use `ON CONFLICT DO NOTHING`, so a resent callback can never be counted twice. That holds even when two requests arrive at the same moment.
- **One statement, one truth.** Recording the payment and updating the invoice balance happen in a single SQL statement, so they can't get out of step.
- **Each feed row tells its own story.** A running total per invoice means a payment that left an invoice short still shows SHORT, even after a later payment completes it.
- **Always answer Daraja.** The confirmation webhook replies *Success* even when the receipt email fails, so Daraja doesn't keep retrying a payment that's already saved.

## Moving to the real Daraja sandbox

The mock sends the same JSON shapes as Daraja's C2B callbacks. To use the real sandbox:

1. Create an app on the Safaricom developer portal and get its consumer key and secret.
2. Expose n8n on a public HTTPS address, for example with a tunnel.
3. Register your validation and confirmation URLs for your shortcode with Daraja's C2B register URL API.
4. Check the current Daraja documentation for field names and result codes, because they change.

## Project structure

```
docker-compose.yml        n8n, PostgreSQL, mock Daraja, Mailpit, one-time setup
db/init.sql               tables, reference normaliser, 12 demo invoices
mock-daraja/              mock Daraja C2B service (Node, no dependencies)
dashboard/index.html      live dashboard (served by n8n)
n8n/workflows/            the three workflows
n8n/import.sh             imports and publishes them on first start
scripts/run-demo.sh       scripted demo story
docs/                     screenshots and demo GIF
```

## Useful commands

```bash
docker compose logs -f n8n mock-daraja      # watch requests arrive
docker compose exec postgres psql -U pulse -d pulse -c "select * from payments;"
docker compose down -v                      # stop and wipe all data
```

## Tested with

n8n 2.49.9, PostgreSQL 16, Node 20. Every scenario above was run end to end against a real n8n instance.

## Author

**Patience Nkatha**, Nairobi, Kenya

Uses made-up customers and a mock of Safaricom's Daraja API. Not affiliated with Safaricom. M-Pesa is a trademark of its owner.
