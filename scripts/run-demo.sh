#!/usr/bin/env bash
# Plays a short story through the mock Daraja service. Open the dashboard first:
#   http://localhost:5678/webhook/pulse
set -euo pipefail
MOCK="${MOCK:-http://localhost:8090}"
pay() {
  echo "-- $1"
  curl -s -X POST "$MOCK/simulate" -H 'Content-Type: application/json' -d "$2"; echo; sleep 1.5
}
pay "Full payment, reference typed in lower case"  '{"account":"inv 2003","amount":2500,"name":"Cherono Kiplagat"}'
pay "Part payment"                                  '{"account":"INV2002","amount":5000,"name":"Brian Otieno"}'
pay "Overpayment"                                   '{"account":"INV-2008","amount":2000,"name":"Halima Abdi"}'
pay "Wrong account number (rejected)"               '{"account":"RENT DEC","amount":1000,"name":"Tom Wekesa"}'
pay "Invoice already paid (rejected)"               '{"account":"INV-2003","amount":500,"name":"Cherono Kiplagat"}'
last=$(curl -s -X POST "$MOCK/simulate" -H 'Content-Type: application/json' \
  -d '{"account":"INV-2002","amount":7000,"name":"Brian Otieno"}')
echo "-- Rest of the part payment"; echo "$last"
id=$(echo "$last" | sed -E 's/.*"transId":"([A-Z0-9]+)".*/\1/')
sleep 1.5
echo "-- Daraja resends $id (must not be counted twice)"
curl -s -X POST "$MOCK/replay" -H 'Content-Type: application/json' -d "{\"transId\":\"$id\"}"; echo
echo
echo "Done. Dashboard: http://localhost:5678/webhook/pulse   Receipts: http://localhost:8025"
