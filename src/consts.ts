/** 站点常量与协议参数。AGE 动漫会轮换域名，站点地址在 `site.ts` 中解析。 */

/** 站点域名默认值，实际取值来自设置项 `siteHost`。 */
export const DEFAULT_SITE_HOST = "www.agedm.io";

/** 站点接口版本前缀，所有 PC/H5 接口都在 `/v2/` 下。 */
export const API_PREFIX = "/v2";

export const CHROME_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

export const SEC_CH_UA =
  '"Chromium";v="158", "Not.A/Brand";v="24", "Google Chrome";v="158"';
export const SEC_CH_UA_MOBILE = "?0";
export const SEC_CH_UA_PLATFORM = '"Windows"';

/** 与 UA 一致的语言偏好，取自真实浏览器请求头。 */
export const ACCEPT_LANGUAGE = "zh-CN,zh-TW;q=0.9,zh;q=0.8";

/** 页面导航（iframe）的 Accept，取自真实浏览器请求头。 */
export const ACCEPT_HTML =
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/jxl,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7";
export const ACCEPT_JSON = "application/json, text/plain, */*";

/** 单次请求上限。宿主默认 20 秒，用户还可以调高。 */
export const REQUEST_TIMEOUT_MS = 20_000;
/** 播放页与解解析口都比普通接口慢，单独给更长的时间。 */
export const PLAY_TIMEOUT_MS = 20_000;
/** 海报卡片比例，来自 TvBox 插件里的 128x178。 */
export const POSTER_ASPECT = 128 / 178;
/** 横向卡片比例，来自 240x135。 */
export const WIDE_ASPECT = 240 / 135;

/** 详情页背景图使用的比例。 */
export const BACKDROP_ASPECT = 16 / 9;

/** 目录每页条数，与 TvBox 插件一致。 */
export const CATALOG_PAGE_SIZE = 10;

/** 搜索接口默认每页 15 条。 */
export const SEARCH_PAGE_SIZE = 15;

/** 地址混淆使用的 base64 字母表，与 URL 安全变体一致（无填充）。 */
export const BASE64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export const BGM_RATING_ENDPOINT =
  "https://bgm.muedsa.com/api/v1/ratings/batch";
/** BGM 评分服务用这个 UA 识别调用方插件。 */
export const BGM_RATING_USER_AGENT =
  "muedsa/plugscape-plugin-agetv (https://github.com/muedsa/plugscape-plugin-agetv)";
export const BGM_BATCH_SIZE = 20;
/** 评分只是增强信息，最长等待 10 秒，避免拖慢首页和搜索。 */
export const BGM_TIMEOUT_MS = 10_000;

/** 每周放送的栏目名，接口按 0（周一）到 6（周日）返回。 */
export const WEEK_NAMES: readonly string[] = [
  "周一",
  "周二",
  "周三",
  "周四",
  "周五",
  "周六",
  "周日",
];

/** 排行榜的三档：周榜、月榜、总榜。 */
export const RANK_NAMES: readonly string[] = ["周榜", "月榜", "总榜"];

/** 自定义页面 ID，与 plugin.json 的 `pages` 一一对应。 */
export const PAGE_WEEKLY = "weekly";
export const PAGE_RANKING = "ranking";
