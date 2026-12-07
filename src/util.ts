/** 与宿主和站点交互时共用的小工具。 */

export function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/** 把相对地址补全为绝对地址，供宿主直接加载图片。 */
export function absolutizeUrl(value: string, base: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  try {
    return new URL(trimmed, `${base}/`).href;
  } catch {
    return trimmed;
  }
}

/**
 * 接口里的总数有时是数字、有时是字符串（`/v2/update` 返回 `"total":"5666"`），
 * 统一按宽松方式解析，无法识别时返回 null。
 */
export function toCount(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const parsed = Number(value.replace(/,/g, "").trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** 去空白并把连续空白压成一个空格。 */
export function cleanText(value: unknown): string {
  return typeof value === "string"
    ? value.replace(/[\s\u00a0]+/g, " ").trim()
    : "";
}

/** 只保留数字，用于把「第 09 集」这类标题转成集数。 */
export function episodeNumber(value: string): number | null {
  const match = /\d+/.exec(value);
  if (!match) return null;
  const number = Number(match[0]);
  return Number.isInteger(number) && number > 0 ? number : null;
}

/** 把主机名里的 `www.` 换成另一前缀，例如 `m.` 或 `api.`。 */
export function hostWithPrefix(host: string, prefix: string): string {
  const bare = host.replace(/^(www|m|api|wap)\./i, "");
  return `${prefix}.${bare}`;
}

/** 只保留合法的站点域名，过滤探测到的错误内容。 */
export function normalizeHost(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      return new URL(trimmed).host.toLowerCase();
    }
  } catch {
    return "";
  }
  const bare = trimmed.replace(/^\/\//, "").replace(/\/.*$/, "").toLowerCase();
  return /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/i.test(bare) ? bare : "";
}

/**
 * 与 Java `URLDecoder.decode(value, "UTF-8")` 一致：先把 `+` 还原成空格，
 * 再做百分号解码。解码失败时返回原值。
 */
export function decodeFormComponent(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
}

/** 站点年份筛选：从今年往前 25 年，最后一项是「2000以前」。 */
export function catalogYears(now = new Date()): string[] {
  const current = now.getFullYear();
  const years: string[] = [];
  for (let year = current; year >= 2001; year -= 1) {
    years.push(String(year));
  }
  return years;
}
