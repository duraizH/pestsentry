# PestSentry

**Service records and customer reports for pest control professionals. Built for Canada, Ontario first.**

A technician finishes a job, fills in a five-step mobile form (site, inspection, products applied, aftercare, photos and signature), and gets:

- a record checked against the province's documentation rules: PCP registration numbers, every placement location, applicator and operator licence numbers, customer precautions
- a locked record kept for the province's retention period (2 years in Ontario under O. Reg. 63/09), where later changes are signed amendments
- a printable, customer-ready report (browser "Save as PDF") with an optional AI-written plain-English summary

Around that record sits the business side, for owners and administrators:

- **Customers**: contacts, billing and service addresses, access notes, tags, balance, service and contact history
- **Invoices**: province taxes, discounts, price list; emailed with a PDF and a private link, with payments, receipts and statements
- **Finance**: money in and out, who owes what and for how long, sales tax summary, expenses, CSV exports
- **Messages**: every email sent, plus logged calls, texts and notes
- **Marketing & reminders**: consent-checked campaigns, and automatic invoice, follow-up and next-service reminders

Owners get a dashboard, a product catalogue, team management with instant lock-out, and full visibility into AI usage and misuse attempts.

## What's in the repo

```
backend/    Node 20+ / Express 5 API (MongoDB via Mongoose, Supabase Storage, Gemini)
  src/config        env validation, plans, province rules (data, not code)
  src/services      compliance checker, AI summary pipeline (facts → guards → quota → provider)
  src/routes        auth, records, products, team, org, usage, stats
  scripts/          v1→v2 migration, zero-setup dev server
  test/             unit + end-to-end tests against in-memory MongoDB
frontend/   React 19 + Vite + Tailwind v4 + RTK Query
  src/three         procedural three.js scenes (scroll story, bug specimen)
  src/pages         landing, auth, dashboard, records, record wizard, report, team, settings
docs/       ARCHITECTURE.md · COMPLIANCE-CANADA.md · DEPLOYMENT.md
Dockerfile · docker-compose.yml · render.yaml · .github/workflows/ci.yml
```

## Run it locally (no setup)

```bash
cd backend && npm install && npm run dev:memory   # API on :3001 with an in-memory DB, mock AI, local photo storage
cd frontend && npm install && npm run dev         # web app on :5173 (proxies /api)
```

Open http://localhost:5173, scroll the landing page, then **Start free trial** to create a company.

To explore with sample data, run `node scripts/seed-demo.js` in `backend/` while the API is running, then sign in with the details it prints.
Email is off until `SMTP_URL` is set: messages are saved and marked as not delivered, so testing never reaches a customer.

With a real database and keys: `cp backend/.env.example backend/.env`, fill it in, and run `npm run dev` in `backend/`.
The whole stack in containers: `docker compose up --build` (see docs/DEPLOYMENT.md).

## Tests

```bash
cd backend && npm test          # unit + API tests (downloads a MongoDB binary on first run)
cd frontend && npm run lint && npm run build
```

## Upgrading from v1

v2 changes the data model (companies, compliance records). Back up the database, then:

```bash
cd backend && node scripts/migrate-v2.js --dry-run && node scripts/migrate-v2.js
```

Each v1 user becomes the owner of their own company and keeps their password. Old records become drafts (v1 never captured PCP or licence numbers), with the original kept in `legacy`. Photo URLs become private storage paths. See docs/DEPLOYMENT.md for the full checklist.

## Author

Duraiz: [GitHub](https://github.com/xCyanidex) · [LinkedIn](https://www.linkedin.com/in/duraizhaider/)
