import {
  type ChannelContent,
  type MediaRow,
  SourceError,
} from "@plugscape/sdk";
import { POSTER_ASPECT } from "./consts.ts";
import { home } from "./home.ts";
import { logInfo, logWarn } from "./logger.ts";

/**
 * 清单里声明的渠道。只订阅首页的四个海报栏目；
 * 每周放送与排行榜仍留在插件首页展示，但不作为渠道暴露。
 */
const DECLARED_CHANNELS = new Set<string>([
  "latest",
  "daily",
  "recommend",
  "update",
]);

/** 渠道通常会被连续加载，短暂缓存首页结果，避免重复请求和重复评分查询。 */
const HOME_CACHE_TTL_MS = 30_000;

let homeCache: { rows: MediaRow[]; at: number } | null = null;
let homePending: Promise<MediaRow[]> | null = null;

async function loadHomeRows(): Promise<MediaRow[]> {
  if (homeCache && Date.now() - homeCache.at < HOME_CACHE_TTL_MS) {
    return homeCache.rows;
  }
  if (!homePending) {
    homePending = home()
      .then(({ rows }) => {
        homeCache = { rows, at: Date.now() };
        return rows;
      })
      .finally(() => {
        homePending = null;
      });
  }
  return homePending;
}

/** App 首页订阅渠道：复用插件首页的栏目，按渠道 ID 取对应那一行。 */
export async function getChannel(channelId: string): Promise<ChannelContent> {
  if (!DECLARED_CHANNELS.has(channelId)) {
    logWarn("未知渠道", { channelId });
    throw new SourceError("NOT_FOUND", `未知渠道：${channelId}`);
  }

  const rows = await loadHomeRows();
  const row = rows.find((item) => item.id === channelId);
  if (!row) {
    // 对应接口失败时首页不会有这一行，返回空栏目让宿主显示空状态。
    logWarn("首页栏目暂无可订阅内容", { channelId, rows: rows.length });
    return { items: [], layout: "poster", aspect: POSTER_ASPECT };
  }

  logInfo("渠道加载完成", {
    channelId,
    title: row.title,
    items: row.items.length,
  });
  return {
    items: row.items,
    layout: row.layout ?? "poster",
    aspect: row.aspect ?? POSTER_ASPECT,
  };
}

/** 测试用：清空首页缓存。 */
export function resetChannelCache(): void {
  homeCache = null;
  homePending = null;
}
