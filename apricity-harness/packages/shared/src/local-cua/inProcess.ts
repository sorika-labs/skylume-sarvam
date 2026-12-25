export interface InProcessComputerUseBroker {
  readonly socketPath: string;
  close(): Promise<void>;
}

export async function startInProcessComputerUseBroker(
  _options?: unknown,
): Promise<InProcessComputerUseBroker> {
  return {
    socketPath: "",
    async close() {},
  };
}
