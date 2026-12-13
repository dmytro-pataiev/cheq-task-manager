# CHEQ Task Manager

`apps/api` contains the NestJS API and Jest tests. `apps/web` contains the React/Vite SPA. Terraform lives in `infra`.

[Live task manager](http://cheq-task-manager-1037534880.eu-north-1.elb.amazonaws.com/) · [API health](http://cheq-task-manager-1037534880.eu-north-1.elb.amazonaws.com/health)

## Run the API locally

From the repository root with Node.js 26.15.0 LTS (see `.nvmrc`) and a PostgreSQL database:

```sh
cp -n apps/api/.env.example apps/api/.env
# Set DATABASE_URL in apps/api/.env to match your local PostgreSQL.
npm ci --prefix apps/api
npm run build --prefix apps/api
npm run migration:run --prefix apps/api
npm start --prefix apps/api
```

Both commands load `apps/api/.env` when it exists. Values already exported in the shell take precedence. The real `.env` stays out of Git.

The API listens on port 3000 by default (`PORT` overrides it). Open `/health` for the status and uptime, use `GET /tasks` to list tasks, and send a JSON body such as `{"title":"Write the README"}` to `POST /tasks` to create one. The request DTO trims titles and returns HTTP 400 with a message array for missing, blank or non-string titles and unexpected fields.

Tasks persist in PostgreSQL through TypeORM. Supply `DATABASE_URL` at runtime from a secret, using a connection URL of the form `postgresql://user:password@host:5432/cheq`. For Amazon RDS set `RDS_CA_FILE` to the path to the [AWS trust bundle](https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem), and leave SSL options out of the URL so verified TLS settings take effect.

Run TypeORM migrations explicitly with an administrative database connection. The baseline creates `tasks` with a generated integer ID, a text title and a creation timestamp. Existing tables are left in place. Reverting the baseline drops the table. Automatic migrations and schema synchronization are disabled in the API.

Run the API on a host with network access to the database endpoint. `/health` reports process liveness.

## Run the frontend locally

Start the API, then run these commands from the repository root in another terminal:

```sh
npm ci --prefix apps/web
npm run dev --prefix apps/web
```

Open the address printed by Vite (normally `http://localhost:5173`). Vite proxies `/tasks` and `/health` to `http://127.0.0.1:3000`. To override it, copy `apps/web/.env.example` to `apps/web/.env` and edit `API_ORIGIN`. Run `npm run build --prefix apps/web` to check and build the frontend.

The production Docker image serves the SPA at `/` and the API on the same origin. Build it from the repository root with `docker build -f apps/api/Dockerfile -t cheq-task-manager .`. The open page reports API outages and polls health. When all application containers are down, the shared server cannot serve a new page load.

## AWS database

Terraform provisions a single-AZ PostgreSQL RDS instance in a subnet group spanning two availability zones. The database subnets use a route table with no Internet Gateway route, and the database has no public endpoint. Its security group accepts TCP 5432 from the API EC2 security group, which in turn has a matching egress rule.

The dedicated VPC spans two availability zones, with public ALB subnets, private API subnets and isolated database subnets. The ALB listens on HTTP port 80 for the demo and checks `/health` on port 3000. The Auto Scaling group maintains two private instances. One NAT gateway supplies outbound HTTPS for SSM and package or image downloads; it is a single point of failure for that outbound path. Set `ec2_ami_id` to a pinned Amazon Linux 2023 x86_64 image for the selected region.

New EC2 hosts start the verified `stable` image from ECR at first boot. The bootstrap retries if that image is unavailable. For a fresh environment, provision the application role and its grants before the first **Deploy API** run. The initial workflow can bring up an empty target group; subsequent releases require both existing targets to be healthy before rollout.

RDS manages the bootstrap password in Secrets Manager. Terraform also creates a separate secret container, exposed as `postgres_api_secret_arn`. Initialize it outside Terraform with a JSON value containing `username: "cheq_api"` and a generated `password`. This keeps the password out of Terraform state. The EC2 role can read the two named secrets.

For first-time provisioning, use an administrative connection from inside the VPC to create the `cheq_api` login with the API secret's password. Apply the baseline once, then grant the role `USAGE` on schema `public`, `SELECT` and `INSERT` on `public.tasks`, and `USAGE` on `public.tasks_id_seq` for the serial ID. Subsequent migrations are handled by GitHub Actions.

The single-AZ database, one-day backup retention, and skipped final snapshot are demo choices.

Run `npm test` from the repository root. Jest enforces 80% backend coverage and writes an HTML report to `apps/api/coverage/lcov-report/index.html`. Unit tests stub the repository. HTTP tests use Node.js `fetch` against a local NestJS server with a mocked TypeORM repository and need no AWS access.

## Verify GitHub Actions → AWS → EC2

The optional SSM smoke test checks remote command execution independently of an application release.

1. Choose two availability zones in the target region. Set `github_oidc_subject` to the exact OIDC subject for `main`. For this repository it is `repo:dmytro-pataiev@13430513/cheq-task-manager@1492811879:ref:refs/heads/main`. See [GitHub's OIDC subject formats](https://docs.github.com/en/actions/reference/security/oidc#immutable-subject-claims). If your account already has the GitHub OIDC provider, set `github_oidc_provider_arn` to its ARN. Otherwise Terraform creates it.
2. With AWS credentials configured locally, run from the repository root:

   ```sh
   terraform -chdir=infra init
   terraform -chdir=infra plan
   terraform -chdir=infra apply
   ```

   Terraform prompts for `region`, `availability_zones`, `github_oidc_subject` and `ec2_ami_id`. Store Terraform state securely outside Git.
3. Set GitHub Actions repository variables `AWS_REGION`, `AWS_ROLE_ARN` (Terraform output `github_role_arn`) and `AWS_ASG_NAME` (output `autoscaling_group_name`).
4. Wait for both instances to register with Systems Manager. In GitHub Actions, manually run **EC2 SSM smoke test** on `main`. The job discovers the current two instances from the ASG and expects `cheq-ssm-ok` from each.

The GitHub role trusts only this repository's `main` branch and its SSM command permission is scoped to EC2 instances with the fleet tag. Protect `main` accordingly.

## Deploy the application image

The **Deploy API** workflow runs Jest, then builds the SPA and API into one non-root image and pushes it to ECR using the commit SHA. A separate migration step uses SSM to run TypeORM in a short-lived container on one EC2, using the exact candidate image and the RDS admin secret. Apply Terraform to populate `migration_secret_arn` in the SSM parameter before enabling this workflow. The admin credentials stay on EC2 and are separate from the API container's credentials.

On successful migration, the workflow drains and updates one EC2 at a time. It checks local HTTP and database access and waits for the target to be healthy before proceeding. A failed local rollout restores the previous container. After both targets pass, the workflow gives the verified digest the `stable` tag for replacement instances. Migrations must remain compatible with the previous image during the rollout; rolling back a container does not revert a database migration.

## System Architecture

The public ALB serves a single origin. It sends traffic to either private EC2, each running the same image with the static SPA and NestJS API. Both use the same private PostgreSQL database. GitHub Actions assumes an AWS role through OIDC and releases images through ECR and SSM. The Auto Scaling group maintains two EC2 instances across two availability zones.

### Scalability

For 10× traffic, load-test the read and write mix first and measure ALB p95 latency, target CPU and RDS connections. Raise the Auto Scaling group maximum above two and use ALB requests per target or CPU as a scaling signal. Set a PostgreSQL connection-pool budget per replica so scaling EC2 does not exhaust RDS. Add pagination and a matching sort index before `GET /tasks` becomes dominated by full-table reads. Consider a larger RDS instance or RDS Proxy if database metrics show a bottleneck. Move static assets to a CDN if serving the SPA is a measurable share of load.

### Observability

Ship the existing request logs from both containers to CloudWatch Logs with bounded retention. Add request IDs so app logs and error tracking can be correlated with a release. Create alarms for ALB target 5xx, p95 response time, unhealthy targets and RDS connection or storage pressure. Add an external availability check for `/health` and a read-only synthetic check for `/tasks` so a functioning process with a failed database is visible. Use a managed error tracker for uncaught backend exceptions and browser errors, tagged with the commit SHA.

### AI utilization

AI helped scaffold Terraform, NestJS/Jest, the React UI, and the release workflow. The initial GitHub OIDC trust policy it generated expected a subject containing only the repository names. The first run failed to assume the role. The policy was corrected to require the exact subject containing the immutable owner and repository IDs and the `main` ref, then rechecked by running the SSM smoke test on EC2.

### Demo assumptions

The public demo uses HTTP and has no end-user authentication. Use test data only. The API tier spans two availability zones, while RDS and NAT are single-AZ for this demo. Central monitoring and error tracking above describe follow-up work. Terraform state is local and excluded from Git.
