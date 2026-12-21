# Moving the website to Google Cloud Run

The site and API run on Cloud Run in Mumbai. Firebase Hosting sits in front for the web address and CDN.
The database stays where it is, so no shop data moves.

**Status, 20 December 2026:** the code is ready and tested on a Mac. Nothing exists on Google Cloud yet, and the
image itself has not been built by Cloud Build.

## Cost

| | Free each month | Then |
|---|---|---|
| Cloud Run | 2 million requests, plus computing time | Pay per use |
| Firebase Hosting | 10 GB sent to visitors | $0.15 per GB |

Kada Ledger had about 32,000 requests in the 30 days to 20 December 2026. Build images and data sent between Google
services can add small charges. The service is capped at 3 copies. A budget alert warns; it does not stop charges.

After a quiet spell the first visit takes a few seconds longer, because nothing runs while nobody is using it.

## First-time setup

1. **Check the project.** `FIREBASE_PROJECT_ID` in Vercel must be the project you deploy to (`the-kada` by default).
   If it isn't, stop: `scripts/deploy-cloud-run.sh` assumes they match.
2. **Billing (owner).** Google Cloud console → Billing → link a billing account, then Budgets & alerts → add a small budget.
   This also moves Firebase to its pay-as-you-go Blaze plan.
3. **Turn on the services:** Cloud Run, Cloud Build, Artifact Registry, Secret Manager and Firebase Hosting. Create a
   Docker repository called `kadaledger` in `asia-south1`, with a clean-up policy that keeps the last 3 images.
4. **Secrets (owner).** Secret Manager → create these, copying each value from Vercel → kadaledger → Environment Variables:
   `JWT_SECRET`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `RAZORPAY_KEY_SECRET`.
   Keep `JWT_SECRET` exactly the same, or everyone is signed out. Give the service's account the
   *Secret Manager Secret Accessor* role.
5. **Deploy:** `RAZORPAY_KEY_ID=<the public key id from Vercel> scripts/deploy-cloud-run.sh`
6. **Test on the `the-kada.web.app` address** before touching the domain: sign in, open a customer, add an entry, export a backup.
7. **Check visitor addresses.** Login limits count attempts per address, and `TRUSTED_PROXY_HOPS=2` is our expectation of
   how Google passes it on. Confirm it with a real request through the web address. If it is wrong, one busy
   address could lock out other shops, or the limit could be dodged.
8. **Switch the domain (owner).** Firebase Hosting → Add custom domain → `ledger.thekada.in`, then replace the `ledger` record at
   the DNS provider with what it shows. The certificate can take up to a day.

Google sign-in, Razorpay webhooks and the phone apps use `https://ledger.thekada.in`, so they need no change.

## Good to know

- Anyone can also reach the service at its own `run.app` address, where the per-address limit is easier to dodge.
  The limits per phone number, and the overall limit on admin sign-in, still apply there.
- There are no scheduled jobs to move. The two on Vercel did nothing and were removed on 21 December 2026.
- Pushing `main` still deploys to Vercel only. Cloud Run changes when you run the script.
- To go back, restore the old `ledger` DNS record. Vercel must be unpaused first.
