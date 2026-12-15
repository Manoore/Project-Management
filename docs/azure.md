# Running PlanAscend on Azure: UAT and production

PlanAscend is one Next.js app, so the website and the API deploy together. Two copies run side by side, matching the existing PatientEngagement-uat and PatientEngagement-prod layout:

| | UAT | Production |
| --- | --- | --- |
| Resource group | `PlanAscend-uat` | `PlanAscend-prod` |
| Address | `https://uat.planascend.com` | `https://app.planascend.com` |
| Web app (App Service, Linux, Node 22) | `planascend-uat` | `planascend-prod` |
| Database (PostgreSQL flexible server 17) | `planascend-uat-db`, database `planascend` | `planascend-prod-db`, database `planascend` |
| Deploys | Every merge to main | When someone runs "Deploy to Azure" and picks production |

Shared by both:

| Piece | Where |
| --- | --- |
| Email (Communication Services + Email Communication Services, domain planascend.com) | `PlanAscend-prod` |
| Microsoft sign-in (one Entra app registration with both addresses) | Entra ID |
| Daily rules at 13:00 UTC (8 AM Eastern) | GitHub Actions (`.github/workflows/daily-rules.yml`) |

Region: **East US** for everything. Names of web apps and database servers must be unique across Azure; add a suffix if one is taken and use your names below.

## 1. Resource groups

Resource groups, Create: `PlanAscend-uat` and `PlanAscend-prod`, both East US.

## 2. Databases (do this once for each environment)

Azure Database for PostgreSQL flexible servers, Create:

- Resource group `PlanAscend-uat` (or `-prod`), server `planascend-uat-db` (or `planascend-prod-db`), region East US, version 17.
- Workload type Development, then Configure server: Burstable B1ms, 32 GB. Production can move up later.
- Authentication: PostgreSQL only. Admin user `paadmin` and a strong password, different for each server.
- Networking: public access, tick "Allow public access from any Azure service", and add your current client IP for the data copy.
- After it's created: Databases, Add, `planascend`.

## 3. Web apps (once for each environment)

App Services, Create, Web App:

- Resource group `PlanAscend-uat` (or `-prod`), name `planascend-uat` (or `planascend-prod`), Publish Code, Runtime Node 22 LTS, OS Linux, region East US.
- Plan: a new Basic B1 plan in each group.
- Afterwards, Configuration, General settings: Startup command `node startup.js`, Always on: On, SCM Basic Auth Publishing Credentials: On. Save.

## 4. Email (once, in PlanAscend-prod)

1. Email Communication Services, Create: `planascend-email`, data location United States.
2. Open it, Provision domains, Add domain, Custom domain: `planascend.com`. Give the TXT, SPF and DKIM records it shows to whoever runs DNS, then press Verify for each once they're added.
3. Communication Services, Create: `planascend-comms`, data location United States.
4. Open it, Email, Domains, Connect domain: planascend.com.
5. Keys: copy the connection string. Both web apps use it.

## 5. Microsoft sign-in (once)

Entra ID, App registrations, New registration:

1. Name `PlanAscend`. Accounts in this organizational directory only.
2. Redirect URI, Web: `https://app.planascend.com/api/auth/sso/callback`.
3. After it's created, Authentication, add a second Web redirect URI: `https://uat.planascend.com/api/auth/sso/callback`. While DNS isn't ready, also add the `https://planascend-uat.azurewebsites.net/api/auth/sso/callback` form.
4. Overview: copy the Application (client) ID and the Directory (tenant) ID.
5. Certificates & secrets, New client secret, 24 months. Copy the value (shown once) and note the expiry date.
6. Optional, for roles from groups: Token configuration, Add groups claim, Security groups. Create groups such as "PlanAscend Admins" and "PlanAscend Viewers" and note their Object IDs.

People are matched by their Microsoft account. On first sign-in an existing PlanAscend account with the same email is linked; otherwise a new one is made. With the admin or viewer group set, the groups decide each person's role at every sign-in. Email and password sign-in keeps working alongside it.

## 6. DNS for planascend.com

- The email records from step 4.
- `uat` CNAME to `planascend-uat.azurewebsites.net`, and `app` CNAME to `planascend-prod.azurewebsites.net`.
- The `asuid.uat` and `asuid.app` TXT records that each web app shows under Custom domains, Add custom domain.

Then in each web app: Custom domains, Add custom domain, with an App Service managed certificate.

## 7. App settings (each web app, Settings, Environment variables)

| Name | UAT | Production |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://paadmin:PASSWORD@planascend-uat-db.postgres.database.azure.com:5432/planascend?sslmode=require` | same form with the prod server and password |
| `APP_URL` | `https://uat.planascend.com` | `https://app.planascend.com` |
| `EMAIL_FROM` | `DoNotReply@planascend.com` | `DoNotReply@planascend.com` |
| `AZURE_COMMUNICATION_CONNECTION_STRING` | the connection string from step 4 | the same |
| `CRON_SECRET` | a long random string | a different long random string |
| `ENTRA_TENANT_ID` | Directory (tenant) ID | the same |
| `ENTRA_CLIENT_ID` | Application (client) ID | the same |
| `ENTRA_CLIENT_SECRET` | the client secret value | the same |
| `ENTRA_ALLOWED_GROUP_ID` | optional: only this group may sign in | optional |
| `ENTRA_ADMIN_GROUP_ID`, `ENTRA_VIEWER_GROUP_ID` | optional | optional |
| `SCM_DO_BUILD_DURING_DEPLOYMENT` | `false` | `false` |
| `ADMIN_SETUP_CODE`, `ALLOW_SIGNUP` | copy from Vercel if used | copy from Vercel if used |

If a password contains characters such as `@`, `:` or `/`, URL-encode them in `DATABASE_URL`.

## 8. GitHub (repository Settings, Environments)

Create two environments, `uat` and `production`. In `production`, add yourself under Required reviewers and limit Deployment branches to `main`.

In each environment:

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `AZURE_WEBAPP_PUBLISH_PROFILE` | That web app's Overview, Download publish profile; paste the whole file |
| Secret | `CRON_SECRET` | Same as that web app's setting |
| Variable | `AZURE_WEBAPP_NAME` | `planascend-uat` or `planascend-prod` |
| Variable | `AZURE_APP_URL` | Same as that web app's `APP_URL` |

Every merge to main then deploys to UAT. To release to production, open Actions, Deploy to Azure, Run workflow, pick production. An environment without its settings is skipped, so nothing deploys until it's set up.

## 9. Data

From a computer with the PostgreSQL 17 client tools:

```sh
pg_dump --no-owner --no-acl -Fc "$OLD_DATABASE_URL" -f planascend.dump
pg_restore --no-owner --no-acl -d "$PROD_DATABASE_URL" planascend.dump
```

UAT can start empty (the first account to sign up becomes admin) or take a copy of production for realistic testing. For the final switch, copy production again right before pointing `app.planascend.com` at Azure; changes made on Vercel after the copy won't carry over.

## 10. Check and switch over

1. Open `https://<web app>.azurewebsites.net/api/health`: the region is East US and `roundTripMs` is small.
2. Sign in with Microsoft and with a password, open a board, and send yourself a password reset email.
3. Once production is live on Azure, remove the cron from `vercel.json` or pause the Vercel project so the daily rules don't run twice.
