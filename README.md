# plugscape-plugin-agetv

AGE 动漫（agedm）的 [Plugscape](https://github.com/muedsa/plugscape) 媒体源插件，移植自 TvBox 插件 [AgeTvPlugin](https://github.com/muedsa/AgeTvPlugin)。

## 功能

- **插件首页**：最近更新、每日推荐、推荐列表、更新列表四个海报栏目，自动补 Bangumi 评分角标。
- **自定义页面**：每周放送（按周一至周日分组，显示最近一集的时间与集数）与排行榜（周榜、月榜、总榜，显示名次与点击量）各自独立成页，从插件浏览页进入。
- **分类目录**：地区、版本、首字母、年份、季度、状态、类型、资源、排序九组筛选，按站点 `page`/`size` 翻页；年份随当前时间生成，不再写死到某一年。
- **搜索**：`/v2/search`，参与 Plugscape 聚合搜索，读取 `totalPage` 判断是否还有下一页。
- **详情**：标题、地区/类型/编剧/制作信息、简介、标签、封面与背景图、全部播放线路与分集、相关动画与相关推荐（推荐同样补评分）。详情页会把主标题、原版名称与全部别名一起送去 Bangumi 匹配，命中后在状态文字后面补上评分。
- **弹幕**：按作品名与集数匹配弹弹play（`anime` 库）；Bangumi 命中时优先用接口返回的 `subject.nameCn` 作为匹配标题，比站点标题更规范。
- **取流**：解析播放页脚本变量，只处理直链线路（HLS/MP4）；依赖云解析接口的 VIP 线路会被过滤，不再展示。
- **站点域名**：完全由设置项 `siteHost` 决定，默认 `www.agedm.io`，不做域名探测；接口与 H5 地址按 `www → api / m` 推导，设置被清空或无法识别时回退默认域名。站点更换域名时，改设置即可。
- **App 首页渠道**：提供「最近更新 / 每日推荐 / 推荐列表 / 更新列表」四个可订阅渠道（`latest` / `daily` / `recommend` / `update`），对应插件首页的四个海报栏目；每周放送与排行榜在自定义页面里，不占用首页渠道。
- **网络重试**：GET 请求的连接层偶发失败（连接重置、超时）自动重试一次，与 TvBox 插件里 OkHttp `retryOnConnectionFailure` 的默认行为一致；HTTP 状态错误不重试。
- **诊断日志**：初始化、首页、目录、搜索、详情、取流都会写入宿主日志；URL 只记录 origin 与 path，查询串（剧集密钥等）不会进入日志。

## 开发

需要 pnpm 12.25.1 与 Node.js 24+。

```sh
pnpm install
pnpm run typecheck
pnpm test
pnpm run lint:check   # biome 检查
pnpm run build        # 生成 dist/main.js
pnpm run package      # 生成 dist/plugscape-plugin-agetv-1.0.0.zip
```

`@plugscape/sdk` 与 `@plugscape/testing` 来自 GitHub Packages，首次安装需要具有 `read:packages` 权限的 `NODE_AUTH_TOKEN`。项目 `.npmrc` 只声明了 `@muedsa` 的 registry；pnpm 会忽略仓库级的 token 配置，请把 `//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}` 放进用户级 `.npmrc`，或通过环境变量提供令牌。

构建使用 esbuild 打包为单文件 ESM，只保留 `@plugscape/sdk` 为外部依赖；插件 ZIP 由 `archiver` 生成标准压缩包：

- 播放页用正则读取脚本变量与 `meta` 标记，不依赖 HTML 解析库；
- MD5、AES 交给宿主的 `crypto`（`digest` / `encrypt` / `decrypt`）；

### 目录结构

| 文件                | 说明                                                     |
| ------------------- | -------------------------------------------------------- |
| `src/site.ts`       | 按设置项 `siteHost` 推导主站、接口与 H5 地址             |
| `src/api.ts`        | `/v2` 接口封装                                           |
| `src/bgm.ts`        | Bangumi 评分与规范中文名批量查询                         |
| `src/home.ts`       | 首页四个海报栏目                                         |
| `src/pages.ts`      | 自定义页面：每周放送与排行榜                             |
| `src/catalog.ts`    | 筛选配置与目录分页                                       |
| `src/search.ts`     | 搜索                                                     |
| `src/detail.ts`     | 详情与播放线路                                           |
| `src/play.ts`       | 取流：播放页解析与直链提取                               |
| `src/crypto.ts`     | UTF-8 / Hex / Base64URL / MD5 / AES-128-CBC             |

### 测试

测试使用 [vitest](https://vitest.dev)，全部跑在 Node 环境，宿主由 `@plugscape/testing` 的 `createMockHost` 提供：

```sh
pnpm test          # 全部用例
pnpm test:watch    # 监听模式
```

测试分两层：

- `test/live.test.ts`：**直接请求真实站点**，用 `createMockHost` 安装宿主桥、把插件的 HTTP 请求原样转发出去。
  一条用例串起「首页 → 目录 → 搜索 → 详情 → 取流 → 自定义页面 → 渠道」全链路，
  用来及时发现服务端的 DOM 结构、接口字段与解析逻辑变化。站点偶发重置连接，因此每个请求带重试、
  整个流程失败时会重跑（最多 3 次），避免把站点抖动误报成接口变更。
- `test/unit.test.ts`：离线用例，只覆盖插件自己定义的行为（九组筛选配置、未知渠道/页面/空地址的错误码），不访问网络。

断言约定：站点返回的数据只校验「存在且结构正确」，不写死标题、数量或具体取值——站点数据每天在变，
写死会让用例在站点正常更新后误报；精确相等只用于插件自己定义的常量（栏目 ID、错误码、请求头）。

站点证书链不完整（缺少中间证书），浏览器的证书补链逻辑在 Node 里没有，因此测试进程对 TLS 放宽校验；
这只影响测试，不影响插件产物。默认域名 `www.agedm.io`，可用环境变量 `AGETV_SITE_HOST` 覆盖。

## 协议文档

VIP 云解析线路的实现与逆向资料已移出仓库，不再随插件发布，也不再提供解析支持。

## 安装

1. 构建并打包：`pnpm run package`。
2. 在 Plugscape 打开「插件源 → 安装插件」，选择 `dist/plugscape-plugin-agetv-1.0.0.zip`。
3. 启用插件后可「进入」查看插件首页；「每周放送」「排行榜」是插件浏览页里的两个页面入口；也可以到应用首页「管理渠道」订阅「最近更新 / 每日推荐 / 推荐列表 / 更新列表」。

同一插件 ID 安装更高版本即可更新，收藏和观看记录会保留。

## 设置项

| 键              | 说明                            | 默认           |
| --------------- | ------------------------------- | -------------- |
| `showBgmRating` | 在卡片角标显示 Bangumi 评分     | `true`         |
| `siteHost`      | 站点域名（必填，不做域名探测）  | `www.agedm.io` |

## 已知限制

- **VIP 解析线路**：依赖云解析接口的线路（西瓜等）已从插件中移除并过滤，只保留直接给出 HLS/MP4 地址的线路。
- **播放地址随线路失效**：云播地址由上游 CDN 提供，个别线路失效属于站点侧问题，换一条线路即可。

## 致谢

功能与接口协议来自 [AgeTvPlugin](https://github.com/muedsa/AgeTvPlugin)（MIT License），移植为 Plugscape 插件时按宿主能力重写了网络、加密与页面模型。
