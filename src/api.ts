import { SourceError } from "@plugscape/sdk";
import { CATALOG_PAGE_SIZE } from "./consts.ts";
import { requestJson } from "./http.ts";
import { logWarn, safeUrl } from "./logger.ts";
import type { SiteInfo } from "./site.ts";
import type {
  CatalogAnime,
  DetailPage,
  HomeList,
  PagedVideos,
  PosterAnime,
  RespModel,
  SearchData,
  YearRank,
} from "./types.ts";

function apiUrl(site: SiteInfo, path: string, query?: string): string {
  return `${site.apiUrl}${path}${query ? `?${query}` : ""}`;
}

async function getJson<T>(site: SiteInfo, path: string, query?: string) {
  const url = apiUrl(site, path, query);
  return requestJson<T>(url, { referer: site.siteUrl });
}

/** 首页聚合数据：最近更新、每日推荐、每周放送。 */
export function fetchHomeList(site: SiteInfo): Promise<HomeList> {
  return getJson<HomeList>(site, "/home-list");
}

/** 推荐列表（100 条）。 */
export function fetchRecommend(
  site: SiteInfo,
): Promise<PagedVideos<PosterAnime>> {
  return getJson<PagedVideos<PosterAnime>>(site, "/recommend");
}

/** 更新列表，`total` 是字符串，需要宽松解析。 */
export function fetchUpdate(
  site: SiteInfo,
  page = 1,
  size = 30,
): Promise<PagedVideos<PosterAnime>> {
  return getJson<PagedVideos<PosterAnime>>(
    site,
    "/update",
    `page=${page}&size=${size}`,
  );
}

export interface CatalogQuery {
  region?: string;
  genre?: string;
  letter?: string;
  year?: string;
  season?: string;
  status?: string;
  label?: string;
  resource?: string;
  order?: string;
}

const CATALOG_KEYS: ReadonlyArray<keyof CatalogQuery> = [
  "region",
  "genre",
  "letter",
  "year",
  "season",
  "status",
  "label",
  "resource",
  "order",
];

const CATALOG_DEFAULTS: Required<CatalogQuery> = {
  region: "all",
  genre: "all",
  letter: "all",
  year: "all",
  season: "all",
  status: "all",
  label: "all",
  resource: "all",
  order: "time",
};

/** 把筛选条件拼成接口查询串，缺省项按站点默认值补齐。 */
export function buildCatalogQuery(
  selection: CatalogQuery,
  page: number,
  size = CATALOG_PAGE_SIZE,
): string {
  const params = new URLSearchParams();
  for (const key of CATALOG_KEYS) {
    params.set(key, selection[key] ?? CATALOG_DEFAULTS[key]);
  }
  params.set("page", String(page));
  params.set("size", String(size));
  return params.toString();
}

export function fetchCatalog(
  site: SiteInfo,
  selection: CatalogQuery,
  page: number,
  size = CATALOG_PAGE_SIZE,
): Promise<PagedVideos<CatalogAnime>> {
  return getJson<PagedVideos<CatalogAnime>>(
    site,
    "/catalog",
    buildCatalogQuery(selection, page, size),
  );
}

/** 搜索接口把真正的数据放在 `data` 里，并带有 `totalPage`。 */
export async function fetchSearch(
  site: SiteInfo,
  keyword: string,
  page: number,
): Promise<SearchData> {
  const response = await getJson<RespModel<SearchData>>(
    site,
    "/search",
    `query=${encodeURIComponent(keyword)}&page=${page}`,
  );
  if (response.code !== 200) {
    const message = response.message || "搜索失败";
    logWarn("搜索接口返回失败", { code: response.code, page });
    throw new SourceError("NETWORK", message);
  }
  return response.data ?? {};
}

/** 排行榜，按年份查询，返回周榜/月榜/总榜三档。 */
export function fetchRank(site: SiteInfo, year: string): Promise<YearRank> {
  return getJson<YearRank>(site, "/rank", `year=${encodeURIComponent(year)}`);
}

/** 详情。作品 ID 就是站点自增 ID（AID）。 */
export async function fetchDetail(
  site: SiteInfo,
  aid: string,
): Promise<DetailPage> {
  if (!/^\d+$/.test(aid)) {
    logWarn("不支持的作品 ID", { id: safeUrl(aid) });
    throw new SourceError("NOT_FOUND", "不支持的作品 ID");
  }
  return getJson<DetailPage>(site, `/detail/${aid}`);
}
