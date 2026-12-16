-- Paybill Pulse database.
-- invoices: what customers owe.  validations: every Daraja validation request.
-- payments: every confirmed M-Pesa payment (one row per M-Pesa transaction ID).

-- "inv 1001", "INV1001" and "INV-1001" all become "INV1001".
CREATE OR REPLACE FUNCTION norm_ref(t text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT regexp_replace(upper(coalesce(t, '')), '[^A-Z0-9]', '', 'g') $$;

CREATE TABLE IF NOT EXISTS invoices (
    invoice_no  TEXT PRIMARY KEY,
    customer    TEXT NOT NULL,
    email       TEXT,
    amount      NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    paid        NUMERIC(12, 2) NOT NULL DEFAULT 0,
    due_date    DATE,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_norm ON invoices (norm_ref(invoice_no));

CREATE TABLE IF NOT EXISTS validations (
    id          SERIAL PRIMARY KEY,
    trans_id    TEXT NOT NULL,
    bill_ref    TEXT,
    amount      NUMERIC(12, 2),
    msisdn      TEXT,
    payer_name  TEXT,
    outcome     TEXT NOT NULL,          -- accepted | unknown_account | already_paid
    invoice_no  TEXT,
    checked_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
    trans_id    TEXT PRIMARY KEY,       -- M-Pesa receipt; Daraja can resend, so this keeps it once
    amount      NUMERIC(12, 2) NOT NULL,
    bill_ref    TEXT,
    msisdn      TEXT,
    payer_name  TEXT,
    invoice_no  TEXT REFERENCES invoices (invoice_no),
    received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Demo invoices. All names and emails are made up.
INSERT INTO invoices (invoice_no, customer, email, amount, due_date) VALUES
  ('INV-2001', 'Amina Wanjiru',     'amina.wanjiru@example.com',     4500,  CURRENT_DATE + 3),
  ('INV-2002', 'Brian Otieno',      'brian.otieno@example.com',      12000, CURRENT_DATE + 5),
  ('INV-2003', 'Cherono Kiplagat',  'cherono.kiplagat@example.com',  2500,  CURRENT_DATE + 2),
  ('INV-2004', 'David Mwangi',      'david.mwangi@example.com',      8000,  CURRENT_DATE + 7),
  ('INV-2005', 'Esther Achieng',    'esther.achieng@example.com',    3200,  CURRENT_DATE + 1),
  ('INV-2006', 'Faith Njeri',       'faith.njeri@example.com',       15000, CURRENT_DATE + 10),
  ('INV-2007', 'George Kamau',      'george.kamau@example.com',      6800,  CURRENT_DATE + 4),
  ('INV-2008', 'Halima Abdi',       'halima.abdi@example.com',       1500,  CURRENT_DATE + 2),
  ('INV-2009', 'Ian Mutua',         'ian.mutua@example.com',         9000,  CURRENT_DATE + 6),
  ('INV-2010', 'Joy Wambui',        'joy.wambui@example.com',        5000,  CURRENT_DATE + 3),
  ('INV-2011', 'Kevin Omondi',      'kevin.omondi@example.com',      7500,  CURRENT_DATE + 8),
  ('INV-2012', 'Lucy Chebet',       'lucy.chebet@example.com',       2000,  CURRENT_DATE + 1)
ON CONFLICT (invoice_no) DO NOTHING;
