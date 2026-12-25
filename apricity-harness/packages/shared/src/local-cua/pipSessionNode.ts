export type PipSessionClient = any;
export type PipSessionClientOptions = any;

export function createPipSessionClient(_options?: PipSessionClientOptions): PipSessionClient {
  return {
    async connect() {},
    async send() {
      return { applied: false, reason: "unavailable" };
    },
    close() {},
  };
}
