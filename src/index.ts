import { defineSource } from "@plugscape/sdk";
import { catalog, catalogConfig } from "./catalog.ts";
import { getChannel } from "./channels.ts";
import { config, loadConfig } from "./config.ts";
import { getDetail } from "./detail.ts";
import { home } from "./home.ts";
import { logInfo } from "./logger.ts";
import { getPage } from "./pages.ts";
import { resolvePlay } from "./play.ts";
import { search } from "./search.ts";
import { getSite } from "./site.ts";

/** AGE动漫插件入口：连接宿主生命周期与首页、页面、目录、搜索、详情和取流。 */
export default defineSource({
  async init() {
    await loadConfig();
    // 域名来自设置项，这里提前解析一次，便于在日志里看到实际使用的站点。
    const site = getSite();
    logInfo("插件初始化完成", {
      host: site.host,
      showBgmRating: config.showBgmRating,
    });
  },
  home,
  getChannel,
  getPage,
  catalogConfig,
  catalog,
  search,
  getDetail,
  resolvePlay,
});
