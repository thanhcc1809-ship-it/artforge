import handler from "../../netlify/functions/ai";

export const onRequest = ({ request, env }: { request: Request; env: Record<string, unknown> }) => {
  for (const k of ["CF_ACCOUNT_ID", "CF_API_TOKEN", "APP_PASSWORD"]) if (typeof env[k] === "string") process.env[k] = env[k] as string;
  return handler(request);
};
