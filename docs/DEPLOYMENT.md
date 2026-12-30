# Tracelyt authentication rollout

The React client uses relative `/api` URLs. Netlify forwards requests to Render using the existing rewrite in [netlify.toml](../netlify.toml). The browser receives host-only cookies on the frontend origin. Use the same pattern for local development through Vite. Keep the landing page public and use `#workspace` or `#analyze` to enter the authenticated application.

## 1. Protect existing records

Run `npm run db:diagnose -w server` to check the configured database connection and legacy URL index without creating collections or indexes. This command reads `MONGODB_URI` even when development uses a separate local database. A server selection error with a TLS code means the connection failed before the index check. Resolve connectivity before planning a migration.

Pause the legacy API and stop writes before the final backup. Use a private MongoDB Database Tools configuration file outside the repository with the connection URI in its `uri` field. Restrict its permissions and remove it after use. Select the exact database used by Render. A URI without a database name normally selects `test`. Check the actual database before deploying.

```powershell
mongodump --config="C:\private\mongo.yml" --db="DATABASE" --archive="C:\private\workspace.archive.gz" --gzip
Get-FileHash -Algorithm SHA256 "C:\private\workspace.archive.gz"
```

Keep the backup outside the web root and source control. Verify it by restoring to an isolated database and checking collection counts. Use a fresh backup after the last write. The project migration checks the archive checksum and requires an exact confirmation string. It cannot determine whether the archive is current or belongs to the intended deployment.

Use a trusted administrative shell with the backend environment configured. Run commands from the project root after `npm ci`. For a new, empty database, skip the migration and let the application create its indexes.

```powershell
npm run migrate:ownership -w server -- --prepare-indexes
```

Check the database name and the reported legacy index. The following command creates the per-account unique URL index before dropping the old global URL index. It changes indexes only. Substitute the confirmed database name, backup path and SHA-256 digest.

```powershell
npm run migrate:ownership -w server -- --prepare-indexes --apply --confirm "DATABASE" --backup "C:\private\workspace.archive.gz" --sha256 "SHA256"
```

The new API checks for the old unique URL index before serving requests. The old API must stay offline once the index changes. Its unscoped queries could expose all users' data.

## 2. Configure Render

Use a Node web service with the repository root as its working directory. Set the build command to `npm ci --include=dev && npm run build -w server`, the start command to `npm run start -w server` and the health check path to `/api/health`. Render supplies the listening port.

| Server variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `22` |
| `MONGODB_URI` | Private application connection string with the verified database name |
| `CLIENT_ORIGIN` | Exact HTTPS origin of the Netlify site or its canonical custom domain |
| `JWT_SECRET` | Stable, randomly generated signing key of at least 32 characters |
| `GITHUB_TOKEN` | Optional server-side token for public GitHub requests |

Generate the key once with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"` in a private shell. Save it in Render's environment settings. Rotating it invalidates current cookies. Use one backend process because request throttling and running job locks use process memory.

Allow outbound HTTPS requests from Render to `api.pwnedpasswords.com` for signup. The password check uses a five-second timeout and requires no API key. A service outage temporarily blocks new registrations with HTTP 503. Existing users can still log in.

## 3. Configure Netlify

Keep the existing build command `npm run build -w client` and publish directory `client/dist`. Check that the `/api/*` rewrite targets the actual Render service. The configured target is `https://tracelyt-api.onrender.com/api/:splat`. Keep all credentials on Render and use the same origin for requests and cookies. Do not use a public `VITE_` variable for any secret.

The API expects the browser's original `Origin` and `X-Tracelyt-Request: 1` on every write, including uploads, login, refresh and logout. It sends `Cache-Control: private, no-store`. Keep authenticated API responses out of CDN caches. Use the production origin for testing because deploy previews have a different origin.

Access cookies last up to 15 minutes. A refresh session has an absolute 30-day lifetime and a stored SHA-256 token digest. Rotation is atomic. Reuse of a previously rotated token revokes the session. Logout revokes the session immediately, including its outstanding access cookies. The browser uses HttpOnly, SameSite=Strict cookies, with Secure and the `__Host-` prefix in production. The app keeps no tokens in web storage.

## 4. Verify the deployment

1. Open the public landing page and check `/api/health` through Netlify. An unauthenticated `/api/dashboard` request should return 401.
2. Register a test account. Verify the empty dashboard, refresh the browser, and check the profile. In browser developer tools, check cookie flags and the absence of tokens in response bodies.
3. Analyze a public repository, then sign in with a second account in a separate browser profile. Verify that the second workspace starts empty and that opening a first-account resource ID returns 404. Both accounts can import the same URL independently.
4. Log out and confirm that workspace access redirects to login. Check that a state-changing request without the required origin or custom header returns 403.
5. Check that the authenticated site shows only the signed-in user's issues, recent activity and totals.

## 5. Assign a verified legacy repository

All records without `userId` stay hidden by default. There is no public claim endpoint. Keep records quarantined if ownership is uncertain. A GitHub username, matching email or archive filename alone is insufficient evidence.

After confirming the owner's identity and account ID, pause writes and take a fresh verified backup. Preview a specific repository and user pair in a private shell.

```powershell
npm run migrate:ownership -w server -- --repository "REPOSITORY_ID" --user "USER_ID"
```

Review the account email, repository URL, database, related document counts and exact confirmation string. Applying the change requires a MongoDB replica set or Atlas transaction support. The command refuses conflicting URLs, assigned repositories and partially owned child records. It transfers the repository and related analyses, source files, archive files and issues in one transaction.

```powershell
npm run migrate:ownership -w server -- --repository "REPOSITORY_ID" --user "USER_ID" --apply --confirm "DATABASE:REPOSITORY_ID:USER_ID" --backup "C:\private\workspace.archive.gz" --sha256 "SHA256"
```

Restart the authenticated API and verify the assigned workspace before repeating for another independently verified repository. For rollback, keep the public service offline and restore a verified backup into a separate database. Never switch a database containing multiple accounts back to the legacy public API.

[Netlify proxy rewrites](https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/) · [Render web services](https://render.com/docs/web-services)
