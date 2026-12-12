resource "aws_subnet" "postgres" {
  for_each = local.zones

  vpc_id                  = aws_vpc.app.id
  availability_zone       = each.value
  cidr_block              = cidrsubnet(aws_vpc.app.cidr_block, 8, tonumber(each.key) + 20)
  map_public_ip_on_launch = false
  tags                    = { Name = "cheq-postgres-${each.key}" }
}

resource "aws_route_table" "postgres" {
  vpc_id = aws_vpc.app.id
  tags   = { Name = "cheq-postgres-private" }
}

resource "aws_route_table_association" "postgres" {
  for_each = aws_subnet.postgres

  subnet_id      = each.value.id
  route_table_id = aws_route_table.postgres.id
}

resource "aws_db_subnet_group" "postgres" {
  name_prefix = "cheq-vpc-postgres-"
  subnet_ids  = [for subnet in aws_subnet.postgres : subnet.id]
  depends_on  = [aws_route_table_association.postgres]
}

resource "aws_security_group" "postgres" {
  name_prefix = "cheq-postgres-"
  vpc_id      = aws_vpc.app.id
}

resource "aws_vpc_security_group_ingress_rule" "postgres_from_ec2" {
  security_group_id            = aws_security_group.postgres.id
  referenced_security_group_id = aws_security_group.instance.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}

resource "aws_vpc_security_group_egress_rule" "ec2_to_postgres" {
  security_group_id            = aws_security_group.instance.id
  referenced_security_group_id = aws_security_group.postgres.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}

resource "aws_db_instance" "postgres" {
  identifier                  = "cheq-task-manager-vpc-postgres"
  engine                      = "postgres"
  engine_version              = "16.16"
  instance_class              = "db.t4g.micro"
  allocated_storage           = 20
  storage_type                = "gp3"
  storage_encrypted           = true
  db_name                     = "cheq"
  username                    = "cheq_admin"
  manage_master_user_password = true
  db_subnet_group_name        = aws_db_subnet_group.postgres.name
  vpc_security_group_ids      = [aws_security_group.postgres.id]
  publicly_accessible         = false
  multi_az                    = false
  backup_retention_period     = 1
  skip_final_snapshot         = true

}

resource "aws_iam_role_policy" "postgres_smoke_secret" {
  role = aws_iam_role.instance.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "secretsmanager:GetSecretValue"
      Resource = aws_db_instance.postgres.master_user_secret[0].secret_arn
    }]
  })
}

resource "aws_secretsmanager_secret" "postgres_api" {
  name = "cheq-task-manager/postgres-api"
}

resource "aws_iam_role_policy" "postgres_api_secret" {
  role = aws_iam_role.instance.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "secretsmanager:GetSecretValue"
      Resource = aws_secretsmanager_secret.postgres_api.arn
    }]
  })
}

output "postgres_api_secret_arn" {
  value = aws_secretsmanager_secret.postgres_api.arn
}

output "postgres_endpoint" {
  value = aws_db_instance.postgres.address
}

output "postgres_secret_arn" {
  value = aws_db_instance.postgres.master_user_secret[0].secret_arn
}
