import { config } from "./config.ts";
import { DEFAULT_SITE_HOST } from "./consts.ts";
import { base64EncodeText } from "./crypto.ts";
import { logWarn } from "./logger.ts";
import { hostWithPrefix, normalizeHost } from "./util.ts";

/** 站点地址集合。API、H5 播放页与接口 Referer 都由设置的域名推导。 */
export interface SiteInfo {
  /** 主站域名，例如 `www.agedm.io`。 */
  host: string;
  /** 主站地址，带协议与结尾斜杠。 */
  siteUrl: string;
  /** H5 站点地址，播放页请求需要它作为 Referer。 */
  mobileUrl: string;
  /** 接口根地址，例如 `https://api.agedm.io/v2`。 */
  apiUrl: string;
  /** H5 地址的 Base64，播放接口的 `referer` 字段使用这个形式。 */
  mobileReferer: string;
}

interface CachedSite {
  /** 生成缓存时使用的设置值，设置变化后自动失效。 */
  setting: string;
  site: SiteInfo;
}

let cached: CachedSite | null = null;

function buildSite(host: string): SiteInfo {
  const mobileUrl = `https://${hostWithPrefix(host, "m")}/`;
  const apiHost = hostWithPrefix(host, "api");
  return {
    host,
    siteUrl: `https://${host}/`,
    mobileUrl,
    apiUrl: `https://${apiHost}/v2`,
    mobileReferer: base64EncodeText(mobileUrl),
  };
}

/**
 * 站点地址完全由设置项 `siteHost` 决定，默认 `www.agedm.io`，
 * 不再做域名探测或缓存。设置里的值被清空或无法识别时回退到默认域名。
 */
export function getSite(): SiteInfo {
  const setting = config.siteHost;
  if (cached && cached.setting === setting) return cached.site;

  const host = normalizeHost(setting);
  if (!host && setting.trim() !== "") {
    logWarn("站点域名无法识别，使用默认域名", {
      length: setting.length,
      host: DEFAULT_SITE_HOST,
    });
  }
  const site = buildSite(host || DEFAULT_SITE_HOST);
  cached = { setting, site };
  return site;
}

/** 测试用：清空内存缓存。 */
export function resetSiteCache(): void {
  cached = null;
}
