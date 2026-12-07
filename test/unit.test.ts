import assert from "node:assert/strict";
import { SourceError } from "@plugscape/sdk";
import { createMockHost } from "@plugscape/testing";
import { afterAll, describe, test } from "vitest";
import { catalogConfig } from "../src/catalog.ts";
import source from "../src/index.ts";

/*
 * 离线单测：只覆盖插件自己定义的行为（筛选配置、错误码），不访问站点。
 * 与站点数据相关的断言都放在 live.test.ts 里。
 */

const host = createMockHost({ settings: { siteHost: "www.agedm.io" } });

afterAll(() => {
  host.restore();
});

describe("插件自身行为", () => {
  test("分类配置包含九组筛选且每组都有默认项", () => {
    const config = catalogConfig();
    assert.equal(config.groups.length, 9);
    for (const group of config.groups) {
      assert.ok(group.key.length > 0);
      assert.ok(group.title.length > 0);
      assert.ok(group.options.length > 0);
      for (const option of group.options) {
        assert.ok(option.label.length > 0);
        assert.equal(typeof option.value, "string");
      }
      assert.ok(
        group.options.some((option) => option.selected === true),
        `筛选组 ${group.key} 没有默认项`,
      );
    }
  });

  test("未知渠道报 NOT_FOUND", async () => {
    await assert.rejects(
      () => host.call(source, "getChannel", ["unknown"]),
      (error: unknown) =>
        error instanceof SourceError && error.code === "NOT_FOUND",
    );
  });

  test("未知页面报 NOT_FOUND", async () => {
    await assert.rejects(
      () => host.call(source, "getPage", ["unknown"]),
      (error: unknown) =>
        error instanceof SourceError && error.code === "NOT_FOUND",
    );
  });

  test("空剧集地址报 NOT_FOUND", async () => {
    await assert.rejects(
      () => host.call(source, "resolvePlay", [{ id: "e", title: "第1集" }]),
      (error: unknown) =>
        error instanceof SourceError && error.code === "NOT_FOUND",
    );
  });
});
