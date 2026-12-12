# CHEQ Task Manager

`apps/api` contains the NestJS API and Jest tests. `apps/web` is reserved for React and Vite. Terraform lives in `infra`.

## Run the API locally

From the repository root with Node.js 26.15.0 LTS (see `.nvmrc`) and a PostgreSQL database:

```sh
npm ci --prefix apps/api
npm run build --prefix apps/api
# Set DATABASE_URL before applying the schema and starting the API.
npm run migration:run --prefix apps/api
npm start --prefix apps/api
```

The API listens on port 3000 by default (`PORT` overrides it). Open `/health` for the status and uptime, use `GET /tasks` to list tasks, and send a JSON body such as `{"title":"Write the README"}` to `POST /tasks` to create one. The request DTO trims titles and returns HTTP 400 with a message array for missing, blank or non-string titles and unexpected fields.

Tasks persist in PostgreSQL through TypeORM. Supply `DATABASE_URL` at runtime from a secret, using a connection URL of the form `postgresql://user:password@host:5432/cheq`. For Amazon RDS set `RDS_CA_FILE` to the path to the [AWS trust bundle](https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem), and leave SSL options out of the URL so verified TLS settings take effect.

Run TypeORM migrations explicitly with an administrative database connection. The baseline creates `tasks` with a generated integer ID, a text title and a creation timestamp. Existing tables are left in place. Reverting the baseline drops the table. Automatic migrations and schema synchronization are disabled in the API.

Run the API on a host with network access to the database endpoint. `/health` reports process liveness.

## AWS database

Terraform provisions a single-AZ PostgreSQL RDS instance in a subnet group spanning two availability zones. The database subnets use a route table with no Internet Gateway route, and the database has no public endpoint. Its security group accepts TCP 5432 from the API EC2 security group, which in turn has a matching egress rule.

The dedicated VPC spans two availability zones, with public ALB subnets, private API subnets and isolated database subnets. The ALB listens on HTTP port 80 for the demo and checks `/health` on port 3000. The Auto Scaling group maintains two private instances. One NAT gateway supplies outbound HTTPS for SSM and package or image downloads; it is a single point of failure for that outbound path. Set `ec2_ami_id` to a pinned Amazon Linux 2023 x86_64 image for the selected region.

New EC2 hosts start the verified `stable` image from ECR at first boot. The bootstrap retries if that image is unavailable. For a fresh environment, provision the application role and its grants before the first **Deploy API** run. The initial workflow can bring up an empty target group; subsequent releases require both existing targets to be healthy before rollout.

RDS manages the bootstrap password in Secrets Manager. Terraform also creates a separate secret container, exposed as `postgres_api_secret_arn`. Initialize it outside Terraform with a JSON value containing `username: "cheq_api"` and a generated `password`. This keeps the password out of Terraform state. The EC2 role can read the two named secrets.

For first-time provisioning, use an administrative connection from inside the VPC to create the `cheq_api` login with the API secret's password. Apply the baseline once, then grant the role `USAGE` on schema `public`, `SELECT` and `INSERT` on `public.tasks`, and `USAGE` on `public.tasks_id_seq` for the serial ID. Subsequent migrations are handled by GitHub Actions.

The single-AZ database, one-day backup retention, and skipped final snapshot are demo choices.

Run `npm test` from the repository root. Jest enforces 80% backend coverage and writes an HTML report to `apps/api/coverage/lcov-report/index.html`. Unit tests stub the repository. HTTP tests use Node.js `fetch` against a local NestJS server with a mocked TypeORM repository and need no AWS access.

## Verify GitHub Actions → AWS → EC2

This first milestone checks remote command execution. Application delivery and the ECR image pipeline will build on this check.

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

## Deploy the API image

The **Deploy API** workflow runs Jest, builds the non-root image and pushes it to ECR using the commit SHA. A separate migration step uses SSM to run TypeORM in a short-lived container on one EC2, using the exact candidate image and the RDS admin secret. Apply Terraform to populate `migration_secret_arn` in the SSM parameter before enabling this workflow. The admin credentials stay on EC2 and are separate from the API container's credentials.

On successful migration, the workflow drains and updates one EC2 at a time. It checks local HTTP and database access and waits for the target to be healthy before proceeding. A failed local rollout restores the previous container. After both targets pass, the workflow gives the verified digest the `stable` tag for replacement instances. Migrations must remain compatible with the previous image during the rollout; rolling back a container does not revert a database migration.
