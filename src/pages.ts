import { type PageBlock, type PageSpec, SourceError } from "@plugscape/sdk";
import { fetchHomeList, fetchRank } from "./api.ts";
import { queryRatings } from "./bgm.ts";
import {
  PAGE_RANKING,
  PAGE_WEEKLY,
  RANK_NAMES,
  WEEK_NAMES,
  WIDE_ASPECT,
} from "./consts.ts";
import { logInfo } from "./logger.ts";
import { rankCards, weekCards } from "./media.ts";
import { getSite } from "./site.ts";
import type { HomeList, WeekAnime } from "./types.ts";

/** 没有数据时给页面显示一句说明，而不是空白页。 */
function emptyBlock(text: string): PageBlock[] {
  return [{ type: "text", text }];
}

/** 每周放送的星期序号与列表，接口用 "0"（周一）到 "6"（周日）作为键。 */
function weekListOf(home: HomeList, weekday: number): WeekAnime[] {
  const list = home.week_list?.[String(weekday)];
  return Array.isArray(list) ? list : [];
}

function buildWeekBlocks(
  home: HomeList,
  ratings: ReadonlyMap<string, number>,
): PageBlock[] {
  const blocks: PageBlock[] = [];
  for (let weekday = 0; weekday < WEEK_NAMES.length; weekday += 1) {
    const items = weekCards(weekListOf(home, weekday), ratings);
    if (items.length === 0) continue;
    blocks.push({
      type: "media",
      title: `每周放送 · ${WEEK_NAMES[weekday]}`,
      items,
      layout: "text",
      aspect: WIDE_ASPECT,
    });
  }
  return blocks;
}

/** 每周放送页：按星期展示本季放送表，卡片补 Bangumi 评分。 */
async function weeklyPage(): Promise<PageSpec> {
  const started = Date.now();
  const site = getSite();
  const home = await fetchHomeList(site);

  const weekLists = WEEK_NAMES.map((_, weekday) => weekListOf(home, weekday));
  const ratings = await queryRatings(
    weekLists
      .flat()
      .map((item) => ({
        id: typeof item.id === "number" ? String(item.id) : "",
        title: item.name ?? "",
      }))
      .filter((item) => item.id !== "" && item.title !== ""),
  );

  const blocks = buildWeekBlocks(home, ratings);
  logInfo("每周放送页加载完成", {
    days: blocks.length,
    items: blocks.reduce(
      (total, block) =>
        block.type === "media" ? total + block.items.length : total,
      0,
    ),
    rated: ratings.size,
    ms: Date.now() - started,
  });

  return {
    id: PAGE_WEEKLY,
    type: "screen",
    title: "每周放送",
    description: "按星期展示本季新番的放送表，卡片显示最近一集的时间与集数。",
    blocks: blocks.length > 0 ? blocks : emptyBlock("站点暂未返回放送表数据。"),
  };
}

/** 排行榜页：周榜、月榜与总榜，卡片显示名次与点击量。 */
async function rankingPage(): Promise<PageSpec> {
  const started = Date.now();
  const site = getSite();
  const year = String(new Date().getFullYear());
  const rank = await fetchRank(site, year);

  const bands = Array.isArray(rank?.rank) ? rank.rank : [];
  const blocks: PageBlock[] = [];
  bands.forEach((band, index) => {
    if (!Array.isArray(band) || band.length === 0) return;
    const items = rankCards(band);
    if (items.length === 0) return;
    blocks.push({
      type: "media",
      title: RANK_NAMES[index] ?? `排行榜 ${index + 1}`,
      items,
      layout: "text",
      aspect: WIDE_ASPECT,
    });
  });

  logInfo("排行榜页加载完成", {
    year,
    bands: blocks.length,
    items: blocks.reduce(
      (total, block) =>
        block.type === "media" ? total + block.items.length : total,
      0,
    ),
    ms: Date.now() - started,
  });

  return {
    id: PAGE_RANKING,
    type: "screen",
    title: "排行榜",
    description: `${year} 年周榜、月榜与总榜，数据来自站点排行接口。`,
    blocks: blocks.length > 0 ? blocks : emptyBlock("站点暂未返回排行榜数据。"),
  };
}

/** 插件自定义页面入口。未知页面 ID 抛出 NOT_FOUND，由宿主提示。 */
export async function getPage(pageId: string): Promise<PageSpec> {
  if (pageId === PAGE_WEEKLY) return weeklyPage();
  if (pageId === PAGE_RANKING) return rankingPage();
  throw new SourceError("NOT_FOUND", `未知页面：${pageId}`);
}
