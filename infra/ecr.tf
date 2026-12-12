resource "aws_ecr_repository" "api" {
  name                 = "cheq-task-manager-api"
  image_tag_mutability = "IMMUTABLE_WITH_EXCLUSION"
  image_tag_mutability_exclusion_filter {
    filter_type = "WILDCARD"
    filter      = "stable"
  }
  image_scanning_configuration {
    scan_on_push = true
  }
}

resource "aws_ssm_parameter" "api_config" {
  name = "/cheq-task-manager/api/config"
  type = "String"
  value = jsonencode({
    endpoint             = aws_db_instance.postgres.address
    secret_arn           = aws_secretsmanager_secret.postgres_api.arn
    migration_secret_arn = aws_db_instance.postgres.master_user_secret[0].secret_arn
    repository           = aws_ecr_repository.api.repository_url
  })
}

resource "aws_iam_role_policy" "api_container" {
  role = aws_iam_role.instance.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = "ecr:GetAuthorizationToken", Resource = "*" },
      {
        Effect   = "Allow"
        Action   = ["ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"]
        Resource = aws_ecr_repository.api.arn
      },
      { Effect = "Allow", Action = "ssm:GetParameter", Resource = aws_ssm_parameter.api_config.arn },
    ]
  })
}

resource "aws_iam_role_policy" "github_container" {
  role = aws_iam_role.github.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["ecr:GetAuthorizationToken", "elasticloadbalancing:DescribeTargetHealth"], Resource = "*" },
      {
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer",
          "ecr:InitiateLayerUpload", "ecr:UploadLayerPart", "ecr:CompleteLayerUpload", "ecr:PutImage"
        ]
        Resource = aws_ecr_repository.api.arn
      },
      {
        Effect   = "Allow"
        Action   = ["elasticloadbalancing:DeregisterTargets", "elasticloadbalancing:RegisterTargets"]
        Resource = aws_lb_target_group.api.arn
      },
    ]
  })
}
