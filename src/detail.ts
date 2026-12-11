import {
  type Episode,
  type MediaDetail,
  type MediaRow,
  type PlaySource,
  SourceError,
} from "@plugscape/sdk";
import { fetchDetail } from "./api.ts";
import { queryBgmMatches, queryRatings, ratingSuffix } from "./bgm.ts";
import { BACKDROP_ASPECT, CHROME_USER_AGENT, POSTER_ASPECT } from "./consts.ts";
import { errorText, logError, logInfo, logWarn } from "./logger.ts";
import { buildRow, posterCards } from "./media.ts";
import { getSite } from "./site.ts";
import type { AnimeDetail, DetailPage, Playlists } from "./types.ts";
import { normalizePlaylists } from "./types.ts";
import { cleanText, episodeNumber } from "./util.ts";

const IMAGE_HEADERS: Record<string, string> = {
  "User-Agent": CHROME_USER_AGENT,
};

function splitList(value: string | undefined): string[] {
  return cleanText(value)
    .split(/[,，、;；]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/**
 * 详情页给出的多种叫法：主标题、原版名称，以及 `name_other` 里的别名。
 * Bangumi 收录的往往是其中某一个，全部提交能显著提高命中率。
 */
function aliasesOf(video: AnimeDetail, title: string): string[] {
  const names: string[] = [];
  const seen = new Set<string>([title]);
  const push = (value: string | undefined) => {
    const name = cleanText(value);
    if (!name || seen.has(name)) return;
    seen.add(name);
    names.push(name);
  };
  push(video.name_original);
  for (const alias of splitList(video.name_other)) push(alias);
  return names;
}

/** 站点用「暂缺」表示字段没有内容，这类占位值一律当作空值。 */
const PLACEHOLDER = "暂缺";

/** 弹幕匹配最多携带的别名数量，避免描述符过大。 */
const MAX_MATCH_ALIASES = 5;

/** 去掉占位值的文本清洗。 */
function fieldText(value: unknown): string {
  const text = cleanText(value);
  return text === PLACEHOLDER ? "" : text;
}

/** 站点标签；`tags_arr` 优先，缺失时退回按空白拆分 `tags`。 */
function siteTags(video: AnimeDetail): string[] {
  const list = Array.isArray(video.tags_arr) ? video.tags_arr : [];
  const tags = list
    .map((tag) => fieldText(tag))
    .filter((tag) => tag.length > 0);
  if (tags.length > 0) return tags;
  return fieldText(video.tags)
    .split(/\s+/)
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
}

/** 标签：站点标签 + 地区 / 类型 / 编剧 / 制作。 */
function tagsOf(video: AnimeDetail): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const raw of [
    ...siteTags(video),
    video.area,
    video.type,
    video.writer,
    video.company,
  ]) {
    const tag = fieldText(raw);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
  }
  return tags;
}

/** 状态行：首播时间 | 播放状态 | 原版名称 | 其他名称。 */
function statusOf(video: AnimeDetail): string {
  return [video.premiere, video.status, video.name_original, video.name_other]
    .map((item) => fieldText(item))
    .filter((item) => item.length > 0)
    .join(" | ");
}

/** 简介只保留站点正文，不再拼接其它字段。 */
function descriptionOf(video: AnimeDetail): string {
  return fieldText(video.intro_clean || video.intro);
}

/**
 * 播放地址前缀来自详情里的 `player_jx`：VIP 来源用 `vip`，其余来源用 `zj`。
 * 前缀缺失时尝试另一个，仍为空则跳过该线路。
 */
function playPrefix(
  sourceKey: string,
  vipSources: readonly string[],
  prefixes: Record<string, string>,
): string {
  const vip = cleanText(prefixes.vip);
  const zj = cleanText(prefixes.zj);
  const preferred = vipSources.includes(sourceKey) ? vip || zj : zj || vip;
  return preferred;
}

interface EpisodePair {
  name: string;
  key: string;
}

function episodePairs(list: unknown): EpisodePair[] {
  if (!Array.isArray(list)) return [];
  const pairs: EpisodePair[] = [];
  for (const item of list) {
    if (!Array.isArray(item) || item.length < 2) continue;
    const name = typeof item[0] === "string" ? item[0] : "";
    const key = typeof item[1] === "string" ? item[1].trim() : "";
    if (!key) continue;
    pairs.push({ name: cleanText(name), key });
  }
  return pairs;
}

function buildPlaySources(
  aid: string,
  matchTitle: string,
  matchAliases: string[],
  playlists: Playlists,
  page: DetailPage,
): PlaySource[] {
  const labels = page.player_label_arr ?? {};
  const prefixes = page.player_jx ?? {};
  const vipSources = splitList(page.player_vip);
  const sources: PlaySource[] = [];

  for (const [sourceKey, rawList] of Object.entries(playlists)) {
    // VIP 线路依赖云解析接口，插件不再支持，直接过滤掉。
    if (vipSources.includes(sourceKey)) {
      logWarn("跳过 VIP 线路", { sourceKey });
      continue;
    }
    const prefix = playPrefix(sourceKey, vipSources, prefixes);
    if (!prefix) {
      logWarn("播放线路缺少解析地址，跳过", { sourceKey });
      continue;
    }
    const pairs = episodePairs(rawList);
    if (pairs.length === 0) continue;

    const episodes: Episode[] = [];
    pairs.forEach((pair, index) => {
      const number = episodeNumber(pair.name) ?? index + 1;
      episodes.push({
        id: `${aid}:${sourceKey}:${index + 1}`,
        title: pair.name || `第${index + 1}集`,
        index: number,
        // 不同线路的同一集共享播放进度。
        canonicalEpisodeId: `${aid}:${number}`,
        danmaku: {
          type: "dandanplay",
          match: {
            title: matchTitle,
            episode: number,
            db: "anime",
            aliases: matchAliases,
          },
        },
        extras: { playUrl: `${prefix}${pair.key}` },
      });
    });
    if (episodes.length === 0) continue;
    sources.push({
      id: sourceKey,
      name: cleanText(labels[sourceKey]) || sourceKey,
      episodes,
    });
  }
  return sources;
}

/** 详情：作品信息、简介、标签、全部播放线路与相关推荐。作品 ID 就是站点 AID。 */
export async function getDetail(id: string): Promise<MediaDetail> {
  const started = Date.now();
  const aid = id.trim();
  const site = getSite();
  const page = await fetchDetail(site, aid);
  const video = page.video;
  if (!video) {
    logError("详情接口缺少 video", { aid });
    throw new SourceError("PARSE", "获取作品详情失败");
  }
  const title = cleanText(video.name);
  if (!title) {
    logError("详情接口缺少标题", { aid });
    throw new SourceError("PARSE", "获取作品标题失败");
  }

  // 详情页的多个别名一起提交给 Bangumi，命中后用它返回的规范中文名做弹幕匹配。
  const aliases = aliasesOf(video, title);
  const bgmMatches = await queryBgmMatches([{ id: aid, title, aliases }], {
    respectSetting: false,
  });
  const bgm = bgmMatches.get(aid);
  const matchTitle = bgm?.nameCn ?? title;
  // 弹幕匹配先试主标题，再按顺序回退别名；改用 BGM 名称后站点主标题仍保留为别名。
  const matchAliases = [...new Set([title, ...aliases, bgm?.name ?? ""])]
    .filter((name) => name.length > 0 && name !== matchTitle)
    .slice(0, MAX_MATCH_ALIASES);
  if (bgm) {
    logInfo("BGM 匹配到作品", {
      aid,
      aliases: aliases.length,
      nameCn: bgm.nameCn ?? "",
      score: bgm.score ?? 0,
    });
  }

  const playlists = normalizePlaylists(video.playlists);
  let playSources: PlaySource[] = [];
  try {
    playSources = buildPlaySources(
      aid,
      matchTitle,
      matchAliases,
      playlists,
      page,
    );
  } catch (error) {
    logWarn("解析播放线路失败", { aid, error: errorText(error) });
  }
  if (playSources.length === 0) {
    logError("详情没有可用线路", {
      aid,
      sources: Object.keys(playlists).length,
    });
    throw new SourceError("PARSE", "获取播放线路失败");
  }

  const rows: MediaRow[] = [];
  const ratingInput = [
    ...(page.series ?? []).map((item) => ({
      id: String(item.AID ?? ""),
      title: item.Title ?? "",
    })),
    ...(page.similar ?? []).map((item) => ({
      id: String(item.AID ?? ""),
      title: item.Title ?? "",
    })),
  ].filter((item) => item.id !== "" && item.title !== "");
  const ratings = await queryRatings(ratingInput);

  const seriesRow = buildRow(
    "detail-series",
    "相关动画",
    posterCards(page.series ?? [], ratings, site),
    "poster",
    POSTER_ASPECT,
  );
  if (seriesRow) rows.push(seriesRow);
  const similarRow = buildRow(
    "detail-similar",
    "相关推荐",
    posterCards(page.similar ?? [], ratings, site),
    "poster",
    POSTER_ASPECT,
  );
  if (similarRow) rows.push(similarRow);

  const coverUrl = cleanText(video.cover);
  const description = descriptionOf(video);
  const status = statusOf(video);
  const tags = tagsOf(video);
  // 详情页没有独立的评分字段，命中 Bangumi 时把评分作为最后一个标签。
  if (bgm?.score !== undefined) tags.push(ratingSuffix(bgm.score));

  const detail: MediaDetail = {
    id: aid,
    title,
    ...(coverUrl
      ? {
          cover: {
            url: coverUrl,
            aspect: POSTER_ASPECT,
            headers: IMAGE_HEADERS,
          },
          backdrop: {
            url: coverUrl,
            aspect: BACKDROP_ASPECT,
            headers: IMAGE_HEADERS,
          },
        }
      : {}),
    ...(description ? { description } : {}),
    ...(status ? { status } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    playSources,
    ...(rows.length > 0 ? { rows } : {}),
    extras: { aid },
  };

  logInfo("详情加载完成", {
    aid,
    lines: playSources.length,
    episodes: playSources.reduce(
      (total, source) => total + source.episodes.length,
      0,
    ),
    series: page.series?.length ?? 0,
    similar: page.similar?.length ?? 0,
    ms: Date.now() - started,
  });
  return detail;
}
