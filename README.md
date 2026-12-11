# CHEQ Task Manager

`apps/api` is reserved for NestJS and Jest. `apps/web` is reserved for React and Vite. Terraform lives in `infra`.

## Verify GitHub Actions → AWS → EC2

This first milestone checks remote command execution. Application delivery and the ECR image pipeline will build on this check.

1. Choose a GitHub repository and a public subnet in the target AWS region. Set `github_oidc_subject` to the exact OIDC subject for `main`. For this repository it is `repo:dmytro-pataiev@13430513/cheq-task-manager@1492811879:ref:refs/heads/main`. See [GitHub's OIDC subject formats](https://docs.github.com/en/actions/reference/security/oidc#immutable-subject-claims). If your account already has the GitHub OIDC provider, set `github_oidc_provider_arn` to its ARN. Otherwise Terraform creates it.
2. With AWS credentials configured locally, run from the repository root:

   ```sh
   terraform -chdir=infra init
   terraform -chdir=infra plan
   terraform -chdir=infra apply
   ```

   Terraform prompts for `region`, `subnet_id` and `github_oidc_subject`. Store Terraform state securely outside Git.
3. Set GitHub Actions repository variables `AWS_REGION`, `AWS_ROLE_ARN` (Terraform output `github_role_arn`) and `EC2_INSTANCE_ID` (output `instance_id`).
4. Wait for the instance to register with Systems Manager. Run **EC2 SSM smoke test** on `main` or push a commit to `main`. The expected log is `cheq-ssm-ok` after the SSM command succeeds.

The GitHub role trusts only this repository's `main` branch and can run shell commands only on the demo instance. Protect `main` accordingly. The instance has no inbound security group rules at this stage.
