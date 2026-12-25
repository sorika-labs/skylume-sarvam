import {
  APRICITY_AGENT_PROVIDER,
  APRICITY_COMMAND_AGENT_SOURCES,
  type ApricityProvider,
  type CommandAgentSource,
} from "@apricity/shared";

export const COMMAND_AGENT_SOURCES = [
  ...APRICITY_COMMAND_AGENT_SOURCES,
] as const satisfies readonly CommandAgentSource[];

export const COMMAND_AGENT_SOURCE_META: Record<
  CommandAgentSource,
  {
    labelId: string;
    provider: ApricityProvider;
    pathHint: string;
  }
> = {
  apricityAgent: {
    labelId: "settings.commands.source.apricityAgent",
    pathHint: "~/.apricity/commands",
    provider: APRICITY_AGENT_PROVIDER,
  },
};
