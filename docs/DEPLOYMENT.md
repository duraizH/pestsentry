# Deployment

The app ships as **one Docker image**: the API serves the built React app. It is stateless, so it scales by adding instances behind any load balancer.

## Services you need

| Service | Recommended | Notes |
|---|---|---|
| App hosting | Render (`render.yaml` included), Fly.io, AWS ECS/App Runner, Azure Container Apps | Any container host. Choose a Canadian region where offered (data residency is a selling point to Canadian customers) |
| MongoDB | MongoDB Atlas, **AWS ca-central-1 (Montréal)** | M10+ for production (backups, point-in-time restore). Records are legal documents; turn backups on |
| Photo storage | Supabase Storage, **private** bucket | Create bucket `pest-sentry` with "Public" **off** |
| Email | Any SMTP provider: Postmark, Amazon SES (ca-central-1), Resend, SendGrid | Verify your sending domain (SPF, DKIM, DMARC) before going live, or invoices land in spam |
| AI | Google Gemini API key | Optional: without one, the built-in mock writer is used |

## Environment

See `backend/.env.example`. Required: `MONGO_URI`, `JWT_SECRET` (32+ random chars). In production also set `SMTP_URL`, `MAIL_FROM`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY` and `APP_URL`. Configuration is validated at boot; a bad value stops the container with a clear message.

`GEMINI_MODEL` defaults to `gemini-2.5-flash-lite`. If Google retires that model, set the variable to its replacement; no code change is needed.

## Render

1. Push the repo, then in Render choose **New → Blueprint** and select it. `render.yaml` creates an autoscaling web service (2–6 instances) with a health check on `/readyz`.
2. Fill in the `sync: false` variables (Mongo URI, Supabase, Gemini, APP_URL). `JWT_SECRET` is generated.

## Docker Compose (single server / staging)

```bash
cp backend/.env.example .env    # set JWT_SECRET; Supabase/Gemini optional
docker compose up --build -d    # MongoDB + app on :3001
```

## Upgrading the existing v1 deployment: checklist

1. **Rotate keys.** v1 committed a Supabase anon key in `frontend/src/supabaseClient.js`. It is in git history and should be considered public; rotate the project's API keys in Supabase. Also rotate `GEMINI_API_KEY` if it was ever shared.
2. **Back up MongoDB** (Atlas snapshot or `mongodump`).
3. Deploy v2 with the new environment variables (`SECRET` is now `JWT_SECRET`, `MONGO_URI` is unchanged).
4. Run the migration once: `node scripts/migrate-v2.js --dry-run`, check the output, then run it without `--dry-run`. In a container: `docker compose exec app node scripts/migrate-v2.js`.
5. **Make the Supabase bucket private.** Migrated photos are stored as paths and served through signed URLs, so v1's public links stop working, which is the intent.
6. Every v1 user is now the owner of a 30-day trial company. Ask them to add their operator licence number in Settings and their own licence number in their profile.

## Scaling notes

- **Horizontal:** add instances. Sessions, quotas and job numbers are all in MongoDB with atomic updates.
- **Database:** indexes are declared on every model and synced at boot. The heaviest queries (record lists, dashboard aggregation) are all prefixed by `orgId`.
- **Rate limiting:** burst limits are per instance. For strict global limits, add Redis and `rate-limit-redis` in `src/middleware/rateLimits.js`.
- **AI provider outages:** the call has a timeout (`AI_TIMEOUT_MS`); quota is refunded on failure and the user gets a clear "nothing was charged" message. Records and reports never depend on the AI.
- **CDN:** Vite outputs fingerprinted assets under `/assets` with `Cache-Control: immutable`, so any CDN in front can cache them indefinitely.
