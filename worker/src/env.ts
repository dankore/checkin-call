function need(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const env = {
  get backendUrl() {
    return need("BACKEND_URL");
  },
  get connectInstanceId() {
    return need("CONNECT_INSTANCE_ID");
  },
  get contactFlowId() {
    return need("CONTACT_FLOW_ID");
  },
  get fromNumber() {
    return need("FROM_NUMBER");
  },
  get modelId() {
    return process.env.MODEL_ID ?? "us.amazon.nova-2-lite-v1:0";
  },
  get mailFrom() {
    return process.env.MAIL_FROM ?? "CheckIn Call <checkin@dankore.com>";
  },
  get appUrl() {
    return (process.env.APP_URL ?? "").replace(/\/$/, "");
  },
  get dailyCallCap() {
    return Number(process.env.DAILY_CALL_CAP ?? 10);
  },
  get functionName() {
    return need("AWS_LAMBDA_FUNCTION_NAME");
  },
};
