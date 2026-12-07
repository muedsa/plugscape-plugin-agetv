/** `/v2` 接口与播放接口的数据结构。所有字段都可能缺失，使用方按需兜底。 */

export interface PosterAnime {
  AID?: number | string;
  Href?: string;
  NewTitle?: string;
  /** 封面，比例约 256x365。 */
  PicSmall?: string;
  Title?: string;
}

export interface WeekAnime {
  id?: number | string;
  /** 0 表示旧番，1 表示本季新番。 */
  isnew?: number;
  mtime?: string;
  name?: string;
  /** 例如「00:30 第10集」，作为卡片副标题。 */
  namefornew?: string;
  /** 星期，0 到 6。 */
  wd?: number;
}

export interface HomeList {
  latest?: PosterAnime[];
  recommend?: PosterAnime[];
  /** 键为星期序号（"0" 到 "6"），值为当天放送的动画。 */
  week_list?: Record<string, WeekAnime[]>;
}

export interface PagedVideos<E> {
  total?: number | string;
  totalPage?: number | string;
  videos?: E[];
}

export interface CatalogAnime {
  id?: number | string;
  name?: string;
  uptodate?: string;
  time?: number;
  status?: string;
  play_time?: string;
  type?: string;
  name_original?: string;
  name_other?: string;
  premiere?: string;
  writer?: string;
  tags?: string;
  company?: string;
  intro?: string;
  tags_arr?: string[];
  /** 封面，比例约 256x365。 */
  cover?: string;
}

export interface RespModel<E> {
  code?: number;
  message?: string | null;
  data?: E | null;
}

export interface SearchData {
  videos?: CatalogAnime[];
  total?: number | string;
  totalPage?: number | string;
  conditions?: unknown;
}

export interface RankAnime {
  NO?: number;
  AID?: number | string;
  Title?: string;
  /** 点击量，带千分位，例如 "4,155"。 */
  CCnt?: string;
}

export interface YearRank {
  total?: number;
  /** 依次为周榜、月榜、总榜。 */
  rank?: RankAnime[][];
  year?: string;
}

/** 播放线路：来源键（如 `xigua`）对应 [剧集名, 剧集密钥] 列表。 */
export type Playlists = Record<string, string[][]>;

export interface AnimeDetail {
  id?: number | string;
  name?: string;
  name_other?: string;
  name_original?: string;
  company?: string;
  type?: string;
  writer?: string;
  plot?: string;
  plot_arr?: string[];
  /** 正常是对象，历史上出现过「只有一项的数组」。 */
  playlists?: Playlists | Playlists[];
  area?: string;
  status?: string;
  uptodate?: string;
  tags?: string;
  tags_arr?: string[];
  intro?: string;
  intro_clean?: string;
  year?: number;
  season?: number;
  premiere?: string;
  cover?: string;
  resource?: string;
  series?: string;
  collect_cnt?: string;
  comment_cnt?: string;
}

export interface DetailPage {
  video?: AnimeDetail;
  series?: PosterAnime[];
  similar?: PosterAnime[];
  /** 播放来源键到中文名的映射。 */
  player_label_arr?: Record<string, string>;
  /** 需要 VIP 解析的来源键，英文逗号分隔。 */
  player_vip?: string;
  /** `vip` 与 `zj` 两个解析地址前缀。 */
  player_jx?: Record<string, string>;
}

/** 播放页脚本里的变量。 */
export interface PlayPageInfo {
  pageUrl: string;
  host: string;
  /** `meta[Content-Type]` 的 id 与 `meta[viewport]` 的 id 去掉 viewport 后拼接。 */
  metaKey: string;
  vUrl: string;
  version: string;
  time: string;
  /** 页面下发的一次性票据，请求时原样带回。 */
  ticket: string;
  /** 页面里的 `Ref`，即取页面时 Referer 的 Base64，请求体里原样带回。 */
  referer: string;
}

/** `playlists` 可能是对象，也可能是「只含一个对象的数组」。 */
export function normalizePlaylists(value: unknown): Playlists {
  if (Array.isArray(value)) {
    const first = value[0];
    return first && typeof first === "object" ? (first as Playlists) : {};
  }
  return value && typeof value === "object" ? (value as Playlists) : {};
}
