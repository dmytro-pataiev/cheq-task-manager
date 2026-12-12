variable "api_artifact_path" {
  description = "Path to a built API tar.gz relative to infra."
  type        = string
}

locals {
  api_artifact = "${path.module}/${var.api_artifact_path}"
}

resource "aws_s3_bucket" "api" {
  bucket_prefix = "cheq-api-artifacts-"
}

resource "aws_s3_bucket_public_access_block" "api" {
  bucket                  = aws_s3_bucket.api.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_object" "api" {
  bucket     = aws_s3_bucket.api.id
  key        = "api/${filesha256(local.api_artifact)}.tar.gz"
  source     = local.api_artifact
  depends_on = [aws_s3_bucket_public_access_block.api]
}

resource "aws_iam_role_policy" "api_artifact" {
  role = aws_iam_role.instance.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "s3:GetObject"
      Resource = "${aws_s3_bucket.api.arn}/api/*"
    }]
  })
}
