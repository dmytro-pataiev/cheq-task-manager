# CHEQ Task Manager

`apps/api` contains the NestJS API and Jest tests. `apps/web` is reserved for React and Vite. Terraform lives in `infra`.

## Run the API locally

From the repository root with Node.js 22 and a PostgreSQL database:

```sh
npm ci --prefix apps/api
npm run build --prefix apps/api
# Set DATABASE_URL before applying the schema and starting the API.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/db/001_create_tasks.sql
npm start --prefix apps/api
```

The API listens on port 3000 by default (`PORT` overrides it). Open `/health` for the status and uptime, use `GET /tasks` to list tasks, and send a JSON body such as `{"title":"Write the README"}` to `POST /tasks` to create one. Titles are trimmed and blank titles return HTTP 400.

Tasks persist in the PostgreSQL `tasks` table. Supply `DATABASE_URL` at runtime from a secret, using a connection URL of the form `postgresql://user:password@host:5432/cheq`. For Amazon RDS set `RDS_CA_FILE` to the path to the [AWS trust bundle](https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem), and leave SSL options out of the URL so the API's verified TLS settings take effect. For `psql` against RDS, supply `PGSSLMODE=verify-full` and `PGSSLROOTCERT="$RDS_CA_FILE"` when applying the schema. Without `RDS_CA_FILE`, the default setup supports local PostgreSQL.

Run the API on a host with network access to the database endpoint. `/health` reports process liveness.

## AWS database

Terraform provisions a single-AZ PostgreSQL RDS instance in a subnet group spanning two availability zones. The database subnets use a route table with no Internet Gateway route, and the database has no public endpoint. Its security group accepts TCP 5432 from the API EC2 security group, which in turn has a matching egress rule.

The dedicated VPC spans two availability zones, with public ALB subnets, private API subnets and isolated database subnets. The ALB listens on HTTP port 80 for the demo and checks `/health` on port 3000. The Auto Scaling group maintains two private instances. One NAT gateway supplies outbound HTTPS for SSM and package or image downloads; it is a single point of failure for that outbound path. Set `ec2_ami_id` to a pinned Amazon Linux 2023 x86_64 image for the selected region.

Build and package the API before planning infrastructure changes:

```sh
npm ci --prefix apps/api
npm run build --prefix apps/api
COPYFILE_DISABLE=1 tar -czf infra/api-release.tar.gz -C apps/api dist db package.json package-lock.json
```

Set `api_artifact_path=api-release.tar.gz`. Terraform uploads the artifact to private S3. New EC2 hosts download it and run NestJS as a dedicated systemd user, with a connection check using `cheq_api` before listening. The ALB begins serving after the database schema and role are available. For the one-time migration from the old VPC, review a plan with `-replace=aws_db_instance.postgres`; the replacement starts with an empty database. This infrastructure bootstrap is separate from the planned Docker release workflow.

RDS manages the bootstrap password in Secrets Manager. Terraform also creates a separate secret container, exposed as `postgres_api_secret_arn`. Initialize it outside Terraform with a JSON value containing `username: "cheq_api"` and a generated `password`. This keeps the password out of Terraform state. The EC2 role can read the two named secrets.

After building the API and installing its runtime dependencies on EC2, run `node apps/api/db/verify-rds-role.cjs REGION RDS_ENDPOINT ADMIN_SECRET_ARN API_SECRET_ARN` with `RDS_CA_FILE` set. The script applies the schema using the bootstrap account, then creates or updates `cheq_api` and grants it `SELECT` and `INSERT` on `public.tasks`. It checks that DELETE and schema creation are denied and that the API can write and read a task under `cheq_api`. Use the API secret for the application; keep the admin secret for bootstrap operations.

The single-AZ database, one-day backup retention, and skipped final snapshot are demo choices.

Run `npm test` from the repository root. Jest enforces 80% backend coverage and writes an HTML report to `apps/api/coverage/lcov-report/index.html`. Unit tests stub the repository. HTTP tests use Node.js `fetch` against a local NestJS server with a mocked PostgreSQL pool and need no AWS access.

## Verify GitHub Actions → AWS → EC2

This first milestone checks remote command execution. Application delivery and the ECR image pipeline will build on this check.

1. Choose two availability zones in the target region. Set `github_oidc_subject` to the exact OIDC subject for `main`. For this repository it is `repo:dmytro-pataiev@13430513/cheq-task-manager@1492811879:ref:refs/heads/main`. See [GitHub's OIDC subject formats](https://docs.github.com/en/actions/reference/security/oidc#immutable-subject-claims). If your account already has the GitHub OIDC provider, set `github_oidc_provider_arn` to its ARN. Otherwise Terraform creates it.
2. With AWS credentials configured locally, run from the repository root:

   ```sh
   terraform -chdir=infra init
   terraform -chdir=infra plan
   terraform -chdir=infra apply
   ```

   Terraform prompts for `region`, `availability_zones`, `github_oidc_subject`, `ec2_ami_id` and `api_artifact_path`. Store Terraform state securely outside Git.
3. Set GitHub Actions repository variables `AWS_REGION`, `AWS_ROLE_ARN` (Terraform output `github_role_arn`) and `AWS_ASG_NAME` (output `autoscaling_group_name`).
4. Wait for both instances to register with Systems Manager. Run **EC2 SSM smoke test** on `main` or push a commit to `main`. The job discovers the current two instances from the ASG and expects `cheq-ssm-ok` from each.

The GitHub role trusts only this repository's `main` branch and its SSM command permission is scoped to EC2 instances with the fleet tag. Protect `main` accordingly.

## Deploy the API image

The **Deploy API** workflow runs Jest, builds the non-root image from `apps/api/Dockerfile`, and pushes it to ECR using the commit SHA. It drains one instance at a time from the ALB, deploys the exact image digest over SSM, checks local HTTP and database access, and waits for the target to be healthy before proceeding. A failed local rollout restores the previous container or, during migration, the previous systemd service. An unsuccessful rollout stops before updating the next host.

After both targets pass, the workflow gives the verified digest the `stable` tag for replacement instances. Database credentials are retrieved from the API secret on the host. The bootstrap database schema and role must already exist.
