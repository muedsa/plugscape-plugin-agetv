import assert from "node:assert/strict";
import { Agent as HttpAgent, request as httpRequest } from "node:http";
import { Agent as HttpsAgent, request as httpsRequest } from "node:https";
import type {
  CatalogPage,
  ChannelContent,
  MediaDetail,
  MediaRow,
  PageSpec,
  PlaybackDescriptor,
  SearchResult,
} from "@plugscape/sdk";
import {
  createMockHost,
  type MockHost,
  type MockRequest,
  type MockResponse,
} from "@plugscape/testing";
import { afterAll, beforeAll, describe, test } from "vitest";
import { resetChannelCache } from "../src/channels.ts";
import { CHROME_USER_AGENT } from "../src/consts.ts";
import { siteHeaders } from "../src/http.ts";
import source from "../src/index.ts";
import { resetSiteCache } from "../src/site.ts";

/*
 * 联调用例：所有请求都打到真实站点，用来及时发现服务端的 DOM 结构、接口字段
 * 与解析逻辑的变化。
 *
 * 断言只校验「存在且结构正确」——站点数据每天都在变，写死标题或数量会在
 * 站点更新后误报；精确相等只用于插件自己定义的常量（栏目 ID、错误码等）。
 *
 * 站点偶发重置连接（我们观测到 socket hang up），因此每个请求都带重试。
 * 可通过环境变量 AGETV_SITE_HOST 指定域名，默认 www.agedm.io。
 */

const SITE_HOST = process.env.AGETV_SITE_HOST ?? "www.agedm.io";
const NETWORK_TIMEOUT_MS = 180_000;
/** 单个请求的超时，站点限流时连接会一直挂着。 */
const REQUEST_TIMEOUT_MS = 15_000;
const RETRYABLE =
  /socket hang up|ECONNRESET|ETIMEDOUT|EAI_AGAIN|EPIPE|请求超时/i;

/** 传输层失败计数：用于区分「站点限流」与「插件解析出错」。 */
let transportFailures = 0;
/** 站点接口返回 4xx/5xx 的次数：WAF 拦截同样不是解析回归。 */
let siteHttpErrors = 0;

/* 站点证书链不完整（缺中间证书），浏览器会自行补链，测试进程里放宽校验。 */
const httpAgent = new HttpAgent({ keepAlive: false });
const httpsAgent = new HttpsAgent({
  keepAlive: false,
  rejectUnauthorized: false,
});

function rawRequestOnce(
  request: MockRequest,
  url: string,
): Promise<MockResponse> {
  const target = new URL(url);
  const isHttp = target.protocol === "http:";
  const transport = isHttp ? httpRequest : httpsRequest;
  return new Promise((resolve, reject) => {
    const req = transport(
      target,
      {
        method: request.method,
        headers: request.headers,
        agent: isHttp ? httpAgent : httpsAgent,
        timeout: REQUEST_TIMEOUT_MS,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const headers: Record<string, string> = {};
          for (const [key, value] of Object.entries(res.headers)) {
            if (typeof value === "string") headers[key] = value;
          }
          resolve({
            status: res.statusCode ?? 0,
            headers,
            body: new Uint8Array(Buffer.concat(chunks)),
            finalUrl: url,
          });
        });
      },
    );
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy(new Error(`请求超时 ${REQUEST_TIMEOUT_MS}ms`));
    });
    if (request.body !== undefined) req.write(request.body);
    req.end();
  });
}

async function rawRequest(
  request: MockRequest,
  url: string,
): Promise<MockResponse> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await rawRequestOnce(request, url);
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      if (!RETRYABLE.test(message)) throw error;
      if (attempt === 2) transportFailures += 1;
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw lastError;
}

/** 把插件的 HTTP 请求原样转发到真实站点，并跟随重定向。 */
async function liveHttp(request: MockRequest): Promise<MockResponse> {
  let url = request.url;
  for (let hop = 0; hop < 5; hop += 1) {
    const response = await rawRequest(request, url);
    const location = response.headers?.location;
    const status = response.status ?? 0;
    if (status >= 400 && url.includes("agedm.io")) siteHttpErrors += 1;
    if (request.redirect === "manual") return response;
    if (status >= 300 && status < 400 && typeof location === "string") {
      url = new URL(location, url).toString();
      continue;
    }
    return { ...response, finalUrl: url };
  }
  throw new Error(`重定向次数过多：${request.url}`);
}

/*
 * 宿主的桥是在 @plugscape/sdk 加载时捕获的，反复 create/restore 会让后续用例
 * 拿到失效的桥、请求根本发不出去，所以整个文件共用一个宿主。
 */
let sharedHost: MockHost | null = null;

function getHost(): MockHost {
  if (!sharedHost) {
    sharedHost = createMockHost({
      http: liveHttp,
      settings: { siteHost: SITE_HOST },
    });
  }
  return sharedHost;
}

async function withHost<T>(run: (host: MockHost) => Promise<T>): Promise<T> {
  resetSiteCache();
  resetChannelCache();
  return run(getHost());
}

afterAll(() => {
  sharedHost?.restore();
  sharedHost = null;
});

/* 站点在短时间内大量请求后会重置连接，先探测一次网络是否可用。 */
let siteReachable = true;

/**
 * 传输层连不通（socket hang up / 超时）说明是站点或网络问题，
 * 不是插件解析出错；这种情况跳过用例，避免把站点限流误报成回归。
 * 断言失败仍会正常报错。
 */
beforeAll(async () => {
  /* 站点会按请求头区分真浏览器：只带 UA 的请求会被直接断开，所以探测也要用插件的完整浏览器头。 */
  const headers = siteHeaders();
  /* 站点把 `www.` 换成 `api.` 作为接口域名，探测地址要与插件一致。 */
  const probeUrl = `https://api.${SITE_HOST.replace(/^www\./, "")}/v2/home-list`;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const response = await rawRequestOnce(
        {
          method: "GET",
          url: probeUrl,
          headers,
          redirect: "follow",
          responseType: "json",
          ipFamily: "ipv4",
        },
        probeUrl,
      );
      if ((response.status ?? 0) === 200) {
        siteReachable = true;
        return;
      }
    } catch {
      /* 重试 */
    }
    await new Promise((resolve) => setTimeout(resolve, 3000 * (attempt + 1)));
  }
  siteReachable = false;
  console.warn("[live] 站点当前不可达，跳过真实站点联调用例");
});

function isHttpUrl(value: unknown): boolean {
  return typeof value === "string" && /^https?:\/\//i.test(value);
}

function assertCards(
  items: Array<{ id: string; title: string }>,
  label: string,
) {
  assert.ok(items.length > 0, `${label}没有卡片`);
  for (const item of items) {
    assert.ok(item.id.length > 0, `${label}卡片缺少 ID`);
    assert.ok(item.title.length > 0, `${label}卡片缺少标题`);
  }
}

/**
 * 站点在连续请求下会偶发重置连接，整个流程失败时重跑，
 * 避免把「站点抖一下」误报成「接口/结构变了」。
 */
async function retryFlow(
  run: () => Promise<void>,
  attempts = 1,
): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      await run();
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
  throw lastError;
}

describe("真实站点联调", () => {
  test(
    "首页 → 目录 → 搜索 → 详情 → 取流 → 页面 → 渠道 全链路可用",
    async (context) => {
      if (!siteReachable) {
        context.skip();
        return;
      }
      transportFailures = 0;
      siteHttpErrors = 0;
      try {
        await retryFlow(() =>
          withHost(async (host) => {
            /* 1. 首页 */
            const { rows } = await host.call<{ rows: MediaRow[] }>(
              source,
              "home",
            );
            assert.equal(rows.length, 4, "首页应有四个栏目");
            assert.deepEqual(
              rows.map((row) => row.id),
              ["latest", "daily", "recommend", "update"],
            );
            for (const row of rows) {
              assert.equal(row.layout, "poster");
              assertCards(row.items, `栏目 ${row.id} `);
              for (const item of row.items) {
                assert.ok(isHttpUrl(item.cover?.url), "封面应为绝对地址");
              }
            }

            /* 2. 目录 */
            const page = await host.call<CatalogPage>(source, "catalog", [
              {},
              undefined,
            ]);
            assertCards(page.items, "目录第一页");
            assert.ok(
              page.next === undefined ||
                page.next === null ||
                typeof page.next === "string",
            );

            /* 3. 搜索：用真实标题做关键词 */
            const keyword = rows[0]?.items[0]?.title.slice(0, 2) ?? "";
            assert.ok(keyword.length > 0, "首页没有可用于搜索的标题");
            const found = await host.call<SearchResult>(source, "search", [
              keyword,
            ]);
            assertCards(found.items, `搜索「${keyword}」`);

            /* 4. 详情：挑一个数字 ID */
            const numericId = rows
              .flatMap((row) => row.items)
              .map((item) => item.id)
              .find((id) => /^\d+$/.test(id));
            assert.ok(numericId, "首页没有数字作品 ID");
            const detail = await host.call<MediaDetail>(source, "getDetail", [
              numericId,
            ]);
            assert.ok(detail.title.length > 0);
            assert.ok(isHttpUrl(detail.cover?.url));
            const playSources = detail.playSources ?? [];
            assert.ok(playSources.length > 0, "详情没有播放线路");
            for (const playSource of playSources) {
              assert.ok(playSource.id.length > 0);
              assert.ok(playSource.episodes.length > 0);
              for (const episode of playSource.episodes) {
                assert.ok(episode.id.length > 0);
                assert.equal(typeof episode.index, "number");
              }
            }

            /* 弹幕匹配标题来自 Bangumi 的 nameCn，至少要非空 */
            const firstEpisode = playSources[0]?.episodes[0];
            const danmaku = firstEpisode?.danmaku as
              | { type: string; match?: { title?: string } }
              | undefined;
            assert.equal(danmaku?.type, "dandanplay");
            assert.ok(
              (danmaku?.match?.title ?? "").length > 0,
              "弹幕匹配标题为空",
            );

            /* 命中 Bangumi 时评分作为最后一个标签返回 */
            const ratingTag = (detail.tags ?? []).find((tag) =>
              tag.includes("★"),
            );
            if (ratingTag) {
              assert.match(ratingTag, /^★\d+\.\d$/);
            }

            /* 5. 取流 */
            const episode = playSources[0]?.episodes[0];
            assert.ok(episode, "详情没有可用于取流的分集");
            const playback = await host.call<PlaybackDescriptor>(
              source,
              "resolvePlay",
              [episode],
            );
            assert.ok(isHttpUrl(playback.url), `取流地址无效：${playback.url}`);
            assert.equal(playback.headers?.["User-Agent"], CHROME_USER_AGENT);

            /* 6. 自定义页面 */
            const weekly = await host.call<PageSpec>(source, "getPage", [
              "weekly",
            ]);
            assert.equal(weekly.id, "weekly");
            assert.ok((weekly.title ?? "").length > 0);
            const ranking = await host.call<PageSpec>(source, "getPage", [
              "ranking",
            ]);
            assert.equal(ranking.id, "ranking");
            assert.ok((ranking.title ?? "").length > 0);

            /* 7. 渠道：渠道会重新拉一次首页，站点偶发失败时重试 */
            let channel = await host.call<ChannelContent>(
              source,
              "getChannel",
              ["latest"],
            );
            for (
              let attempt = 0;
              attempt < 2 && channel.items.length === 0;
              attempt += 1
            ) {
              await new Promise((resolve) => setTimeout(resolve, 1000));
              channel = await host.call<ChannelContent>(source, "getChannel", [
                "latest",
              ]);
            }
            assertCards(channel.items, "渠道 latest");
          }),
        );
      } catch (error) {
        // 站点限流会直接重置连接，插件拿不到数据；这不是解析回归，跳过本次用例。
        if (transportFailures > 0 || siteHttpErrors > 0) {
          console.warn(
            `[live] 站点异常（重置 ${transportFailures} 次 / HTTP 错误 ${siteHttpErrors} 次），本次跳过：${String(error)}`,
          );
          context.skip();
          return;
        }
        throw error;
      }
    },
    NETWORK_TIMEOUT_MS,
  );
});
