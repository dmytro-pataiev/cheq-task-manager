# CHEQ Task Manager

`apps/api` contains the NestJS API and Jest tests. `apps/web` contains the React/Vite SPA. Terraform lives in `infra`.

[Live task manager](http://cheq-task-manager-969172058.eu-north-1.elb.amazonaws.com/) · [API health](http://cheq-task-manager-969172058.eu-north-1.elb.amazonaws.com/health)

## Local development prerequisites

- **Docker Compose setup.** Install Docker Desktop or Docker Engine with the Compose v2 plugin, and start Docker before running the stack. Check that `docker info` and `docker compose version` work. Install Make if you want to use `make up`, `make down`, or `make logs`.
- **Development on the host.** Install Node.js (see `.nvmrc`) and npm to run NestJS or Vite directly, or to run Jest. The API also needs a running PostgreSQL instance and a `DATABASE_URL` that points to it. Vite needs access to a running API. Install Make to use `make dev-api`, `make dev-web`, and `make test`.

## Run locally with Docker Compose

From the repository root, run:

```sh
make up
```

The default host port is **3000**. Open [Task Manager](http://127.0.0.1:3000/) or check [API health](http://127.0.0.1:3000/health).

To change the host port at startup, set `CHEQ_PORT`:

```sh
CHEQ_PORT=3001 make up
```

Open [http://127.0.0.1:3001/](http://127.0.0.1:3001/). The browser sends requests to relative paths such as `/tasks` and `/health`, so the frontend and API both use port 3001 on the host. NestJS still listens on port 3000 inside the container.

Compose starts PostgreSQL, runs the TypeORM migrations and starts the app. NestJS serves the React build and API on the same origin. The stack uses a private Docker network and built-in local database credentials. It needs no AWS access or `.env` file.

- `make logs` follows logs from the app and PostgreSQL.
- `make down` stops the stack and keeps PostgreSQL data in the named volume.
- `docker compose down --volumes` stops the stack and deletes its local database data.
- `make test` installs API dependencies and runs Jest with coverage on the host. Use the Node.js version in `.nvmrc`.

Without Make, use `docker compose up --build --wait` and `docker compose down`.

## Run the API locally without Docker

From the repository root with Node.js 26.15.0 LTS (see `.nvmrc`) and a PostgreSQL database:

```sh
cp -n apps/api/.env.example apps/api/.env
# Set DATABASE_URL in apps/api/.env to match your local PostgreSQL.
make dev-api
```

`make dev-api` installs dependencies, builds the API, applies migrations and starts the server in the foreground. The migration and start commands load `apps/api/.env` when it exists. Values already exported in the shell take precedence. The real `.env` stays out of Git.

The API listens on port 3000 by default (`PORT` overrides it). Open `/health` for the status and uptime, use `GET /tasks` to list tasks, and send a JSON body such as `{"title":"Write the README"}` to `POST /tasks` to create one. The request DTO trims titles and returns HTTP 400 with a message array for missing, blank or non-string titles and unexpected fields.

Tasks persist in PostgreSQL through TypeORM. Supply `DATABASE_URL` at runtime from a secret, using a connection URL of the form `postgresql://user:password@host:5432/cheq`. For Amazon RDS set `RDS_CA_FILE` to the path to the [AWS trust bundle](https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem), and leave SSL options out of the URL so verified TLS settings take effect.

Run TypeORM migrations explicitly with an administrative database connection. The baseline creates `tasks` with a generated integer ID, a text title and a creation timestamp. Existing tables are left in place. Reverting the baseline drops the table. Automatic migrations and schema synchronization are disabled in the API.

Run the API on a host with network access to the database endpoint. `/health` reports process liveness.

## Run the frontend locally with Vite

Start the API with `make dev-api`, then copy the frontend environment template and start Vite from the repository root in another terminal:

```sh
cp -n apps/web/.env.example apps/web/.env
make dev-web
```

`make dev-web` installs the frontend dependencies and starts the Vite development server. Open the address printed by Vite (normally `http://localhost:5173`). Vite proxies `/tasks` and `/health` to `http://127.0.0.1:3000`. If the API uses a different host port, set the proxy target when starting Vite (for example, `API_ORIGIN=http://127.0.0.1:3001 make dev-web`). To keep the setting between runs, edit `API_ORIGIN` in `apps/web/.env`. Run `npm run build --prefix apps/web` to check and build the frontend.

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

For 10× traffic, load-test the read and write mix first and measure ALB p95 latency, target CPU and RDS connections. Update the rollout script to handle a variable number of instances, then raise the Auto Scaling group maximum above two and use ALB requests per target or CPU as a scaling signal. Set a PostgreSQL connection-pool budget per replica so scaling EC2 does not exhaust RDS. Add pagination and a matching sort index before `GET /tasks` becomes dominated by full-table reads. Consider a larger RDS instance or RDS Proxy if database metrics show a bottleneck. Move static assets to a CDN if serving the SPA is a measurable share of load.

If the service needs more flexible scaling and rollout controls, consider moving the container to Kubernetes on Amazon EKS. A Deployment can manage rolling updates, and a Horizontal Pod Autoscaler can adjust the number of pods based on metrics. Keep the PostgreSQL connection budget in mind when setting the maximum replica count.

### Observability

Ship the existing request logs from both containers to CloudWatch Logs with bounded retention. Add request IDs so app logs and error tracking can be correlated with a release. Create alarms for ALB target 5xx, p95 response time, unhealthy targets and RDS connection or storage pressure. Add an external availability check for `/health` and a read-only synthetic check for `/tasks` so a functioning process with a failed database is visible. Use Sentry to capture uncaught NestJS exceptions and React browser errors. Tag events with the deployment environment and commit SHA so regressions can be traced to a release.

Expose a private NestJS metrics endpoint for Prometheus to scrape. Track request counts and latency by route, task creation outcomes, and PostgreSQL connection-pool usage. Use Grafana dashboards to compare those application metrics with ALB traffic and RDS resource usage.

Enable PostgreSQL slow query logging in the RDS parameter group with `log_min_duration_statement` and export PostgreSQL logs to CloudWatch Logs. Start with a threshold based on the API's latency budget, then use the slow query logs to investigate missing indexes and expensive queries.

### AI utilization

AI helped scaffold Terraform, NestJS/Jest, the React UI, and the release workflow. The initial GitHub OIDC trust policy it generated expected a subject containing only the repository names. The first run failed to assume the role. The policy was corrected to require the exact subject containing the immutable owner and repository IDs and the `main` ref, then rechecked by running the SSM smoke test on EC2.

### Demo assumptions

The public demo uses HTTP and has no end-user authentication. Use test data only. The API tier spans two availability zones, while RDS and NAT are single-AZ for this demo. Central monitoring and error tracking above describe follow-up work. Terraform state is local and excluded from Git.

The current rollout script hardcodes a fleet of exactly two EC2 instances and updates them one at a time. It stops if the Auto Scaling group has any other number of healthy, in-service instances. This fixed fleet size must be addressed before enabling dynamic scaling.

ESLint and Prettier setup is follow-up work. The current pipeline runs tests and builds the application image. Lint and formatting checks can run before the build once both tools are configured for the API and frontend.

For the demo, the one-off TypeORM migration container uses the RDS admin secret because migrations need to create or alter schema objects and update the migration history table. The running API uses the separate `cheq_api` role with permission to read and insert tasks. In production, use a dedicated `cheq_migrator` role and secret with privileges limited to managing the application schema and its migration history.
