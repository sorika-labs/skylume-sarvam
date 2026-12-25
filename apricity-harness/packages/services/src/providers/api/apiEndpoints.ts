import { buildRuntimeApricityApiUrl, resolveApricityBusinessBaseUrl } from "@apricity/shared";

export const APRICITY_CLIENT_SCENES_URL = buildRuntimeApricityApiUrl(
  process.env,
  "/api/v1/client/scenes",
);

export const APRICITY_API_HOST = resolveApricityBusinessBaseUrl(process.env);
