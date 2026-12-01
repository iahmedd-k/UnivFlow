# Deployment: Vercel, AWS EC2, and GitHub Actions

## Production layout

- **Vercel:** Next.js frontend, connected to this repository with the project root set to `frontend`.
- **AWS EC2:** one Ubuntu x86_64 server runs the FastAPI API and Caddy for HTTPS.
- **Supabase:** PostgreSQL and S3-compatible Storage.
- **Upstash:** optional external Redis REST service.
- **GitHub Actions:** tests the backend, builds the API Docker image, then transfers it to EC2 over SSH.

The pipeline uses SSH to reach the EC2 server. It does **not** use GitHub OIDC, AWS IAM roles, AWS access keys, ECR, or GHCR. Keep the API to one instance while the in-process scheduler is enabled, or scheduled jobs may run more than once.

## 1. Create and prepare the EC2 server

1. In AWS Console, select a region and create an Ubuntu 24.04 LTS **x86_64** EC2 instance. Use a size with enough memory for the API and browser automation; a 2-vCPU/4-GB instance is a practical starting point. Check current AWS pricing before launching.
2. Allocate and associate an **Elastic IP** so the server address stays stable. Create a DNS `A` record such as `api.example.com` pointing to it.
3. Configure the instance security group:
   - Inbound TCP **22** from GitHub Actions runner IPs so the hosted workflow can SSH to EC2.
   - Inbound TCP **80** and **443** from the internet for Caddy and HTTPS.
   GitHub-hosted runner IP ranges change. For reliable restricted SSH access, keep the security-group allowlist synchronized with GitHub's published Actions IP ranges or use a runner with static egress. Do not allow SSH only from your home IP—the GitHub runner will not be able to connect. Avoid leaving port 22 open to `0.0.0.0/0`.
4. Connect with the EC2 launch key and install Docker and Docker Compose:

   ```bash
   sudo apt-get update
   sudo apt-get install -y docker.io docker-compose-v2
   sudo systemctl enable --now docker
   sudo usermod -aG docker ubuntu
   ```

   Sign out and reconnect after changing the Docker group. Confirm `docker compose version` works as `ubuntu`. No AWS CLI or EC2 IAM role is needed for this deployment.

## 2. Configure SSH deployment access

1. Generate a dedicated key pair on your computer for GitHub Actions. Do not put your EC2 launch private key in GitHub:

   ```bash
   ssh-keygen -t ed25519 -C "github-actions-univflow" -f uniflow-github-deploy -N ""
   ```

   Leave the passphrase empty for non-interactive use. The command creates `uniflow-github-deploy` (private) and `uniflow-github-deploy.pub` (public).
2. Add the **public** key to the EC2 user's authorized keys. From your computer, using the original EC2 launch key for this one-time setup:

   ```bash
   cat uniflow-github-deploy.pub | ssh -i <ec2-launch-key.pem> ubuntu@<EC2_HOST> \
     'umask 077; mkdir -p ~/.ssh; cat >> ~/.ssh/authorized_keys; chmod 700 ~/.ssh; chmod 600 ~/.ssh/authorized_keys'
   ```

   The workflow will use the separate **private** key as a GitHub Actions secret.
3. Create the deployment folder and production environment file on EC2:

   ```bash
   mkdir -p ~/univflow-deploy
   chmod 700 ~/univflow-deploy
   nano ~/univflow-deploy/.env.production
   chmod 600 ~/univflow-deploy/.env.production
   ```

   Use [`backend/deploy/.env.production.example`](../backend/deploy/.env.production.example) as a checklist. Fill in the real API hostname, frontend domain, Supabase database and storage credentials, application secret, and integrations you use. This file stays on EC2; it is not copied into Git or stored as a GitHub Actions secret.
4. Set `API_DOMAIN=api.example.com`, pointed at the Elastic IP. Set `APP_DOMAIN` to the actual Vercel hostname and `GOOGLE_REDIRECT_URI=https://api.example.com/api/v1/auth/google`. Add that exact callback URL to the Google OAuth client. Caddy will request HTTPS certificates after DNS resolves and ports 80/443 are open.
5. After choosing the API hostname, set `NEXT_PUBLIC_API_URL=https://api.example.com/api/v1` in Vercel and update the API URL in the companion extension's settings to the same URL. The frontend and extension contain legacy Azure API defaults, so configure clients for the new host before switching users over.

## 3. Add GitHub Actions settings

In the GitHub repository, open **Settings → Secrets and variables → Actions**.

Add these **repository variables** under the **Variables** tab:

| Variable | Value |
| --- | --- |
| `EC2_HOST` | EC2 Elastic IP or the API server's SSH DNS name |
| `EC2_USER` | SSH login user, usually `ubuntu` |

Add these **repository secrets** under the **Secrets** tab:

| Secret | Value |
| --- | --- |
| `EC2_SSH_PRIVATE_KEY` | Complete contents of `uniflow-github-deploy` (including `BEGIN`/`END` lines); never the `.pub` file |
| `EC2_KNOWN_HOSTS` | Verified SSH host-key line(s) for `EC2_HOST` |

To obtain the host key, run `ssh-keyscan -H <EC2_HOST>` from a trusted computer, then verify the fingerprint against the EC2 server's SSH host-key fingerprint before saving the output. Do not trust an unverified scan. The workflow checks the known-host entry and uses strict host-key checking.

**Credential summary:** the SSH private key and known-hosts entry go in GitHub **Secrets**; the public key goes on EC2 in `~/.ssh/authorized_keys`. `EC2_HOST` and `EC2_USER` go in GitHub **Variables**. No AWS credentials, IAM roles, registry tokens, or production app secrets are required in GitHub for this pipeline.

## 4. Configure the frontend on Vercel

1. Import `iahmedd-k/UnivFlow` in Vercel, set **Root Directory** to `frontend`, and select `main` as the production branch.
2. Set `NEXT_PUBLIC_API_URL=https://api.example.com/api/v1` in Vercel's environment variables. Set the Clerk publishable key and any other required frontend public configuration there as well.
3. In Clerk, add the Vercel hostname as an allowed domain. In Google OAuth, allow the redirect URL configured on the server.
4. Deploy the frontend and verify that it can reach the API. Vercel handles frontend builds and deploys independently of the backend workflow.

## 5. Run the deployment pipeline

The workflow is [`.github/workflows/ci-deploy.yml`](../.github/workflows/ci-deploy.yml). On pull requests to `main`, it runs backend checks and builds the API image without deploying. On a push to `main`, or a manual run dispatched from `main`, it:

1. Builds the commit-tagged API Docker image on the GitHub runner.
2. Copies the Compose and Caddy files to `~/univflow-deploy` over verified SSH.
3. Streams a compressed Docker image archive to EC2 over SSH and loads it locally; no container registry is used.
4. Runs Alembic migrations and updates the Compose stack, then waits for the API health check. If deployment fails, the workflow prints container diagnostics.

The image includes Playwright and Chromium, so image transfer may take a few minutes depending on network speed. The EC2 instance needs enough free disk space for the current and incoming images.

Once GitHub variables/secrets, SSH access, the EC2 server, and `.env.production` are configured, push to `main` or use **Actions → CI and AWS backend deployment → Run workflow** on `main`. Review the logs in **GitHub → Actions**. Then check `https://api.example.com/health`, sign in to the frontend, and verify integrations. A successful workflow run confirms deployment and container health; it does not replace application smoke testing.

## Security and operations

- Keep the API to one instance while the in-process scheduler is enabled.
- Restrict SSH ingress to the runner's source IPs where practical. Rotate/revoke the dedicated deploy key if it is exposed.
- Store production application credentials only in the EC2 `.env.production` file with restrictive permissions. The Docker build excludes `.env*` files and private-key files from its context.
- Configure AWS Budgets and monitor EC2, Elastic IP, and data-transfer charges.
- Back up the external database and storage as appropriate.
