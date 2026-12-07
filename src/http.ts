import {
  type HttpRequestInit,
  type HttpResponse,
  http,
  SourceError,
} from "@plugscape/sdk";
import {
  ACCEPT_HTML,
  ACCEPT_JSON,
  ACCEPT_LANGUAGE,
  CHROME_USER_AGENT,
  REQUEST_TIMEOUT_MS,
  SEC_CH_UA,
  SEC_CH_UA_MOBILE,
  SEC_CH_UA_PLATFORM,
} from "./consts.ts";
import { errorText, logError, logWarn, safeUrl } from "./logger.ts";
import { delay } from "./util.ts";

export interface RequestOptions {
  referer?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  /** 需要保留首跳地址时使用 manual。 */
  redirect?: "follow" | "manual";
}

/**
 * 浏览器的 `Sec-Fetch-*` 三件套，取值取决于「谁在发、发到哪」：
 * 播放页是 iframe 跨站导航，站点接口是本站 XHR。
 */
interface FetchContext {
  dest: "iframe" | "empty";
  mode: "navigate" | "cors";
  site: "same-origin" | "same-site" | "cross-site";
  priority: string;
}

/** iframe 跨站打开播放页，与真实请求一致。 */
const NAVIGATE_IFRAME: FetchContext = {
  dest: "iframe",
  mode: "navigate",
  site: "cross-site",
  priority: "u=0, i",
};

/** 站点接口：`www` 页面调用 `api` 子域，属于同站 XHR。 */
const XHR_SAME_SITE: FetchContext = {
  dest: "empty",
  mode: "cors",
  site: "same-site",
  priority: "u=1, i",
};

/** 第三方接口（评分等）：跨站 XHR。 */
const XHR_CROSS_SITE: FetchContext = {
  dest: "empty",
  mode: "cors",
  site: "cross-site",
  priority: "u=1, i",
};

/** 与桌面 Chrome 一致的请求头。`Accept-Encoding` 交给宿主，避免压缩内容没被解开。 */
function browserHeaders(
  accept: string,
  context: FetchContext,
): Record<string, string> {
  return {
    "User-Agent": CHROME_USER_AGENT,
    Accept: accept,
    "Accept-Language": ACCEPT_LANGUAGE,
    "Cache-Control": "no-cache",
    Pragma: "no-cache",
    Priority: context.priority,
    "Sec-Ch-Ua": SEC_CH_UA,
    "Sec-Ch-Ua-Mobile": SEC_CH_UA_MOBILE,
    "Sec-Ch-Ua-Platform": SEC_CH_UA_PLATFORM,
    "Sec-Fetch-Dest": context.dest,
    "Sec-Fetch-Mode": context.mode,
    "Sec-Fetch-Site": context.site,
    ...(context.mode === "navigate"
      ? {
          "Sec-Fetch-Storage-Access": "active",
          // 真实浏览器只在导航请求里发这个头；XHR 里带上会被站点的 WAF 判定为异常并重置连接。
          "Upgrade-Insecure-Requests": "1",
        }
      : {}),
  };
}

/** 生成站点接口请求头：JSON 接口与页面请求共用同一套浏览器标识。 */
export function siteHeaders(
  options: RequestOptions = {},
  accept = ACCEPT_JSON,
  context: FetchContext = XHR_SAME_SITE,
): Record<string, string> {
  return {
    ...browserHeaders(accept, context),
    ...options.headers,
    ...(options.referer ? { Referer: options.referer } : {}),
  };
}

export function pageHeaders(
  options: RequestOptions = {},
): Record<string, string> {
  return siteHeaders(options, ACCEPT_HTML, NAVIGATE_IFRAME);
}

/**
 * 把 HTTP 状态映射成宿主可识别的错误类型：
 * 404 视为条目不存在，429 提示限流，其余 4xx/5xx 归为网络错误。
 */
export function statusError(status: number, url: string): SourceError {
  const log = `请求失败[status:${status}]：${safeUrl(url)}`;
  if (status === 404) return new SourceError("NOT_FOUND", log);
  if (status === 429) {
    return new SourceError("RATE_LIMITED", log, { retryAfterMs: 3_000 });
  }
  return new SourceError("NETWORK", log);
}

/** 统一发起请求，网络层异常写入宿主日志后再抛出。 */
async function execute(
  url: string,
  init: HttpRequestInit,
): Promise<HttpResponse> {
  try {
    return await http.fetch(url, init);
  } catch (error) {
    logError("网络请求失败", {
      url: safeUrl(url),
      error: errorText(error),
    });
    throw error;
  }
}

function assertStatus(response: HttpResponse, url: string): void {
  if (response.status >= 200 && response.status < 300) return;
  logWarn("请求返回异常状态", { status: response.status, url: safeUrl(url) });
  throw statusError(response.status, url);
}

/** 连接被重置或超时之类的偶发失败，重试间隔。 */
const RETRY_DELAY_MS = 400;

/** 只有连接层的偶发失败才值得重试，鉴权或参数错误重试没有意义。 */
const RETRYABLE_CODES = new Set(["NETWORK", "TIMEOUT", "UNKNOWN"]);

function isRetryable(error: unknown): boolean {
  return error instanceof SourceError ? RETRYABLE_CODES.has(error.code) : true;
}

/**
 * GET 请求的连接层重试：只对没有拿到响应的异常重试一次，与 OkHttp
 * `retryOnConnectionFailure` 的默认行为一致。HTTP 状态错误在重试包装之外抛出。
 */
async function withConnectionRetry<T>(
  url: string,
  action: () => Promise<T>,
): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (!isRetryable(error)) throw error;
    logWarn("请求连接失败，重试一次", {
      url: safeUrl(url),
      error: errorText(error),
    });
    await delay(RETRY_DELAY_MS);
    return action();
  }
}

export interface TextResult {
  text: string;
  /** 跟随重定向后的最终地址，用于解析相对接口地址和生成 Referer。 */
  finalUrl: string;
  status: number;
}

/** 请求文本页面并保留最终地址。 */
export async function requestText(
  url: string,
  options: RequestOptions = {},
): Promise<TextResult> {
  const response = await withConnectionRetry(url, () =>
    execute(url, {
      headers: pageHeaders(options),
      timeoutMs: options.timeoutMs ?? REQUEST_TIMEOUT_MS,
      redirect: options.redirect ?? "follow",
      responseType: "text",
    }),
  );
  assertStatus(response, url);
  return {
    text: response.text ?? "",
    finalUrl: response.finalUrl || url,
    status: response.status,
  };
}

/** 请求 JSON 接口。响应体不是合法 JSON 时抛出 PARSE 错误。 */
export async function requestJson<T>(
  url: string,
  options: RequestOptions = {},
): Promise<T> {
  const response = await withConnectionRetry(url, () =>
    execute(url, {
      headers: siteHeaders(options),
      timeoutMs: options.timeoutMs ?? REQUEST_TIMEOUT_MS,
      redirect: options.redirect ?? "follow",
      responseType: "text",
    }),
  );
  assertStatus(response, url);
  const body = response.text ?? "";
  try {
    return JSON.parse(body) as T;
  } catch {
    logWarn("接口返回非 JSON", {
      url: safeUrl(url),
      length: body.length,
      head: body.slice(0, 80),
    });
    throw new SourceError("PARSE", `接口返回内容无法解析：${safeUrl(url)}`);
  }
}

/** 提交 JSON 并解析响应，用于 Bangumi 评分批量查询。 */
export async function postJson<T>(
  url: string,
  payload: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const response = await execute(url, {
    method: "POST",
    headers: {
      ...siteHeaders(options, "application/json", XHR_CROSS_SITE),
      "Content-Type": "application/json; charset=UTF-8",
    },
    body: JSON.stringify(payload),
    timeoutMs: options.timeoutMs ?? REQUEST_TIMEOUT_MS,
    responseType: "text",
  });
  assertStatus(response, url);
  const body = response.text ?? "";
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new SourceError("PARSE", `接口返回内容无法解析：${safeUrl(url)}`);
  }
}
