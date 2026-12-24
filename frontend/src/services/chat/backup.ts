import { replaceHistory } from './store.js'

export const clearHistory = async (): Promise<void> => {
  await replaceHistory(async () => {})
}
