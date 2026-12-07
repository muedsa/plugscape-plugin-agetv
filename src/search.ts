import type { SearchOptions, SearchResult } from "@plugscape/sdk";
import { fetchSearch } from "./api.ts";
import { queryRatings } from "./bgm.ts";
import { SEARCH_PAGE_SIZE } from "./consts.ts";
import { logInfo } from "./logger.ts";
import { catalogCards } from "./media.ts";
import { getSite } from "./site.ts";
import { toCount } from "./util.ts";

/**
 * 站点搜索。接口返回 `data.videos` 与 `data.totalPage`，
 * 按 `page` 翻页，末页返回 `hasMore: false`。
 */
export async function search(
  query: string,
  options?: SearchOptions,
): Promise<SearchResult> {
  const started = Date.now();
  const keyword = query.trim();
  if (!keyword) return { items: [], hasMore: false, title: "搜索结果" };

  const page = options?.page && options.page > 0 ? Math.trunc(options.page) : 1;
  const site = getSite();
  const data = await fetchSearch(site, keyword, page);
  const videos = Array.isArray(data.videos) ? data.videos : [];

  const ratings = await queryRatings(
    videos
      .map((item) => ({
        id: typeof item.id === "number" ? String(item.id) : "",
        title: item.name ?? "",
      }))
      .filter((item) => item.id !== "" && item.title !== ""),
  );

  const items = catalogCards(videos, ratings, site);
  const total = toCount(data.total);
  const totalPage = toCount(data.totalPage);
  const hasMore =
    totalPage !== null
      ? page < totalPage
      : total !== null
        ? page * SEARCH_PAGE_SIZE < total
        : videos.length >= SEARCH_PAGE_SIZE;

  logInfo("搜索完成", {
    keywordLength: keyword.length,
    page,
    items: items.length,
    total,
    hasMore,
    ms: Date.now() - started,
  });

  return {
    items,
    hasMore,
    title: "搜索结果",
    layout: "poster",
  };
}
