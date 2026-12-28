# Architecture

## Shape

```
Browser (React SPA)
   │  access token (15 min, memory only) + refresh token (httpOnly cookie, rotated)
   ▼
Load balancer ──► N × stateless API containers (Express 5)
                     │            │                │
                     ▼            ▼                ▼
                 MongoDB      Supabase Storage   Gemini API
               (Atlas, CA)   (private bucket,    (only for AI summaries,
                              signed URLs)        metered and cached)
```

The API holds no state in memory that matters for correctness:

| Concern | Where it lives | Why it scales |
|---|---|---|
| Sessions | `sessions` collection (hashed refresh tokens, TTL index) | Any instance can refresh any session |
| AI quotas | `counters` collection, atomic conditional `$inc` | Limits are exact across any number of instances |
| Job numbers | `organizations.jobCounter`, atomic `$inc` | No duplicates under concurrency (also a unique index) |
| Photos | Supabase Storage, private; DB stores the path | No local disk; URLs are short-lived signed links |
| Burst rate limits | in-process memory | Approximate per instance; swap in `rate-limit-redis` if needed |

Containers handle `SIGTERM` gracefully (drain, then close Mongo), expose `/healthz` (liveness) and `/readyz` (DB connected), log JSON with secrets redacted, and validate all config at boot.

## Multi-tenancy and roles

Every document carries `orgId`, and every query is scoped by it. Roles:

- **owner**: created at sign-up; can do everything; cannot be demoted or deactivated by others
- **admin**: customers, invoices, finance, messages, marketing; manage team, products, company settings; void records; see all records and AI usage
- **technician**: create and edit their **own** records only; can search (not browse) customers to fill in a job

Deactivating a user bumps `tokenVersion` and deletes their sessions. The auth middleware loads the user on every request, so the lock-out takes effect on the next request.

## Record lifecycle

`draft` → `completed` (locked) → optional `void`

- **Completing** runs the province checklist (`src/config/provinces.js` + `services/compliance/check.js`). If anything required is missing, the API returns 422 with the list. It then snapshots the applicator and operator names and licence numbers and sets `retainUntil`.
- **Completed** records cannot be deleted, and their photos cannot be removed. Edits require a reason and are stored as `amendments` (who, when, which fields), plus an audit log entry.
- **Drafts** can be deleted by their author or an admin. **Void** (admins only) keeps the record but freezes it.

## AI summaries: cost and abuse controls

v1 called Gemini on every button press with the whole database document (ids, URLs, customer data). Nothing was saved or limited, so any employee could run it in a loop.

v2 design:

1. **The compliance report needs no AI.** Every regulated field (products, PCP numbers, amounts, locations, licences) is printed straight from the structured record. A model never rewrites regulated facts, and the report costs nothing to produce.
2. **AI writes only the optional customer narrative**, and only from a minimal *facts* object (`services/ai/facts.js`). Customer name, phone, email and street address are never sent. That is better for privacy (PIPEDA), and the request is a fraction of v1's size (v1 serialised the entire Mongoose document into the prompt).
3. **Content-hash cache.** The facts are hashed. If the record has not changed, the stored narrative comes back at no cost. Viewing or printing a report never calls the model.
4. **Re-roll cap** per record (`AI_MAX_REGENERATIONS_PER_RECORD`, default 3), after which the text can only be edited by hand.
5. **Quotas, reserved before the call and released if the provider fails:**
   - per company per month (from the plan, overridable per company)
   - per person per day (`AI_USER_DAILY_LIMIT`, overridable per person on the Team page)
   - plus a short burst limiter (6/min per user)
6. **No prompt surface.** The endpoint takes only a record id. Instructions are fixed (`services/ai/prompt.js`), output is forced into a small JSON schema with `maxOutputTokens: 600`, and the server clamps it again. It cannot be steered into writing essays or code.
7. **Injection screening** of free-text fields before any tokens are spent. Clear attempts ("ignore previous instructions", "write me a cover letter") are blocked. Weaker signals are allowed but flagged. The model also returns `relevant: false` for off-topic input, and that result is not saved.
8. **Ledger** (`aiusages`): every call is recorded with its outcome (`generated`, `cached`, `blocked`, `quota_exceeded`, `failed`), tokens and latency. Owners see per-person usage, re-rolls per record and every flagged attempt.
9. **Kill switches:** turn AI off for the company, or limit it to managers.

Each summary is one small request (a few hundred input tokens, output capped at 600). Multiply by the plan cap and your model's current price to get the worst-case monthly AI cost per customer; the ledger records actual token counts so you can check it against your bill. Cached views cost nothing.

Provider choice sits behind `services/ai/providers/*` (`gemini`, `mock`). Adding another provider is one file with a `generate(facts)` function.

## Customers, invoices and money

- **Integer cents everywhere.** `lib/money.js` is the only place totals are computed. The web form mirrors it for a live preview; the server's result is what is stored.
- **Taxes** default from the province where the work was done (`config/taxes.js`) and can be edited per invoice. BC, SK and MB provincial sales tax is never added silently.
- **Invoice lifecycle:** `draft` → `open` → `paid`, or `void`. Sent, viewed, partly paid and overdue are derived. The number is assigned on issue, so deleted drafts leave no gaps. Issued invoices cannot be edited or deleted: void and copy instead.
- **Concurrency:** invoices use optimistic concurrency, so two payments recorded at once cannot both apply.
- **Customer links** (`/i/:token`) use a 256-bit random token. They expose only what is on the invoice, are never cached or indexed, and are redacted from logs.
- **Finance** uses payment and expense dates for cash figures and the invoice date for sales tax.

## Email

Every email is a `messages` document. Sends from a button are attempted at once; everything else is picked up by the worker (`services/worker.js`), which runs inside the API process. Each step claims work atomically, so any number of instances can run it.

- **At most once:** campaign and reminder messages carry a unique `dedupeKey`. A message interrupted mid-send is marked failed for a person to check rather than sent again.
- **Retries** after 5 minutes, 25 minutes and 2 hours; permanent rejections fail at once. A daily limit per company protects the shared sending domain.
- **CASL:** campaigns and next-service reminders need express consent, or implied consent from the last two years, checked when queued and again on delivery. They carry the mailing address and one-click unsubscribe. Invoices, receipts and visit reminders are transactional.
- **No SMTP configured:** development records messages as `simulated`; production refuses to send.

## Frontend

- Route-level code splitting. The three.js chunk (~250 kB gzipped) loads only on the marketing and login pages; the signed-in app's first load is ~120 kB gzipped.
- RTK Query with a single-flight token refresh on 401. Nothing sensitive is stored in localStorage.
- Print stylesheet for the report (letter size), so PDFs come from the browser with no server rendering cost.
- 3D scenes are procedural (no model files). Cockroaches are one merged geometry drawn with a single instanced draw call; a vertex shader animates a tripod walk per instance and curls the legs when the bug dies. The landing story is driven by scroll position, so scrolling back reverses it.

## Not done yet (sensible next steps)

- Billing (Stripe Checkout + webhooks setting `plan` and `planStatus`); the plan fields and limits are already enforced.
- Card payments on the customer invoice page (Stripe or Moneris).
- Emailing the service report to the customer (invoices already do this).
- Quotes and recurring invoices for contract customers.
- Two-way texting and an inbox: replies currently go to the company's own email.
- Offline drafts for basements with no signal (service worker + IndexedDB queue).
- French (Québec) UI and report.
- Province rules for BC, AB and QC verified against their regulations (see COMPLIANCE-CANADA.md).
