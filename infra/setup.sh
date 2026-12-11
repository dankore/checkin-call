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
NUMBER_PREFIXES="${NUMBER_PREFIXES:-+1319 +1515 +1563 +1402 +1}"
MAIL_FROM="${MAIL_FROM:-CheckIn Call <checkin@dankore.com>}"

ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
NAME=checkin-call
FN="$NAME-worker"
ROLE="$NAME-worker-role"
BOT="$NAME-answers"
STATE=infra/state.env
touch "$STATE"
# shellcheck disable=SC1090
source "$STATE"

save() { grep -v "^$1=" "$STATE" > "$STATE.tmp" || true; echo "$1=$2" >> "$STATE.tmp"; mv "$STATE.tmp" "$STATE"; }
step() { printf '\n== %s\n' "$*"; }
none() { [[ -z "$1" || "$1" == None || "$1" == null ]]; }

FN_ARN="arn:aws:lambda:$AWS_REGION:$ACCOUNT:function:$FN"

step "Amazon Connect instance"
if none "${INSTANCE_ID:-}"; then
  INSTANCE_ID=$(aws connect list-instances \
    --query "InstanceSummaryList[?InstanceAlias=='$NAME-$ACCOUNT'].Id | [0]" --output text)
  if none "$INSTANCE_ID"; then
    INSTANCE_ID=$(aws connect create-instance --identity-management-type CONNECT_MANAGED \
      --instance-alias "$NAME-$ACCOUNT" --inbound-calls-enabled --outbound-calls-enabled --query Id --output text)
    until [[ $(aws connect describe-instance --instance-id "$INSTANCE_ID" --query Instance.InstanceStatus --output text) == ACTIVE ]]; do sleep 10; done
  fi
  save INSTANCE_ID "$INSTANCE_ID"
fi
INSTANCE_ARN="arn:aws:connect:$AWS_REGION:$ACCOUNT:instance/$INSTANCE_ID"
echo "INSTANCE_ID=$INSTANCE_ID"

step "IAM role $ROLE"
if ! aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document '{
    "Version": "2012-10-17",
    "Statement": [{"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"}]
  }' >/dev/null
  aws iam attach-role-policy --role-name "$ROLE" \
    --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
  sleep 12
fi
aws iam put-role-policy --role-name "$ROLE" --policy-name worker --policy-document "$(jq -n \
  --arg fn "$FN_ARN" --arg a "$ACCOUNT" --arg inst "$INSTANCE_ARN" '{
  Version: "2012-10-17",
  Statement: [
    {Effect: "Allow", Action: ["bedrock:InvokeModel"],
     Resource: ["arn:aws:bedrock:*::foundation-model/*", "arn:aws:bedrock:*:\($a):inference-profile/*"]},
    {Effect: "Allow", Action: ["ses:SendEmail"], Resource: "*"},
    {Effect: "Allow", Action: ["sms-voice:SendTextMessage", "social-messaging:SendWhatsAppMessage"], Resource: "*"},
    {Effect: "Allow", Action: ["connect:StartOutboundVoiceContact", "connect:DescribeContact"],
     Resource: [$inst, "\($inst)/*"]},
    {Effect: "Allow", Action: ["lambda:InvokeFunction"], Resource: $fn},
    {Effect: "Allow", Action: ["amplifygen3:Connect"], Resource: "*"}
  ]}')"
ROLE_ARN=$(aws iam get-role --role-name "$ROLE" --query Role.Arn --output text)

env_json() {
  jq -n --arg backend "$BACKEND_URL" --arg inst "$INSTANCE_ID" --arg flow "${FLOW_ID:-}" \
    --arg from "${FROM_NUMBER:-}" --arg app "$APP_URL" --arg mail "$MAIL_FROM" \
    --arg sms "${SMS_FROM:-}" --arg wa "${WHATSAPP_PHONE_ID:-}" \
    '{Variables: {BACKEND_URL: $backend, CONNECT_INSTANCE_ID: $inst, CONTACT_FLOW_ID: $flow,
      FROM_NUMBER: $from, APP_URL: $app, MAIL_FROM: $mail, SMS_FROM: $sms, WHATSAPP_PHONE_ID: $wa}}'
}

step "Lambda $FN"
[[ -f worker/dist/index.mjs ]] || { echo "build the worker first: cd worker && npm run build"; exit 1; }
ZIP=$(mktemp -d)/worker.zip
(cd worker/dist && zip -q "$ZIP" index.mjs)
if aws lambda get-function --function-name "$FN" >/dev/null 2>&1; then
  aws lambda update-function-code --function-name "$FN" --zip-file "fileb://$ZIP" >/dev/null
  aws lambda wait function-updated-v2 --function-name "$FN"
else
  aws lambda create-function --function-name "$FN" --runtime nodejs22.x --handler index.handler \
    --role "$ROLE_ARN" --zip-file "fileb://$ZIP" --timeout 300 --memory-size 512 \
    --environment "$(env_json)" >/dev/null
  aws lambda wait function-active-v2 --function-name "$FN"
fi
aws lambda add-permission --function-name "$FN" --statement-id connect-flow \
  --action lambda:InvokeFunction --principal connect.amazonaws.com \
  --source-account "$ACCOUNT" --source-arn "$INSTANCE_ARN" >/dev/null 2>&1 || true
aws connect associate-lambda-function --instance-id "$INSTANCE_ID" --function-arn "$FN_ARN" 2>/dev/null || true

step "Lex bot $BOT (turns each spoken answer into text)"
if none "${LEX_ALIAS_ARN:-}"; then
  aws iam create-service-linked-role --aws-service-name lexv2.amazonaws.com --custom-suffix checkincall >/dev/null 2>&1 || true
  LEX_ROLE="arn:aws:iam::$ACCOUNT:role/aws-service-role/lexv2.amazonaws.com/AWSServiceRoleForLexV2Bots_checkincall"
  BOT_ID=$(aws lexv2-models list-bots --filters "name=BotName,values=$BOT,operator=EQ" \
    --query 'botSummaries[0].botId' --output text)
  if none "$BOT_ID"; then
    sleep 10
    BOT_ID=$(aws lexv2-models create-bot --bot-name "$BOT" --role-arn "$LEX_ROLE" \
      --data-privacy childDirected=false --idle-session-ttl-in-seconds 300 --query botId --output text)
    until [[ $(aws lexv2-models describe-bot --bot-id "$BOT_ID" --query botStatus --output text) == Available ]]; do sleep 3; done
    aws lexv2-models create-bot-locale --bot-id "$BOT_ID" --bot-version DRAFT --locale-id en_US \
      --nlu-intent-confidence-threshold 0.9 --voice-settings voiceId=Joanna,engine=neural \
      --speech-recognition-settings speechModelPreference=Neural >/dev/null
    until [[ $(aws lexv2-models describe-bot-locale --bot-id "$BOT_ID" --bot-version DRAFT --locale-id en_US --query botLocaleStatus --output text) == NotBuilt ]]; do sleep 3; done
    # Lex needs one real intent; every actual answer lands in FallbackIntent, whose hook stores the words.
    aws lexv2-models create-intent --bot-id "$BOT_ID" --bot-version DRAFT --locale-id en_US \
      --intent-name Unused --sample-utterances '[{"utterance":"zebra quartz placeholder unused"}]' >/dev/null
    aws lexv2-models update-intent --bot-id "$BOT_ID" --bot-version DRAFT --locale-id en_US \
      --intent-id FALLBCKINT --intent-name FallbackIntent --parent-intent-signature AMAZON.FallbackIntent \
      --fulfillment-code-hook enabled=true >/dev/null
  fi
  aws lexv2-models build-bot-locale --bot-id "$BOT_ID" --bot-version DRAFT --locale-id en_US >/dev/null
  until [[ $(aws lexv2-models describe-bot-locale --bot-id "$BOT_ID" --bot-version DRAFT --locale-id en_US --query botLocaleStatus --output text) == Built ]]; do sleep 5; done
  BOT_VERSION=$(aws lexv2-models create-bot-version --bot-id "$BOT_ID" \
    --bot-version-locale-specification '{"en_US":{"sourceBotVersion":"DRAFT"}}' --query botVersion --output text)
  until [[ $(aws lexv2-models describe-bot-version --bot-id "$BOT_ID" --bot-version "$BOT_VERSION" --query botStatus --output text) == Available ]]; do sleep 3; done
  ALIAS_ID=$(aws lexv2-models create-bot-alias --bot-id "$BOT_ID" --bot-alias-name live --bot-version "$BOT_VERSION" \
    --bot-alias-locale-settings "$(jq -n --arg fn "$FN_ARN" '{en_US: {enabled: true,
      codeHookSpecification: {lambdaCodeHook: {lambdaARN: $fn, codeHookInterfaceVersion: "1.0"}}}}')" \
    --query botAliasId --output text)
  until [[ $(aws lexv2-models describe-bot-alias --bot-id "$BOT_ID" --bot-alias-id "$ALIAS_ID" --query botAliasStatus --output text) == Available ]]; do sleep 3; done
  LEX_ALIAS_ARN="arn:aws:lex:$AWS_REGION:$ACCOUNT:bot-alias/$BOT_ID/$ALIAS_ID"
  save LEX_ALIAS_ARN "$LEX_ALIAS_ARN"
fi
step "Lex speech model (neural speech-to-text hears short, quiet answers and 'not' far better)"
LEX_IDS=${LEX_ALIAS_ARN#*bot-alias/}
BOT_ID=${LEX_IDS%/*}
ALIAS_ID=${LEX_IDS#*/}
MODEL=$(aws lexv2-models describe-bot-locale --bot-id "$BOT_ID" --bot-version DRAFT --locale-id en_US \
  --query speechRecognitionSettings.speechModelPreference --output text)
if [[ "$MODEL" != Neural ]]; then
  aws lexv2-models update-bot-locale --bot-id "$BOT_ID" --bot-version DRAFT --locale-id en_US \
    --nlu-intent-confidence-threshold 0.9 --voice-settings voiceId=Joanna,engine=neural \
    --speech-recognition-settings speechModelPreference=Neural >/dev/null
  until [[ $(aws lexv2-models describe-bot-locale --bot-id "$BOT_ID" --bot-version DRAFT --locale-id en_US --query botLocaleStatus --output text) =~ ^(NotBuilt|Built)$ ]]; do sleep 3; done
  aws lexv2-models build-bot-locale --bot-id "$BOT_ID" --bot-version DRAFT --locale-id en_US >/dev/null
  until [[ $(aws lexv2-models describe-bot-locale --bot-id "$BOT_ID" --bot-version DRAFT --locale-id en_US --query botLocaleStatus --output text) == Built ]]; do sleep 5; done
  BOT_VERSION=$(aws lexv2-models create-bot-version --bot-id "$BOT_ID" \
    --bot-version-locale-specification '{"en_US":{"sourceBotVersion":"DRAFT"}}' --query botVersion --output text)
  until [[ $(aws lexv2-models describe-bot-version --bot-id "$BOT_ID" --bot-version "$BOT_VERSION" --query botStatus --output text) == Available ]]; do sleep 3; done
  aws lexv2-models update-bot-alias --bot-id "$BOT_ID" --bot-alias-id "$ALIAS_ID" --bot-alias-name live \
    --bot-version "$BOT_VERSION" \
    --bot-alias-locale-settings "$(jq -n --arg fn "$FN_ARN" '{en_US: {enabled: true,
      codeHookSpecification: {lambdaCodeHook: {lambdaARN: $fn, codeHookInterfaceVersion: "1.0"}}}}')" >/dev/null
  until [[ $(aws lexv2-models describe-bot-alias --bot-id "$BOT_ID" --bot-alias-id "$ALIAS_ID" --query botAliasStatus --output text) == Available ]]; do sleep 3; done
  echo "Lex alias live now uses version $BOT_VERSION with the neural speech model"
fi

aws lambda add-permission --function-name "$FN" --statement-id lex-answers \
  --action lambda:InvokeFunction --principal lexv2.amazonaws.com \
  --source-arn "$LEX_ALIAS_ARN" >/dev/null 2>&1 || true
aws connect associate-bot --instance-id "$INSTANCE_ID" --lex-v2-bot "AliasArn=$LEX_ALIAS_ARN" 2>/dev/null || true
echo "LEX_ALIAS_ARN=$LEX_ALIAS_ARN"

step "Contact flows"
upsert_flow() { # name file -> id
  local name=$1 file=$2 content id
  content=$(sed -e "s|__LAMBDA_ARN__|$FN_ARN|g" -e "s|__LEX_ALIAS_ARN__|$LEX_ALIAS_ARN|g" "$file" | jq -c .)
  id=$(aws connect list-contact-flows --instance-id "$INSTANCE_ID" --contact-flow-types CONTACT_FLOW \
    --query "ContactFlowSummaryList[?Name=='$name'].Id | [0]" --output text)
  if none "$id"; then
    id=$(aws connect create-contact-flow --instance-id "$INSTANCE_ID" --name "$name" --type CONTACT_FLOW \
      --content "$content" --query ContactFlowId --output text)
  else
    aws connect update-contact-flow-content --instance-id "$INSTANCE_ID" --contact-flow-id "$id" --content "$content"
  fi
  echo "$id"
}
FLOW_ID=$(upsert_flow "$NAME-checkin" infra/flows/checkin.json)
INBOUND_FLOW_ID=$(upsert_flow "$NAME-inbound" infra/flows/inbound.json)
save FLOW_ID "$FLOW_ID"
echo "FLOW_ID=$FLOW_ID INBOUND_FLOW_ID=$INBOUND_FLOW_ID"

step "Phone number"
if none "${FROM_NUMBER:-}"; then
  for prefix in $NUMBER_PREFIXES; do
    FROM_NUMBER=$(aws connect search-available-phone-numbers --target-arn "$INSTANCE_ARN" \
      --phone-number-country-code US --phone-number-type DID --phone-number-prefix "$prefix" \
      --max-results 1 --query 'AvailableNumbersList[0].PhoneNumber' --output text)
    none "$FROM_NUMBER" || break
  done
  none "$FROM_NUMBER" && { echo "no numbers available"; exit 1; }
  NUMBER_ID=$(aws connect claim-phone-number --target-arn "$INSTANCE_ARN" --phone-number "$FROM_NUMBER" \
    --phone-number-description "CheckIn Call" --query PhoneNumberId --output text)
  until [[ $(aws connect describe-phone-number --phone-number-id "$NUMBER_ID" --query ClaimedPhoneNumberSummary.PhoneNumberStatus.Status --output text) == CLAIMED ]]; do sleep 3; done
  save FROM_NUMBER "$FROM_NUMBER"
  save NUMBER_ID "$NUMBER_ID"
fi
aws connect associate-phone-number-contact-flow --phone-number-id "$NUMBER_ID" \
  --instance-id "$INSTANCE_ID" --contact-flow-id "$INBOUND_FLOW_ID"
echo "FROM_NUMBER=$FROM_NUMBER"

step "Worker settings"
aws connect update-instance-attribute --instance-id "$INSTANCE_ID" --attribute-type CONTACTFLOW_LOGS --value true
aws lambda update-function-configuration --function-name "$FN" --memory-size 1024 --environment "$(env_json)" >/dev/null
aws lambda wait function-updated-v2 --function-name "$FN"

step "One-minute schedule"
RULE_ARN=$(aws events put-rule --name "$NAME-tick" --schedule-expression 'rate(1 minute)' \
  --state ENABLED --query RuleArn --output text)
aws lambda add-permission --function-name "$FN" --statement-id events-tick \
  --action lambda:InvokeFunction --principal events.amazonaws.com --source-arn "$RULE_ARN" >/dev/null 2>&1 || true
aws events put-targets --rule "$NAME-tick" --targets "$(jq -n --arg fn "$FN_ARN" \
  '[{Id: "worker", Arn: $fn, Input: "{\"type\":\"tick\"}"}]')" >/dev/null

if [[ -n "$ALERT_EMAIL" ]]; then
  step "Budget alarm (Connect + Lex, \$20 a month)"
  if ! aws budgets describe-budget --account-id "$ACCOUNT" --budget-name "$NAME-voice" >/dev/null 2>&1; then
    aws budgets create-budget --account-id "$ACCOUNT" --budget "$(jq -n '{
      BudgetName: "checkin-call-voice", BudgetType: "COST", TimeUnit: "MONTHLY",
      BudgetLimit: {Amount: "20", Unit: "USD"},
      CostFilters: {Service: ["Amazon Connect", "Amazon Lex"]}}')" \
      --notifications-with-subscribers "$(jq -n --arg e "$ALERT_EMAIL" '[{
        Notification: {NotificationType: "ACTUAL", ComparisonOperator: "GREATER_THAN", Threshold: 80, ThresholdType: "PERCENTAGE"},
        Subscribers: [{SubscriptionType: "EMAIL", Address: $e}]}]')"
  fi
fi

printf '\nDone. Calls come from %s. Worker: %s\n' "$FROM_NUMBER" "$FN"
