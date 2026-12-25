import type { Event, IDisposable } from "@apricity/rpc";
import type { ApricityProtocolMessage } from "@apricity/shared";

export type ApricityProtocolTransportKind = "stdio" | "websocket" | "memory";

export interface ApricityProtocolTransportClosedEvent {
  code?: number | null;
  signal?: NodeJS.Signals | null;
  reason?: string;
}

export interface ApricityProtocolTransport extends IDisposable {
  readonly kind: ApricityProtocolTransportKind;
  readonly onMessage: Event<ApricityProtocolMessage>;
  readonly onClose: Event<ApricityProtocolTransportClosedEvent>;
  send(message: ApricityProtocolMessage): Promise<void>;
  disposeAndWait?(options?: { deadlineAtMs?: number }): Promise<void>;
}
