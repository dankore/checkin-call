#!/usr/bin/env bash
# Creates or updates the Stripe webhook Lambda and its public function URL. Safe to re-run.
#
#   BACKEND_URL=https://... [STRIPE_SECRET_FILE=path] infra/billing.sh
#
# STRIPE_SECRET_FILE holds the webhook signing secret (whsec_...); without it the current one is kept.
# Register the printed URL in Stripe for checkout.session.completed, invoice.paid,
# customer.subscription.updated, customer.subscription.deleted, charge.refunded, charge.dispute.created.
# Needs: aws CLI v2, zip, jq, a built worker (cd worker && npm run build).
set -euo pipefail

export AWS_REGION="${AWS_REGION:-us-east-1}"
export AWS_PAGER=""
cd "$(dirname "$0")/.."

: "${BACKEND_URL:?set BACKEND_URL to the Amplify backend URL}"
FN=checkin-call-billing
ROLE=checkin-call-billing-role

if ! aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document '{
    "Version": "2012-10-17",
    "Statement": [{"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"}]
  }' >/dev/null
  aws iam attach-role-policy --role-name "$ROLE" \
    --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
  sleep 12
fi
aws iam put-role-policy --role-name "$ROLE" --policy-name billing --policy-document '{
  "Version": "2012-10-17",
  "Statement": [{"Effect": "Allow", "Action": ["amplifygen3:Connect"], "Resource": "*"}]
}'
ROLE_ARN=$(aws iam get-role --role-name "$ROLE" --query Role.Arn --output text)

[[ -f worker/dist/billing-entry.mjs ]] || { echo "build the worker first: cd worker && npm run build"; exit 1; }
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
chmod 700 "$WORK"
cp worker/dist/billing-entry.mjs "$WORK/index.mjs"
(cd "$WORK" && zip -q billing.zip index.mjs)

if aws lambda get-function --function-name "$FN" >/dev/null 2>&1; then
  aws lambda update-function-code --function-name "$FN" --zip-file "fileb://$WORK/billing.zip" >/dev/null
  aws lambda wait function-updated-v2 --function-name "$FN"
else
  aws lambda create-function --function-name "$FN" --runtime nodejs22.x --handler index.handler \
    --role "$ROLE_ARN" --zip-file "fileb://$WORK/billing.zip" --timeout 20 --memory-size 256 \
    --environment "$(jq -n --arg b "$BACKEND_URL" '{Variables: {BACKEND_URL: $b}}')" >/dev/null
  aws lambda wait function-active-v2 --function-name "$FN"
fi

# The secret goes through a private file, never the command line.
CURRENT=$(aws lambda get-function-configuration --function-name "$FN" --query 'Environment.Variables.STRIPE_WEBHOOK_SECRET' --output text)
if [[ -n "${STRIPE_SECRET_FILE:-}" ]]; then
  jq -n --arg fn "$FN" --arg b "$BACKEND_URL" --rawfile s "$STRIPE_SECRET_FILE" \
    '{FunctionName: $fn, Environment: {Variables: {BACKEND_URL: $b, STRIPE_WEBHOOK_SECRET: ($s | gsub("\\s"; ""))}}}' > "$WORK/config.json"
else
  jq -n --arg fn "$FN" --arg b "$BACKEND_URL" --arg s "$CURRENT" \
    '{FunctionName: $fn, Environment: {Variables: ({BACKEND_URL: $b} + (if $s == "None" or $s == "" then {} else {STRIPE_WEBHOOK_SECRET: $s} end))}}' > "$WORK/config.json"
fi
unset CURRENT
aws lambda update-function-configuration --cli-input-json "file://$WORK/config.json" >/dev/null
aws lambda wait function-updated-v2 --function-name "$FN"

if ! aws lambda get-function-url-config --function-name "$FN" >/dev/null 2>&1; then
  aws lambda create-function-url-config --function-name "$FN" --auth-type NONE >/dev/null
fi
aws lambda add-permission --function-name "$FN" --statement-id public-url \
  --action lambda:InvokeFunctionUrl --principal '*' --function-url-auth-type NONE >/dev/null 2>&1 || true
aws lambda add-permission --function-name "$FN" --statement-id public-url-invoke \
  --action lambda:InvokeFunction --principal '*' --invoked-via-function-url >/dev/null 2>&1 || true

URL=$(aws lambda get-function-url-config --function-name "$FN" --query FunctionUrl --output text)
printf 'Billing webhook: %s\n' "$URL"
