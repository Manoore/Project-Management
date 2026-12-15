# Running Loomwork on Azure (US) at app.planascend.com

Loomwork is one Next.js app, so the website and the API deploy together. On Azure it uses:

| Piece | Azure service | Replaces |
| --- | --- | --- |
| Website and API | App Service (Linux, Node 22) | Vercel |
| Database | Azure Database for PostgreSQL, Flexible Server | Current Postgres |
| Email (sign-in, reset, invites) | Azure Communication Services Email | Resend |
| Daily rules at 13:00 UTC (8 AM Eastern) | GitHub Actions schedule (`.github/workflows/daily-rules.yml`) | Vercel Cron |

Put everything in **East US** (next to the existing PatientEngagement groups) in one resource group, `Loomwork-prod`. The site lives at **app.planascend.com**.

## 1. Create the resources (Azure portal)

1. **Resource group:** `Loomwork-prod`, region East US.
2. **PostgreSQL Flexible Server:** version 17, region East US. Burstable B1ms is enough to start. Region East US.
   - Under Networking, allow public access from Azure services. Add your own IP if you'll run the data copy from your computer.
   - Create a database named `loomwork`.
3. **App Service:** Publish = Code, Runtime = Node 22 LTS, OS = Linux, region East US. A Basic B1 plan is enough to start. Turn on "Always On".
   - Under Configuration, General settings, set the **Startup command** to `node startup.js`.
4. **Communication Services:** data location United States.
   - Create an **Email Communication Service** with data location United States.
   - Add your domain, verify it with the DNS records Azure shows (SPF, DKIM), and create a sender such as `DoNotReply@planascend.com`.
   - Connect the email domain to the Communication Services resource.
   - Copy its **connection string** from Keys.

## 2. App settings (App Service, Environment variables)

| Name | Value |
| --- | --- |
| `DATABASE_URL` | `postgresql://USER:PASSWORD@SERVER.postgres.database.azure.com:5432/loomwork?sslmode=require` |
| `APP_URL` | The site's address, `https://app.planascend.com` (or the azurewebsites.net address until DNS is ready) |
| `EMAIL_FROM` | The sender you created, `DoNotReply@planascend.com` |
| `AZURE_COMMUNICATION_CONNECTION_STRING` | The Communication Services connection string |
| `CRON_SECRET` | A long random string (the same value goes in GitHub below) |
| `ADMIN_SETUP_CODE`, `ALLOW_SIGNUP` | Copy from Vercel if you use them there |
| `SCM_DO_BUILD_DURING_DEPLOYMENT` | `false` (the package is already built) |
| `ENTRA_TENANT_ID` | Directory (tenant) ID from the app registration (see below) |
| `ENTRA_CLIENT_ID` | Application (client) ID |
| `ENTRA_CLIENT_SECRET` | The client secret's value |
| `ENTRA_ALLOWED_GROUP_ID` | Optional: only members of this security group may sign in |
| `ENTRA_ADMIN_GROUP_ID`, `ENTRA_VIEWER_GROUP_ID` | Optional: these groups make people admins or viewers; everyone else is a member |

When `AZURE_COMMUNICATION_CONNECTION_STRING` is set, email goes through Azure. Otherwise the app falls back to Resend (`RESEND_API_KEY`).

## Microsoft sign-in (Entra ID)

1. Entra ID, App registrations, New registration. Name `Loomwork`, accounts in this organizational directory only.
2. Redirect URI, Web: `https://app.planascend.com/api/auth/sso/callback`. Add the azurewebsites.net address too while testing before DNS is ready.
3. Certificates & secrets, New client secret. Put its value in `ENTRA_CLIENT_SECRET` and note when it expires.
4. For the optional group settings: Token configuration, Add groups claim, Security groups. Use each group's Object ID.

With the three `ENTRA_` settings in place, the sign-in page shows "Sign in with Microsoft". A person is matched by their Microsoft account; on first sign-in an existing Loomwork account with the same email is linked, otherwise a new one is made. With the admin or viewer group set, Microsoft groups decide each person's role at every sign-in. Email and password sign-in keeps working alongside it.

## 3. GitHub settings (repository, Settings, Secrets and variables, Actions)

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `AZURE_WEBAPP_PUBLISH_PROFILE` | App Service, Overview, Download publish profile; paste the whole file |
| Secret | `CRON_SECRET` | Same value as the App Service setting |
| Variable | `AZURE_WEBAPP_NAME` | The App Service name |
| Variable | `AZURE_APP_URL` | Same as `APP_URL` |

Downloading the publish profile needs "SCM Basic Auth Publishing Credentials" turned on under App Service, Configuration, General settings.

Once `AZURE_WEBAPP_NAME` is set, every merge to main deploys to Azure. You can also run "Deploy to Azure" by hand from the Actions tab. The daily rules job starts once `AZURE_APP_URL` is set.

## 4. Copy the data

From a computer with the PostgreSQL 17 client tools:

```sh
pg_dump --no-owner --no-acl -Fc "$OLD_DATABASE_URL" -f loomwork.dump
pg_restore --no-owner --no-acl -d "$AZURE_DATABASE_URL" loomwork.dump
```

Do a trial copy first and test the Azure site. For the final switch, copy again right before you point the domain at Azure. Changes made on Vercel after the copy won't carry over.

## 5. Switch over

1. Check `https://<app>.azurewebsites.net/api/health`. It should show `serverRegion` of East US and a fast `roundTripMs`.
2. Sign in, open a board, and send yourself a password reset email.
3. Add your domain under App Service, Custom domains, with a free managed certificate, then update `APP_URL` and `AZURE_APP_URL`.
4. Once Azure is live, remove the cron from `vercel.json` or pause the Vercel project, so the daily rules don't run twice.
