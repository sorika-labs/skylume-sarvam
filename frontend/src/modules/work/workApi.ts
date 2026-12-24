import { routeIntent, type RouteResponse } from '../../services/api/client.js'

export const routeWorkIntent = async (
  text: string,
  signal?: AbortSignal
): Promise<RouteResponse> => routeIntent(text, signal)
