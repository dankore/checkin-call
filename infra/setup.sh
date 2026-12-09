#!/usr/bin/env bash
# Creates or updates every AWS resource the voice worker needs. Safe to re-run.
#
#   BACKEND_URL=https://... APP_URL=https://... ALERT_EMAIL=you@example.com infra/setup.sh
#
# Needs: aws CLI v2, zip, jq, a built worker (cd worker && npm run build).
set -euo pipefail

export AWS_REGION="${AWS_REGION:-us-east-1}"
export AWS_PAGER=""
cd "$(dirname "$0")/.."

: "${BACKEND_URL:?set BACKEND_URL to the Amplify backend URL}"
APP_URL="${APP_URL:-}"
ALERT_EMAIL="${ALERT_EMAIL:-}"
AREA_CODE="${AREA_CODE:-319}"
MAIL_FROM="${MAIL_FROM:-CheckIn Call <checkin@dankore.com>}"

ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
NAME=checkin-call
BUCKET="$NAME-recordings-$ACCOUNT"
FN="$NAME-worker"
ROLE="$NAME-worker-role"
SMA_NAME="$NAME-sma"
STATE=infra/state.env
touch "$STATE"
# shellcheck disable=SC1090
source "$STATE"

save() { grep -v "^$1=" "$STATE" > "$STATE.tmp" || true; echo "$1=$2" >> "$STATE.tmp"; mv "$STATE.tmp" "$STATE"; }
step() { printf '\n== %s\n' "$*"; }

step "S3 bucket $BUCKET"
if ! aws s3api head-bucket --bucket "$BUCKET" 2>/dev/null; then
  aws s3api create-bucket --bucket "$BUCKET" >/dev/null
fi
aws s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" --lifecycle-configuration '{
  "Rules": [
    {"ID": "expire-audio", "Status": "Enabled", "Filter": {"Prefix": "calls/"}, "Expiration": {"Days": 30}},
    {"ID": "expire-transcripts", "Status": "Enabled", "Filter": {"Prefix": "transcripts/"}, "Expiration": {"Days": 30}}
  ]}'
aws s3api put-bucket-policy --bucket "$BUCKET" --policy "$(jq -n --arg b "$BUCKET" --arg a "$ACCOUNT" '{
  Version: "2012-10-17",
  Statement: [
    {Sid: "ChimeRecordings", Effect: "Allow",
     Principal: {Service: "voiceconnector.chime.amazonaws.com"},
     Action: ["s3:PutObject", "s3:PutObjectAcl"],
     Resource: "arn:aws:s3:::\($b)/calls/*",
     Condition: {StringEquals: {"aws:SourceAccount": $a}}},
    {Sid: "TlsOnly", Effect: "Deny", Principal: "*", Action: "s3:*",
     Resource: ["arn:aws:s3:::\($b)", "arn:aws:s3:::\($b)/*"],
     Condition: {Bool: {"aws:SecureTransport": "false"}}}
  ]}')"

step "Service-linked role for Chime voice"
aws iam create-service-linked-role --aws-service-name voiceconnector.chime.amazonaws.com >/dev/null 2>&1 || true

step "IAM role $ROLE"
FN_ARN="arn:aws:lambda:$AWS_REGION:$ACCOUNT:function:$FN"
if ! aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document '{
    "Version": "2012-10-17",
    "Statement": [{"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"}]
  }' >/dev/null
  aws iam attach-role-policy --role-name "$ROLE" \
    --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
  NEW_ROLE=1
fi
aws iam put-role-policy --role-name "$ROLE" --policy-name worker --policy-document "$(jq -n \
  --arg b "$BUCKET" --arg fn "$FN_ARN" --arg a "$ACCOUNT" --arg r "$AWS_REGION" '{
  Version: "2012-10-17",
  Statement: [
    {Effect: "Allow", Action: ["s3:GetObject", "s3:PutObject"], Resource: "arn:aws:s3:::\($b)/*"},
    {Effect: "Allow", Action: ["s3:ListBucket"], Resource: "arn:aws:s3:::\($b)"},
    {Effect: "Allow", Action: ["transcribe:StartTranscriptionJob", "transcribe:GetTranscriptionJob"], Resource: "*"},
    {Effect: "Allow", Action: ["bedrock:InvokeModel"],
     Resource: ["arn:aws:bedrock:*::foundation-model/*", "arn:aws:bedrock:*:\($a):inference-profile/*"]},
    {Effect: "Allow", Action: ["ses:SendEmail"], Resource: "*"},
    {Effect: "Allow", Action: ["chime:CreateSipMediaApplicationCall"],
     Resource: "arn:aws:chime:\($r):\($a):sma/*"},
    {Effect: "Allow", Action: ["lambda:InvokeFunction"], Resource: $fn},
    {Effect: "Allow", Action: ["amplifygen3:*"], Resource: "*"}
  ]}')"
ROLE_ARN=$(aws iam get-role --role-name "$ROLE" --query Role.Arn --output text)
[[ "${NEW_ROLE:-}" == 1 ]] && sleep 12

step "Lambda $FN"
[[ -f worker/dist/index.mjs ]] || { echo "build the worker first: cd worker && npm run build"; exit 1; }
ZIP=$(mktemp -d)/worker.zip
(cd worker/dist && zip -q "$ZIP" index.mjs)
env_json() {
  jq -n --arg backend "$BACKEND_URL" --arg bucket "$BUCKET" --arg sma "${SMA_ID:-}" \
    --arg from "${FROM_NUMBER:-}" --arg app "$APP_URL" --arg mail "$MAIL_FROM" \
    '{Variables: {BACKEND_URL: $backend, BUCKET: $bucket, SMA_ID: $sma, FROM_NUMBER: $from,
      APP_URL: $app, MAIL_FROM: $mail, NODE_OPTIONS: "--enable-source-maps"}}'
}
if aws lambda get-function --function-name "$FN" >/dev/null 2>&1; then
  aws lambda update-function-code --function-name "$FN" --zip-file "fileb://$ZIP" >/dev/null
  aws lambda wait function-updated-v2 --function-name "$FN"
else
  aws lambda create-function --function-name "$FN" --runtime nodejs22.x --handler index.handler \
    --role "$ROLE_ARN" --zip-file "fileb://$ZIP" --timeout 300 --memory-size 512 \
    --environment "$(env_json)" >/dev/null
  aws lambda wait function-active-v2 --function-name "$FN"
fi

aws lambda add-permission --function-name "$FN" --statement-id chime-sma \
  --action lambda:InvokeFunction --principal voiceconnector.chime.amazonaws.com \
  --source-account "$ACCOUNT" >/dev/null 2>&1 || true

step "SIP media application"
if [[ -z "${SMA_ID:-}" ]]; then
  SMA_ID=$(aws chime-sdk-voice list-sip-media-applications \
    --query "SipMediaApplications[?Name=='$SMA_NAME'].SipMediaApplicationId | [0]" --output text)
  if [[ -z "$SMA_ID" || "$SMA_ID" == None ]]; then
    SMA_ID=$(aws chime-sdk-voice create-sip-media-application --aws-region "$AWS_REGION" \
      --name "$SMA_NAME" --endpoints "LambdaArn=$FN_ARN" \
      --query SipMediaApplication.SipMediaApplicationId --output text)
  fi
  save SMA_ID "$SMA_ID"
fi
echo "SMA_ID=$SMA_ID"

step "Phone number"
if [[ -z "${FROM_NUMBER:-}" ]]; then
  FROM_NUMBER=$(aws chime-sdk-voice list-phone-numbers --product-type SipMediaApplicationDialIn \
    --query 'PhoneNumbers[0].E164PhoneNumber' --output text)
  if [[ -z "$FROM_NUMBER" || "$FROM_NUMBER" == None ]]; then
    FROM_NUMBER=$(aws chime-sdk-voice search-available-phone-numbers --area-code "$AREA_CODE" \
      --phone-number-type Local --max-results 1 --query 'E164PhoneNumbers[0]' --output text)
    [[ "$FROM_NUMBER" == +1* ]] || { echo "no $AREA_CODE numbers available"; exit 1; }
    ORDER=$(aws chime-sdk-voice create-phone-number-order --product-type SipMediaApplicationDialIn \
      --e164-phone-numbers "$FROM_NUMBER" --query PhoneNumberOrder.PhoneNumberOrderId --output text)
    for _ in $(seq 1 60); do
      STATUS=$(aws chime-sdk-voice get-phone-number-order --phone-number-order-id "$ORDER" \
        --query PhoneNumberOrder.Status --output text)
      [[ "$STATUS" == Successful ]] && break
      [[ "$STATUS" == Failed || "$STATUS" == Cancelled ]] && { echo "number order $STATUS"; exit 1; }
      sleep 5
    done
  fi
  save FROM_NUMBER "$FROM_NUMBER"
fi
echo "FROM_NUMBER=$FROM_NUMBER"

step "SIP rule for calls back to $FROM_NUMBER"
RULE_ID=$(aws chime-sdk-voice list-sip-rules --query "SipRules[?TriggerValue=='$FROM_NUMBER'].SipRuleId | [0]" --output text)
if [[ -z "$RULE_ID" || "$RULE_ID" == None ]]; then
  aws chime-sdk-voice create-sip-rule --name "$NAME-inbound" --trigger-type ToPhoneNumber \
    --trigger-value "$FROM_NUMBER" \
    --target-applications "SipMediaApplicationId=$SMA_ID,Priority=1,AwsRegion=$AWS_REGION" >/dev/null
fi

step "Worker settings"
aws lambda update-function-configuration --function-name "$FN" --environment "$(env_json)" >/dev/null
aws lambda wait function-updated-v2 --function-name "$FN"

step "One-minute schedule"
RULE_ARN=$(aws events put-rule --name "$NAME-tick" --schedule-expression 'rate(1 minute)' \
  --state ENABLED --query RuleArn --output text)
aws lambda add-permission --function-name "$FN" --statement-id events-tick \
  --action lambda:InvokeFunction --principal events.amazonaws.com --source-arn "$RULE_ARN" >/dev/null 2>&1 || true
aws events put-targets --rule "$NAME-tick" --targets "Id=worker,Arn=$FN_ARN,Input='{\"type\":\"tick\"}'" >/dev/null

if [[ -n "$ALERT_EMAIL" ]]; then
  step "Budget alarm (Chime voice + Transcribe, \$20 a month)"
  if ! aws budgets describe-budget --account-id "$ACCOUNT" --budget-name "$NAME-voice" >/dev/null 2>&1; then
    aws budgets create-budget --account-id "$ACCOUNT" --budget "$(jq -n '{
      BudgetName: "checkin-call-voice", BudgetType: "COST", TimeUnit: "MONTHLY",
      BudgetLimit: {Amount: "20", Unit: "USD"},
      CostFilters: {Service: ["Amazon Chime", "Amazon Transcribe"]}}')" \
      --notifications-with-subscribers "$(jq -n --arg e "$ALERT_EMAIL" '[{
        Notification: {NotificationType: "ACTUAL", ComparisonOperator: "GREATER_THAN", Threshold: 80, ThresholdType: "PERCENTAGE"},
        Subscribers: [{SubscriptionType: "EMAIL", Address: $e}]}]')"
  fi
fi

printf '\nDone. Calls come from %s. Worker: %s\n' "$FROM_NUMBER" "$FN"
