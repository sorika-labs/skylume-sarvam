import { ApiError, API_ORIGIN, request } from './client.js'

const TOOLS_BASE_URL = `${API_ORIGIN}/v1/tools`

export type TtsVoice = 'Darsh' | 'Isha' | 'Ishaan' | 'Rohan' | 'Naina' | 'Shruti'

export const TTS_SAMPLE_RATE = 24000

export const transcribe = async (
  _apiKey: string,
  audio: Blob,
  signal?: AbortSignal
): Promise<string> => {
  const form = new FormData()
  form.append('file', audio, 'recording.wav')
  const response = await request(`${TOOLS_BASE_URL}/asr`, {
    method: 'POST',
    body: form,
    signal,
  })
  const raw = await response.text()
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    throw new ApiError('protocol', raw)
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    !('text' in body) ||
    typeof body.text !== 'string'
  ) {
    throw new ApiError('protocol', raw)
  }
  return body.text
}

export const synthesize = async (
  _apiKey: string,
  text: string,
  voice: TtsVoice,
  signal: AbortSignal
): Promise<ReadableStream<Uint8Array>> => {
  const response = await request(`${API_ORIGIN}/api/speech`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      voice,
      language: 'hi',
    }),
    signal,
  })
  if (!response.body) {
    throw new ApiError('protocol', await response.text())
  }
  return response.body
}
