import type { MediaRow, MediaSummary } from "@plugscape/sdk";
import { fetchHomeList, fetchRecommend, fetchUpdate } from "./api.ts";
import { queryRatings } from "./bgm.ts";
import { POSTER_ASPECT } from "./consts.ts";
import { errorText, logError, logInfo, logWarn } from "./logger.ts";
import { buildRow, posterCards } from "./media.ts";
import { getSite } from "./site.ts";
import type { HomeList, PagedVideos, PosterAnime } from "./types.ts";

/** 首页栏目 ID，与 plugin.json 的渠道声明一致。 */
const HOME_ROW_IDS = {
  latest: "latest",
  daily: "daily",
  recommend: "recommend",
  update: "update",
} as const;

interface HomeData {
  home: HomeList | null;
  recommend: PagedVideos<PosterAnime> | null;
  update: PagedVideos<PosterAnime> | null;
}

function settled<T>(result: PromiseSettledResult<T>, label: string): T | null {
  if (result.status === "fulfilled") return result.value;
  logWarn(`${label}请求失败，跳过对应栏目`, {
    error: errorText(result.reason),
  });
  return null;
}

/** 单个接口失败不影响其他栏目，只记录日志。 */
async function loadHomeData(): Promise<HomeData> {
  const site = getSite();
  // 每周放送与排行榜已移到自定义页面，首页不再请求这两个接口。
  const [home, recommend, update] = await Promise.allSettled([
    fetchHomeList(site),
    fetchRecommend(site),
    fetchUpdate(site),
  ]);
  return {
    home: settled(home, "首页聚合接口"),
    recommend: settled(recommend, "推荐列表接口"),
    update: settled(update, "更新列表接口"),
  };
}

function posterRow(
  id: string,
  title: string,
  items: MediaSummary[],
): MediaRow | null {
  return buildRow(id, title, items, "poster", POSTER_ASPECT);
}

/** 收集需要查询评分的作品，评分查询本身会按 ID 去重。 */
function ratingInputOf(data: HomeData): Array<{ id: string; title: string }> {
  const items: Array<{ id: string; title: string }> = [];
  const add = (id: unknown, title: unknown) => {
    const key = typeof id === "number" ? String(id) : (id ?? "");
    if (typeof key !== "string" || key.trim() === "") return;
    if (typeof title !== "string" || title.trim() === "") return;
    items.push({ id: key, title });
  };
  for (const item of data.home?.latest ?? []) add(item.AID, item.Title);
  for (const item of data.home?.recommend ?? []) add(item.AID, item.Title);
  for (const item of data.recommend?.videos ?? []) add(item.AID, item.Title);
  for (const item of data.update?.videos ?? []) add(item.AID, item.Title);
  return items;
}

/**
 * 插件首页：最近更新、每日推荐、推荐列表与更新列表四个海报栏目。
 * 每周放送与排行榜放在自定义页面（`pages.ts`），避免首页列表过多。
 */
export async function home(): Promise<{ rows: MediaRow[] }> {
  const started = Date.now();
  const site = getSite();
  const data = await loadHomeData();
  const ratings = await queryRatings(ratingInputOf(data));

  const rows: MediaRow[] = [];
  const push = (row: MediaRow | null) => {
    if (row) rows.push(row);
  };

  push(
    posterRow(
      HOME_ROW_IDS.latest,
      "最近更新",
      posterCards(data.home?.latest ?? [], ratings, site),
    ),
  );
  push(
    posterRow(
      HOME_ROW_IDS.daily,
      "每日推荐",
      posterCards(data.home?.recommend ?? [], ratings, site),
    ),
  );
  push(
    posterRow(
      HOME_ROW_IDS.recommend,
      "推荐列表",
      posterCards(data.recommend?.videos ?? [], ratings, site),
    ),
  );
  push(
    posterRow(
      HOME_ROW_IDS.update,
      "更新列表",
      posterCards(data.update?.videos ?? [], ratings, site),
    ),
  );

  if (rows.length === 0) {
    logError("首页未解析到栏目", {
      hasHome: data.home !== null,
      hasRecommend: data.recommend !== null,
      hasUpdate: data.update !== null,
    });
  } else {
    logInfo("首页加载完成", {
      rows: rows.length,
      items: rows.reduce((total, row) => total + row.items.length, 0),
      rated: ratings.size,
      ms: Date.now() - started,
    });
  }
  return { rows };
}
