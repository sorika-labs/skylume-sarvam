import { useApricityStoreWithDefault } from "@/store/StoreProvider.js";

export function useIsOfficeMode(): boolean {
  return useApricityStoreWithDefault((state) => state.interfaceMode === "office", false);
}
