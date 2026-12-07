import type { CatalogConfig, CatalogGroup, CatalogPage } from "@plugscape/sdk";
import { fetchCatalog } from "./api.ts";
import { queryRatings } from "./bgm.ts";
import { CATALOG_PAGE_SIZE } from "./consts.ts";
import { logInfo, logWarn } from "./logger.ts";
import { catalogCards } from "./media.ts";
import { getSite } from "./site.ts";
import { catalogYears, toCount } from "./util.ts";

interface OptionDef {
  label: string;
  value: string;
  selected?: boolean;
}

function group(
  key: string,
  title: string,
  options: readonly OptionDef[],
): CatalogGroup {
  return { key, title, required: true, options: [...options] };
}

const REGIONS: readonly OptionDef[] = [
  { label: "全部", value: "all", selected: true },
  { label: "日本", value: "日本" },
  { label: "中国", value: "中国" },
  { label: "欧美", value: "欧美" },
];

const GENRES: readonly OptionDef[] = [
  { label: "全部", value: "all", selected: true },
  { label: "TV", value: "TV" },
  { label: "剧场版", value: "剧场版" },
  { label: "OVA", value: "OVA" },
];

const LETTERS: readonly OptionDef[] = [
  { label: "全部", value: "all", selected: true },
  ...Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ", (letter) => ({
    label: letter,
    value: letter,
  })),
];

const SEASONS: readonly OptionDef[] = [
  { label: "全部", value: "all", selected: true },
  { label: "1月", value: "1" },
  { label: "4月", value: "4" },
  { label: "7月", value: "7" },
  { label: "10月", value: "10" },
];

const STATUSES: readonly OptionDef[] = [
  { label: "全部", value: "all", selected: true },
  { label: "连载", value: "连载" },
  { label: "完结", value: "完结" },
  { label: "未播放", value: "未播放" },
];

/** 剧集类型，顺序来自 TvBox 插件的 AgeCatalogOptions。 */
const LABELS: readonly OptionDef[] = [
  { label: "全部", value: "all", selected: true },
  ...[
    "搞笑",
    "运动",
    "励志",
    "热血",
    "战斗",
    "竞技",
    "校园",
    "青春",
    "爱情",
    "恋爱",
    "冒险",
    "后宫",
    "百合",
    "治愈",
    "萝莉",
    "魔法",
    "悬疑",
    "推理",
    "奇幻",
    "科幻",
    "游戏",
    "神魔",
    "恐怖",
    "血腥",
    "机战",
    "战争",
    "犯罪",
    "历史",
    "社会",
    "职场",
    "剧情",
    "伪娘",
    "耽美",
    "童年",
    "教育",
    "亲子",
    "真人",
    "歌舞",
    "肉番",
    "美少女",
    "轻小说",
    "吸血鬼",
    "女性向",
    "泡面番",
    "欢乐向",
  ].map((label) => ({ label, value: label })),
];

const RESOURCES: readonly OptionDef[] = [
  { label: "全部", value: "all", selected: true },
  { label: "BDRIP", value: "BDRIP" },
  { label: "AGERIP", value: "AGERIP" },
];

const ORDERS: readonly OptionDef[] = [
  { label: "更新时间", value: "time", selected: true },
  { label: "名称", value: "name" },
  { label: "点击量", value: "hits" },
];

/** 年份按当前时间生成，避免像 TvBox 插件那样写死到 2024。 */
function yearOptions(): OptionDef[] {
  return [
    { label: "全部", value: "all", selected: true },
    ...catalogYears().map((year) => ({ label: year, value: year })),
    { label: "2000以前", value: "2000" },
  ];
}

const GROUPS: ReadonlyArray<{ key: string; options: () => OptionDef[] }> = [
  { key: "region", options: () => [...REGIONS] },
  { key: "genre", options: () => [...GENRES] },
  { key: "letter", options: () => [...LETTERS] },
  { key: "year", options: yearOptions },
  { key: "season", options: () => [...SEASONS] },
  { key: "status", options: () => [...STATUSES] },
  { key: "label", options: () => [...LABELS] },
  { key: "resource", options: () => [...RESOURCES] },
  { key: "order", options: () => [...ORDERS] },
];

const GROUP_TITLES: Record<string, string> = {
  region: "地区",
  genre: "版本",
  letter: "首字母",
  year: "年份",
  season: "季度",
  status: "状态",
  label: "类型",
  resource: "资源",
  order: "排序",
};

export function catalogConfig(): CatalogConfig {
  return {
    groups: GROUPS.map(({ key, options }) =>
      group(key, GROUP_TITLES[key] ?? key, options()),
    ),
  };
}

/** 只接受选项里声明过的值，其他值一律回到默认项，避免把脏参数发给站点。 */
function normalizeSelection(
  selection: Record<string, string[]> | undefined,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const { key, options } of GROUPS) {
    const options_ = options();
    const fallback = options_.find((option) => option.selected)?.value ?? "all";
    const raw = selection?.[key]?.[0];
    result[key] =
      raw && options_.some((option) => option.value === raw) ? raw : fallback;
  }
  return result;
}

function parseCursor(cursor: string | undefined): number {
  const page = Number(cursor ?? "1");
  return Number.isInteger(page) && page > 0 ? page : 1;
}

/**
 * 目录：站点按 `page`/`size` 翻页，筛选参数与 TvBox 插件一致。
 * 返回的 `next` 是下一页页码，用 `page * size < total` 判断是否还有数据。
 */
export async function catalog(
  selection: Record<string, string[]>,
  cursor?: string,
): Promise<CatalogPage> {
  const started = Date.now();
  const site = getSite();
  const query = normalizeSelection(selection);
  const page = parseCursor(cursor);

  const response = await fetchCatalog(site, query, page, CATALOG_PAGE_SIZE);
  const videos = Array.isArray(response.videos) ? response.videos : [];
  const total = toCount(response.total);

  const ratings = await queryRatings(
    videos
      .map((item) => ({
        id: typeof item.id === "number" ? String(item.id) : "",
        title: item.name ?? "",
      }))
      .filter((item) => item.id !== "" && item.title !== ""),
  );

  const items = catalogCards(videos, ratings, site);
  const hasNext =
    items.length > 0 &&
    (total === null
      ? videos.length >= CATALOG_PAGE_SIZE
      : page * CATALOG_PAGE_SIZE < total);

  if (videos.length === 0) {
    logWarn("目录返回空页", { page, query: JSON.stringify(query) });
  }
  logInfo("目录加载完成", {
    page,
    order: query.order,
    filters:
      Object.entries(query)
        .filter(([key, value]) => key !== "order" && value !== "all")
        .map(([key, value]) => `${key}:${value}`)
        .join(",") || "none",
    items: items.length,
    total,
    next: hasNext ? page + 1 : null,
    ms: Date.now() - started,
  });

  return {
    items,
    next: hasNext ? String(page + 1) : null,
  };
}
