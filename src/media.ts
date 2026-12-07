import type { MediaRow, MediaSummary } from "@plugscape/sdk";
import { withRatingBadge } from "./bgm.ts";
import { CHROME_USER_AGENT, POSTER_ASPECT, WIDE_ASPECT } from "./consts.ts";
import type { SiteInfo } from "./site.ts";
import type {
  CatalogAnime,
  PosterAnime,
  RankAnime,
  WeekAnime,
} from "./types.ts";
import { absolutizeUrl, cleanText } from "./util.ts";

/** 站点图片不需要 Referer，只带浏览器 UA，避免被 CDN 的防盗链策略拒绝。 */
const IMAGE_HEADERS: Record<string, string> = {
  "User-Agent": CHROME_USER_AGENT,
};

function cardId(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(Math.trunc(value));
  }
  if (typeof value === "string") return value.trim();
  return "";
}

function coverOf(url: string | undefined, site: SiteInfo | undefined) {
  const value = cleanText(url);
  if (!value) return undefined;
  return {
    url: site ? absolutizeUrl(value, site.siteUrl) : value,
    aspect: POSTER_ASPECT,
    headers: IMAGE_HEADERS,
  };
}

export interface CardOptions {
  /** 纯文字卡片没有封面，可以省略站点信息。 */
  site?: SiteInfo;
  subtitle?: string;
  badge?: string;
  coverUrl?: string;
}

/** 生成一张海报卡片；缺少 ID 或标题时返回 null。 */
export function posterCard(
  id: unknown,
  title: unknown,
  options: CardOptions,
): MediaSummary | null {
  const cardIdValue = cardId(id);
  const cardTitle = cleanText(title);
  if (!cardIdValue || !cardTitle) return null;
  const subtitle = cleanText(options.subtitle);
  const cover = coverOf(options.coverUrl, options.site);
  const badge = options.badge?.trim();
  return {
    id: cardIdValue,
    title: cardTitle,
    ...(subtitle ? { subtitle } : {}),
    ...(badge ? { badge } : {}),
    ...(cover ? { cover } : {}),
  };
}

/** 最近更新、每日推荐、推荐列表与更新列表都使用同一套海报字段。 */
export function posterCards(
  list: readonly PosterAnime[],
  ratings: ReadonlyMap<string, number>,
  site: SiteInfo,
): MediaSummary[] {
  const cards: MediaSummary[] = [];
  for (const item of list) {
    const card = posterCard(item.AID, item.Title, {
      site,
      subtitle: item.NewTitle,
      coverUrl: item.PicSmall,
      badge: withRatingBadge(undefined, ratings.get(cardId(item.AID))),
    });
    if (card) cards.push(card);
  }
  return cards;
}

/** 目录与搜索结果使用 `status` 作为副标题、`cover` 作为封面。 */
export function catalogCards(
  list: readonly CatalogAnime[],
  ratings: ReadonlyMap<string, number>,
  site: SiteInfo,
): MediaSummary[] {
  const cards: MediaSummary[] = [];
  for (const item of list) {
    const card = posterCard(item.id, item.name, {
      site,
      subtitle: item.status,
      coverUrl: item.cover,
      badge: withRatingBadge(undefined, ratings.get(cardId(item.id))),
    });
    if (card) cards.push(card);
  }
  return cards;
}

/** 每周放送没有封面，使用纯文字卡片，副标题是最近一集的播出时间与集数。 */
export function weekCards(
  list: readonly WeekAnime[],
  ratings: ReadonlyMap<string, number>,
): MediaSummary[] {
  const cards: MediaSummary[] = [];
  for (const item of list) {
    const card = posterCard(item.id, item.name, {
      subtitle: item.namefornew,
      badge: withRatingBadge(undefined, ratings.get(cardId(item.id))),
    });
    if (card) cards.push(card);
  }
  return cards;
}

/** 排行榜卡片显示名次与点击量。 */
export function rankCards(list: readonly RankAnime[]): MediaSummary[] {
  const cards: MediaSummary[] = [];
  for (const item of list) {
    const no = typeof item.NO === "number" ? `No:${item.NO}` : "";
    const hits = cleanText(item.CCnt) ? `🔥${cleanText(item.CCnt)}` : "";
    const subtitle = [no, hits].filter((part) => part.length > 0).join(" ");
    const card = posterCard(item.AID, item.Title, { subtitle });
    if (card) cards.push(card);
  }
  return cards;
}

/** 把评分合并进卡片角标。 */
export function applyRatings(
  items: MediaSummary[],
  ratings: ReadonlyMap<string, number>,
): MediaSummary[] {
  if (ratings.size === 0) return items;
  return items.map((item) => {
    const score = ratings.get(item.id);
    if (score === undefined) return item;
    return { ...item, badge: withRatingBadge(item.badge, score) };
  });
}

/** 给整行补充评分。 */
export function applyRowRatings(
  rows: MediaRow[],
  ratings: ReadonlyMap<string, number>,
): MediaRow[] {
  if (ratings.size === 0) return rows;
  return rows.map((row) => ({
    ...row,
    items: applyRatings(row.items, ratings),
  }));
}

/** 生成一行；没有卡片时返回 null，调用方直接跳过。 */
export function buildRow(
  id: string,
  title: string,
  items: MediaSummary[],
  layout: MediaRow["layout"],
  aspect: number,
): MediaRow | null {
  if (items.length === 0) return null;
  return { id, title, layout, aspect, items };
}

export { IMAGE_HEADERS, POSTER_ASPECT, WIDE_ASPECT };
