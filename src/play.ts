import {
  type Episode,
  type PlaybackDescriptor,
  SourceError,
  type StreamKind,
} from "@plugscape/sdk";
import { CHROME_USER_AGENT, PLAY_TIMEOUT_MS } from "./consts.ts";
import { requestText } from "./http.ts";
import { logInfo, logWarn } from "./logger.ts";
import { getSite } from "./site.ts";
import type { PlayPageInfo } from "./types.ts";

/** 播放页解析出的脚本变量与 meta 标记。 */
interface ParsedPage extends PlayPageInfo {
  /** 直接可用的地址（页面上就是 m3u8/mp4）。 */
  directUrl: string;
}

const META_TAG = /<meta\b[^>]*>/gi;
const META_ATTR = /([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** 读取页面所有 meta 的 id，按 `http-equiv` 或 `name` 建立索引。 */
function readMetaIds(html: string): Map<string, string> {
  const ids = new Map<string, string>();
  for (const tag of html.match(META_TAG) ?? []) {
    const attrs = new Map<string, string>();
    META_ATTR.lastIndex = 0;
    let match = META_ATTR.exec(tag);
    while (match) {
      const name = (match[1] ?? "").toLowerCase();
      const value = match[2] ?? match[3] ?? "";
      if (name) attrs.set(name, value);
      match = META_ATTR.exec(tag);
    }
    const id = attrs.get("id");
    if (!id) continue;
    const key = attrs.get("http-equiv") ?? attrs.get("name");
    if (key) ids.set(key.toLowerCase(), id);
  }
  return ids;
}

/** 读取 `var Name = "value";` 形式的脚本变量。 */
export function readJsString(content: string, name: string): string {
  const pattern = new RegExp(
    `var\\s+${name}\\s*=\\s*['"]([^'"]*)['"]\\s*;?`,
    "i",
  );
  return pattern.exec(content)?.[1] ?? "";
}

/** 解析播放页：脚本变量、meta 标记与最终地址。 */
export function parsePlayPage(pageUrl: string, html: string): ParsedPage {
  const ids = readMetaIds(html);
  const metaKey1 = ids.get("content-type") ?? "";
  const metaKey2 = (ids.get("viewport") ?? "").replace("viewport", "");
  const host = (() => {
    try {
      return new URL(pageUrl).hostname;
    } catch {
      return "";
    }
  })();
  const vUrl = readJsString(html, "Vurl");
  return {
    pageUrl,
    host,
    metaKey: `${metaKey1}${metaKey2}`,
    vUrl,
    version: readJsString(html, "Version"),
    time: readJsString(html, "Time"),
    ticket: readJsString(html, "Ticket"),
    referer: readJsString(html, "Ref"),
    directUrl: /^https?:\/\//i.test(vUrl) ? vUrl : "",
  };
}

function pathnameOf(value: string): string {
  try {
    return new URL(value).pathname;
  } catch {
    return value.split(/[?#]/)[0] ?? value;
  }
}

function kindOf(value: string, hint?: string): StreamKind {
  const type = (hint ?? "").toLowerCase();
  if (type === "hls" || type === "m3u8") return "hls";
  if (type === "mp4") return "mp4";
  const path = pathnameOf(value).toLowerCase();
  if (path.endsWith(".m3u8")) return "hls";
  if (path.endsWith(".mp4")) return "mp4";
  if (path.endsWith(".flv")) return "flv";
  if (path.endsWith(".mpd")) return "dash";
  return "other";
}

/**
 * 播放流只带浏览器 UA：播放页自身声明 `referrer = no-referrer`，
 * 实测各 CDN 在无 Referer 时也能正常返回播放列表。
 */
function streamHeaders(): Record<string, string> {
  return { "User-Agent": CHROME_USER_AGENT };
}

/** 站点根地址：保留播放页的协议、主机与非默认端口。 */
export function playOrigin(pageUrl: string): string {
  let url: URL;
  try {
    url = new URL(pageUrl);
  } catch {
    throw new SourceError("PARSE", "播放页地址无效");
  }
  return url.origin;
}

export async function resolvePlay(
  episode: Episode,
): Promise<PlaybackDescriptor> {
  const started = Date.now();
  const playUrl = episode.extras?.playUrl?.trim() ?? "";
  if (!playUrl) {
    logWarn("剧集缺少播放地址", { id: episode.id });
    throw new SourceError("NOT_FOUND", "该剧集缺少播放地址");
  }

  const site = getSite();
  const { text, finalUrl } = await requestText(playUrl, {
    referer: site.mobileUrl,
    timeoutMs: PLAY_TIMEOUT_MS,
  });

  const info = parsePlayPage(finalUrl || playUrl, text);

  if (info.directUrl) {
    const kind = kindOf(info.directUrl);
    logInfo("播放地址解析完成", {
      source: "direct",
      kind,
      ms: Date.now() - started,
    });
    return { url: info.directUrl, kind, headers: streamHeaders() };
  }

  logWarn("播放页缺少直链地址", {
    host: info.host,
    hasVersion: info.version.length > 0,
  });
  throw new SourceError("PARSE", "该线路暂不支持云解析，请切换到其他线路");
}
