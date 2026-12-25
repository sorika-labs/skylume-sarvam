export async function callBrokerMethod<T = unknown>(
  _socketPath: string,
  _method: string,
  _params?: unknown,
  _options?: unknown,
): Promise<T> {
  throw new Error("Computer Use broker is unavailable in local mode.");
}
