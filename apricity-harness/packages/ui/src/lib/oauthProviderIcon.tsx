import type { OAuthProviderId } from "@apricity/shared";
import { APRICITY_ALT_PROVIDER_ID, APRICITY_PROVIDER_ID } from "@apricity/shared";
import { LogInIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import bigModelIcon from "@/assets/provider-icons/logo-apricity-alt.svg";
import zaiIcon from "@/assets/provider-icons/logo-apricity.svg";

const OAUTH_PROVIDER_ICON_SRC: Partial<Record<OAuthProviderId, string>> = {
  [APRICITY_ALT_PROVIDER_ID]: bigModelIcon,
  [APRICITY_PROVIDER_ID]: zaiIcon,
};

export function renderOAuthProviderIcon(provider: OAuthProviderId, className?: string) {
  const src = OAUTH_PROVIDER_ICON_SRC[provider];
  if (!src) {
    return <LogInIcon className={cn("shrink-0", className)} />;
  }

  return (
    <img src={src} alt="" aria-hidden="true" className={cn("shrink-0 object-contain", className)} />
  );
}
