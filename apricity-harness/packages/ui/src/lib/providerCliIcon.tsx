import type { ApricityProvider } from "@apricity/shared";
import { ApricityMonochromeIcon } from "@/components/ui/ApricityMonochromeIcon.js";

export function renderProviderCliIcon(_provider: ApricityProvider = "glm", className?: string) {
  // 仅剩 glm provider；保留原始 logo 轮廓，只做灰白化处理。
  // 之前的线框化虽然更“纯黑白”，但品牌辨识度下降太明显；
  // 改成统一滤镜后，页面里仍然是原 logo，同时颜色更克制。
  return <ApricityMonochromeIcon className={className} />;
}
