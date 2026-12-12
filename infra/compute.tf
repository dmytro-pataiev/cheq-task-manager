resource "aws_security_group" "alb" {
  name_prefix = "cheq-alb-"
  vpc_id      = aws_vpc.app.id
}

resource "aws_vpc_security_group_ingress_rule" "alb_http" {
  security_group_id = aws_security_group.alb.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
}

resource "aws_vpc_security_group_egress_rule" "alb_to_api" {
  security_group_id            = aws_security_group.alb.id
  referenced_security_group_id = aws_security_group.instance.id
  ip_protocol                  = "tcp"
  from_port                    = 3000
  to_port                      = 3000
}

resource "aws_vpc_security_group_ingress_rule" "api_from_alb" {
  security_group_id            = aws_security_group.instance.id
  referenced_security_group_id = aws_security_group.alb.id
  ip_protocol                  = "tcp"
  from_port                    = 3000
  to_port                      = 3000
}

resource "aws_lb" "app" {
  name               = "cheq-task-manager"
  load_balancer_type = "application"
  internal           = false
  security_groups    = [aws_security_group.alb.id]
  subnets            = [for subnet in aws_subnet.public : subnet.id]
  depends_on         = [aws_route_table_association.public]
}

resource "aws_lb_target_group" "api" {
  name_prefix          = "cheq-"
  port                 = 3000
  protocol             = "HTTP"
  vpc_id               = aws_vpc.app.id
  deregistration_delay = 20

  health_check {
    path              = "/health"
    matcher           = "200"
    interval          = 10
    healthy_threshold = 2
  }
}

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.app.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }
}

resource "aws_launch_template" "api" {
  name_prefix   = "cheq-api-"
  image_id      = var.ec2_ami_id
  instance_type = "t3.micro"
  user_data = base64encode(templatefile("${path.module}/api-bootstrap.sh.tftpl", {
    region     = var.region
    object     = "s3://${aws_s3_bucket.api.id}/${aws_s3_object.api.key}"
    endpoint   = aws_db_instance.postgres.address
    secret_arn = aws_secretsmanager_secret.postgres_api.arn
  }))

  iam_instance_profile {
    name = aws_iam_instance_profile.instance.name
  }

  metadata_options {
    http_tokens = "required"
  }

  network_interfaces {
    associate_public_ip_address = false
    security_groups             = [aws_security_group.instance.id]
  }
}

resource "aws_autoscaling_group" "api" {
  name                = "cheq-task-manager-api"
  desired_capacity    = 2
  min_size            = 2
  max_size            = 2
  vpc_zone_identifier = [for subnet in aws_subnet.app : subnet.id]
  target_group_arns   = [aws_lb_target_group.api.arn]

  # Database bootstrap runs separately before targets become healthy.
  health_check_type = "EC2"

  launch_template {
    id      = aws_launch_template.api.id
    version = aws_launch_template.api.latest_version
  }

  tag {
    key                 = "CheqFleet"
    value               = local.fleet_tag
    propagate_at_launch = true
  }

  depends_on = [aws_route_table_association.app, aws_iam_role_policy_attachment.ssm, aws_iam_role_policy.api_artifact, aws_iam_role_policy.postgres_api_secret, aws_lb_listener.http]
}

output "load_balancer_url" {
  value = "http://${aws_lb.app.dns_name}"
}

output "autoscaling_group_name" {
  value = aws_autoscaling_group.api.name
}
