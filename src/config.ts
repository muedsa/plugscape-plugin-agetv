import { settings } from "@plugscape/sdk";
import { DEFAULT_SITE_HOST } from "./consts.ts";
import { errorText, logWarn } from "./logger.ts";

export interface PluginConfig {
  /** 是否在卡片角标显示 Bangumi 评分。 */
  showBgmRating: boolean;
  /** 站点域名，默认 `www.agedm.io`，不做探测。 */
  siteHost: string;
}

export const config: PluginConfig = {
  showBgmRating: true,
  siteHost: DEFAULT_SITE_HOST,
};

/** 在插件 init 中读取宿主保存的设置。未声明的键返回 null，使用默认值。 */
export async function loadConfig(): Promise<void> {
  try {
    const [rating, host] = await Promise.all([
      settings.get("showBgmRating"),
      settings.get("siteHost"),
    ]);
    config.showBgmRating = rating !== "false";
    const trimmed = (host ?? "").trim();
    config.siteHost = trimmed || DEFAULT_SITE_HOST;
  } catch (error) {
    // 设置读取失败时沿用默认值，不阻塞插件使用。
    logWarn("读取插件设置失败，使用默认值", { error: errorText(error) });
  }
}
