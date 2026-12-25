export interface HelloMessage {
  type: "apricity-hello";
  version: string;
  platform: string;
  arch: string;
  pid: number;
}

export interface HelloAckMessage {
  type: "apricity-hello-ack";
  version: string;
  clientId: string;
}
