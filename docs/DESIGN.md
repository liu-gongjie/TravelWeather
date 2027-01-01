# 旅人天气 · Travel Weather 设计开发文档

| 项目 | 内容 |
| --- | --- |
| 更新日期 | 2027-01-02 |
| 作者 | Leo Gorge（liu-gongjie） |
| 主要贡献者 | Codex（AI 协作开发） |
| 平台 | Android，最低 API 23，目标 API 35 |
| 包名 | `com.travelweather.app` |
| APK 版本 | versionName `0.20`，versionCode `22` |
| 技术栈 | Java WebView + HTML / CSS / 原生 JavaScript ES Modules |

## 1. 产品范围

应用提供多城市天气对比、五日预报和按需加载的逐小时曲线。无需账号，城市与缓存保存在设备上。天气来自预报模型，不提供气象站实况、预警推送或后台定时服务。

## 2. 界面与交互

### 2.1 主页面

浅色主题从深蓝过渡到淡蓝，第一屏之后保持淡蓝。城市卡片与添加入口共用云白色（`#fcfdff`）。顶部两个按钮的可见直径约 27px，点击区为 40×40px。主题选择保存在本机。

| 区域 | 行为 |
| --- | --- |
| 顶部 | 左侧切换主题，右侧刷新。页面在顶部下拉至少 90px 后松手也能刷新。刷新期间箭头绕按钮中心旋转，每圈 1.7 秒。 |
| 当前位置摘要 | 优先显示区县。天气文字位于图标正下方，右侧显示温度。定位或名称解析失败时提供重试入口。 |
| 定位卡 | `#locationCard` 在排序容器之前，固定置顶。只调用 `renderCard`，不生成删除按钮或排序标记。 |
| 手动城市 | `#cards` 只渲染 `renderManualCard`。在五日预报正面点 × 删除。至少有两个手动城市时，长按约 450ms 后拖动排序，靠近屏幕边缘自动滚动。 |
| 卡片翻面 | 两类卡片都支持点击正面或 → 查看 24 小时预报，左右滑动查看曲线，点 ← 返回。翻转约 640ms，系统要求减少动态效果时直接切换。背面不启动拖动排序。 |
| 页底 | 添加城市、天气更新时间、关于/about。关于窗口居中显示名称、版本、作者和两类数据来源，可通过关闭按钮、遮罩或返回键关闭。 |

排序仅提交完整且不重复的手动城市 ID 序列。拖动过程中延后重绘，取消时恢复原顺序。定位地和手动城市同名时各保留一张卡片。

### 2.2 添加城市

默认手动城市为北京。`CITY_LIMIT` 限制手动城市数量，定位卡独立计算。搜索时支持中文输入法，组合输入结束后防抖 300ms。新搜索取消旧请求，并按请求序号忽略过期结果。

| 操作 | 处理 |
| --- | --- |
| 已有 15 个手动城市，再点“添加城市” | 不打开搜索弹窗。主页 `#toast` 复用 `.add` 样式，显示“最多显示15个城市，当前已达数量上限”，3 秒后消失。 |
| 在搜索结果中选择已添加的城市 | 弹窗保持打开。`#searchNotice` 在搜索框下方显示“城市已存在”，3 秒后消失。 |
| 选择可添加的城市 | 再次检查容量和重复项，保存列表，关闭弹窗，只为新增城市获取天气。 |
| 删除最后一个手动城市 | 保留卡片并提示“至少保留一个城市”。 |

### 2.3 图标

应用图标为蓝底白云、太阳与云内三个小定位点（上一个、下两个），前景预留自适应图标裁切空间。`web/icon.svg` 为可编辑源，`favicon.png` 为网页图标；Android 使用传统 PNG 和自适应图标资源。修改时需同步两套资源。

天气图标由 `weather.js` 动态生成内联 SVG。雨线位于云下，小雨 1 条、中雨 2 条、大雨 3 条、暴雨及以上 4 条；雷雨使用闪电，达到暴雨量级时同时显示四条雨线。

## 3. 总体架构

```mermaid
flowchart TD
    A[Android MainActivity / Java] --> B[WebView 安全同源页面]
    B --> C[app.js 状态与交互协调]
    C --> D[weather.js 数据适配与图标]
    C --> E[sortable.js 手动城市排序]
    C --> R[refresh.js 下拉刷新]
    C --> T[hourly.js 翻面与曲线]
    T --> D
    C <--> F[localStorage 城市/主题/位置/天气]
    D --> G[city-index.js]
    G --> H[china-cities.js 国内城市快照]
    D --> I[Open-Meteo 天气 API]
    D --> J[Open-Meteo Geocoding / GeoNames]
    C --> K[location.js 定位适配]
    K --> N[同源 location 接口 / NativeLocation]
    N --> O[系统融合 / 网络 / GNSS]
    K --> P[浏览器预览 Geolocation 回退]
    C --> L[同源 reverse-geocode 接口]
    L --> A
    A --> M[Android Geocoder]
    M -->|失败且已配置代理| Q[HTTPS 服务端代理]
    Q --> V[高德坐标转换与逆地理编码]
```

WebView 便于在浏览器中独立预览和测试界面。Java 层负责本地资源、权限、设备服务和生命周期。

### 3.1 文件职责

| 路径 | 职责 |
| --- | --- |
| `web/index.html` | 页面结构、弹窗、页脚及模块入口 |
| `web/app.js` | 城市状态、渲染、刷新协调、位置缓存、搜索交互、主题 |
| `web/weather.js` | HTTP 请求、天气及在线地名适配、天气描述和 SVG |
| `web/hourly.js` | 卡片翻转、逐小时数据复用及 SVG 温度曲线 |
| `web/location.js` | Android 原生定位接口及浏览器预览的高精度重试 |
| `web/city-index.js` | 本地地名标准化、候选排序、跨来源去重 |
| `web/china-cities.js` | 国内地名静态快照 |
| `web/refresh.js` | 下拉手势判断、提示和取消 |
| `web/sortable.js` | 长按、拖动占位、边缘滚动、顺序提交 |
| `web/original.css` | 从用户提供原应用保留的基础样式资产 |
| `web/style.css` | 当前版布局、主题、卡片及拖动样式，后加载覆盖基础样式 |
| `android/src/com/travelweather/app/MainActivity.java` | WebView、权限、地址解析、生命周期及返回行为 |
| `android/src/com/travelweather/app/NativeLocation.java` | 前台多提供者定位、新鲜度与精度筛选、超时、资源清理 |
| `android/src/com/travelweather/app/ReverseGeocoder.java` | 系统优先，备用请求发往 HTTPS 代理，校验返回的名称和标识 |
| `android/src/com/travelweather/app/FallbackResolver.java` | 两组有界线程与分阶段超时，隔离卡住的系统服务 |
| `android/AndroidManifest.xml` | 包名、版本、权限与入口 |
| `android/res/` | 应用图标资源 |
| `build_android.py` | 本地 SDK 工具链打包与签名 |
| `scripts/import_cities.py` | 从上游 CSV 生成索引和来源说明 |
| `tests/` | 天气规则与浏览器交互回归 |
| `android/src/com/travelweather/app/LocationFixPolicy.java` | 比较定位候选的新鲜度和精度 |
| `server/geocoder.py` | 服务端校验坐标、调用高德坐标转换与逆地理编码 |
| `scripts/build_release.py` | 本地发布构建入口 |
| `dist/` | 按版本归档 APK 与 SHA256SUMS，部分文件只保存在本地 |

## 4. Android 与网页边界

本地页面以 `https://appassets.androidplatform.net/index.html` 加载。`shouldInterceptRequest` 将该主机的请求映射至 APK 内 `assets/web`，不依赖远程网页托管。JS 与 DOM Storage 开启，文件 / Content URI 访问关闭。Manifest 禁止明文网络并关闭系统备份。

| 同源接口 | 原生处理 |
| --- | --- |
| `/location?fresh=0` 或 `fresh=1` | 获取设备坐标。只接受可信本地来源，按授权范围使用粗略或精确位置。 |
| `/reverse-geocode?lat=…&lon=…` | 校验经纬度，优先请求简体中文系统 Geocoder。不可用、无有效名称、异常或超时后，尝试已配置的 HTTPS 代理。 |

名称接口返回 `{name,key}`，失败返回 HTTP 503 和错误 JSON。系统名称按 `subLocality → subAdminArea → locality` 选取，标识包含上级行政区。高德优先返回区县，其次为城市，直辖市必要时使用省级名称。高德标识优先使用 `amap/行政区代码`。不同来源的标识分别处理，不凭显示名称合并位置。坐标转换只在[备用代理](../server/README.md)内进行，天气查询和本地缓存始终使用 WGS84。

## 5. 状态与本地存储

| 存储键 | 内容 |
| --- | --- |
| `travelweather-v1-cities` | 已添加城市数组，数组顺序即显示顺序 |
| `travelweather-v1-cache` | 按 city.id 保存最近成功天气 |
| `travelweather-last-location` | 最后定位区县、行政区标识、最新天气坐标及名称确认锚点 |
| `travelweather-theme` | `light` / `dark` |

城市模型主要字段为 `{id,name,lat,lon,region}`；定位城市增加 `regionKey`、名称锚点 `anchorLat` / `anchorLon`（旧记录回退使用 lat / lon），本地索引对象可附带拼音、省、市和国家。ID 使用 `qw:` 或 `located:` 前缀区分本地索引与定位，在线结果使用原地名 ID。

天气对象为 `{now,today,timezone,days,updated}`。`now` 保存服务返回的当前时刻模型值。`days` 含五个当地日期，完整日包含 `date,code,max,min,rainMm`，备用数据另带 `model`，缺报日保留 `{date,missing:true}`。逐小时数据和曲线滚动位置仅保存在内存。

“天气更新时间”取所有展示城市中最大的成功请求时间戳 `updated`，按手机时间显示。部分城市请求失败时追加提示。单日缺报与整城请求失败分开处理。逐小时预报不改变该时间。

## 6. 定位与刷新

### 6.1 刷新时机

`MainActivity` 通过 `onPause` 和 `onResume` 告知网页前后台状态。`checkWeather()` 在前台每 5 分钟检查一次，恢复可见或收到 `travelweather-resume` 时也会检查。页面隐藏、Activity 暂停、正在刷新或定位时跳过检查。检查本身只读取本地状态。

| 触发条件 | 当前天气与五日预报 | 重新定位 | 逐小时预报 |
| --- | --- | --- | --- |
| 首次前台加载、点刷新、下拉刷新 | 全部手动城市和当前位置 | 是 | 不预取 |
| 任一城市距上次成功更新超过 2 小时，或缺少更新时间 | 按已有坐标更新全部城市 | 否 | 同时更新已翻到背面的卡片，跳过正在请求的卡片 |
| 未触发全量更新，城市当地日期已变化 | 只补刷有时区信息且跨日的城市 | 否 | 不请求 |
| 打开卡片背面 | 不更新 | 否 | 仅在需要时请求该卡片，见[天气适配](#73-天气适配) |

- **过期判断**　逐城读取 `cache[id].updated`，严格大于两小时才算过期。页底显示的最近成功时间不参与判断。全量刷新结束后，因过期再次刷新至少间隔 5 分钟。跨日补刷每座城市每天最多自动尝试一次。
- **并发与失败**　同一城市 ID 的并发天气请求合并。页面先显示可用缓存。需要定位时，先查询上次坐标，同时获取新位置，坐标变化后可能再次请求。定位失败时继续展示原地点，天气请求失败时保留已有结果并提示。

### 6.2 获取坐标

Android 页面通过同源 `/location?fresh=0` 请求坐标，点击重新定位时使用 `fresh=1`。前端最多等待 80 秒。普通浏览器预览先尝试低精度定位 12 秒，非权限拒绝的失败可再尝试高精度定位 25 秒。

1. 优先检查系统最近坐标。普通请求接受 60 秒内的坐标，重新定位缩短至 15 秒。精确权限下精度半径上限为 3km，仅粗略权限时为 10km。
2. 无合格坐标时并行请求可用的融合、网络及 GNSS 提供者。GNSS 需精确权限，卫星系统由设备选择。Android 11 及以上同时尝试一次性请求，保留连续监听。每 2 秒复查系统缓存，5 秒后加强融合请求。
3. 主动定位最多等待 45 秒。超时可采用 5 分钟内、精度半径不超过 10km 的候选。成功、超时或离开前台后清理监听。设备系统服务、权限和信号仍会影响结果。

### 6.3 名称与天气坐标

名称复用距离相对**上次成功确认地名的锚点**计算。天气查询使用最新取得的坐标。地址解析与卫星定位相互独立，代理不能替代坐标获取。

| 条件 | 名称及位置处理 |
| --- | --- |
| 有有效地名，距离不超过 2km | 复用名称，跳过逆地理编码，更新天气坐标，锚点保持不变。边界附近可能短距离跨区仍显示原名称。 |
| 超过 2km 或缺少有效地名 | 重新解析。即使区县相同，成功后也保存新锚点。 |
| 行政区标识改变 | 取得新天气后再替换地点和卡片，清理旧定位天气及逐小时状态。 |
| 有坐标但解析失败 | 以新坐标查询天气，显示“当前位置”和重试提示。临时标识以 `coordinates:` 开头，下次仍尝试解析。 |
| 无可用位置且没有历史结果 | 显示“无法获取当前位置和天气”，手动城市仍可用。 |

系统 Geocoder 和代理分别使用独立的有界线程，等待上限分别为 8 秒和 16 秒，前端名称请求上限为 28 秒。

## 7. 城市搜索和数据源

### 7.1 国内索引

先查和风天气 LocationList 的本地快照。数据版本、校验值、导入方法和维护注意事项统一见[国内城市索引](../CITY-DATA.md)。

名称标准化移除空白、部分分隔符和行政后缀，支持中文、拼音、省市组合。排序为原名精确匹配、标准化名称 / 拼音精确匹配、前缀匹配、组合及包含匹配；同级优先城市级记录，最多返回 30 条。

### 7.2 在线回退

本地没有匹配时请求 `https://geocoding-api.open-meteo.com/v1/search`，中文会组合原名及市 / 县 / 区变体，合并去重后按名称匹配、行政层级和人口排序，最多 20 条。其地名基础来源为 GeoNames。

添加去重首先比较 ID，也比较去后缀名称及经纬度差（各小于 0.15 度）。这是跨来源兼容的启发式，边界地区仍可能出现误判。

### 7.3 天气适配

所有天气查询使用 `https://api.open-meteo.com/v1/forecast`，传入经纬度和 `timezone=auto`。城市 ID 仅用于本地状态管理。

**模型选择**　中国大陆、台湾、香港、澳门、日本、韩国及东盟十一国指定 `models=cma_grapes_global`。根据国家码、区域标识、本地索引 ID 或地区名判断。信息不足时先按默认模型查询，若返回的时区命中目标区域，再用 CMA 重查，并在内存中记住该坐标的选择。其他地区自动选模。

| 请求 | 参数与处理 |
| --- | --- |
| 当前与五日 | `current=temperature_2m,weather_code`、`forecast_days=5`、`daily=weather_code,temperature_2m_max,temperature_2m_min,rain_sum,showers_sum`。按城市当地日期对齐五列。 |
| 缺报补齐 | CMA 日预报缺少日期、天气代码、最高温或最低温时，每城每轮最多追加一次 `models=ecmwf_ifs025` 请求，范围覆盖首个至最后一个缺报日，超时 5 秒。仅替换缺报日，完整日期沿用 CMA。 |
| 逐小时 | `hourly=temperature_2m,weather_code`、`forecast_hours=24`。从当地当前整点开始，曲线使用全部温度点，每隔两小时标注一次。 |

主请求失败、当前天气无效、日期数组为空或补齐后五天全部无效时，按整城失败处理。部分日期仍缺失时显示“暂无”。备用模型只补日预报。

逐小时数据按城市 ID 和坐标区分。重新翻开时，同一小时内可复用最多 15 分钟。过期全量刷新会绕过该复用判断。请求失败或 24 个整点数据不完整时，有旧曲线则保留，无旧曲线则显示重试入口。

## 8. 天气描述与雨量规则

当前和逐小时描述按天气代码显示。五日预报以城市当地自然日统计，使用 `rain_sum + showers_sum`。任一项缺失、无效或总和为零时沿用天气代码描述。

| 每日雨量（mm） | 展示 | 雨线 |
| --- | --- | --- |
| 大于 0、小于 10 | 小雨 | 1 |
| 10 至小于 25 | 中雨 | 2 |
| 25 至小于 50 | 大雨 | 3 |
| 50 至小于 100 | 暴雨 | 4 |
| 100 至小于 250 | 大暴雨 | 4 |
| 250 及以上 | 特大暴雨 | 4 |

该规则只对常规雨及雷雨代码应用，不把雪、冻雨和晴天改成雨。雷雨日低于 50mm 保留雷雨描述，达到暴雨等级才展示相应等级并保留闪电。

## 9. 本地构建

在仓库根目录运行。构建脚本直接调用 SDK 工具和 JDK，无需 Gradle。默认使用 Android Build Tools 35.0.0 和 Platform android-34，目标 API 35 由 Manifest 声明。最低 API 23，运行时还需要支持 ES Modules 和现代浏览器 API 的 WebView。

| 配置项 | 用途 |
| --- | --- |
| `ANDROID_HOME`、`JAVA_HOME` | SDK 和 JDK 根目录。默认路径按 macOS 配置。 |
| `ANDROID_BUILD_TOOLS`、`ANDROID_PLATFORM` | 可选，覆盖构建工具版本和编译平台目录名。 |
| `GEOCODER_PROXY_URL` | 可选，仅接受不含凭据、查询串和片段的 HTTPS 地址。留空时只用系统地址解析。 |
| `ANDROID_APK_OUTPUT` | 可选，默认输出 `TravelWeather.apk`。 |

```sh
python3 build_android.py
```

构建依次复制网页资源、用 aapt 打包、javac 编译、d8 转换、zipalign 对齐，再由 apksigner 签名和验证。签名配置由本地环境提供，必需项见 [构建脚本](../build_android.py)。配置不完整时停止构建。已配置发布环境的维护者可运行 `python3 scripts/build_release.py`，输出 `TravelWeather-release.apk`。两种入口都需要显式配置备用代理地址才能启用高德。

发布时沿用原签名身份。将最终文件放入对应版本目录，按[发布检查清单](RELEASE-CHECKLIST.md)核对版本、签名和附件。0.20 对应 `dist/0.20/TravelWeather-0.20.apk` 与同目录的 `SHA256SUMS`。

## 10. 测试与验收

### 本地规则测试

使用支持 ES 模块的 Node.js、Python 3 和 JDK。Java 测试需要启用断言。

```sh
node tests/rain.mjs
node tests/city-search.mjs
node tests/location-distance.mjs
node tests/rollover.mjs
python3 tests/geocoder_proxy_test.py

src=android/src/com/travelweather/app
mkdir -p build/test-classes
javac -d build/test-classes "$src/FallbackResolver.java" "$src/LocationFixPolicy.java" \
  tests/FallbackResolverTest.java tests/LocationFixPolicyTest.java
java -ea -cp build/test-classes com.travelweather.app.FallbackResolverTest
java -ea -cp build/test-classes com.travelweather.app.LocationFixPolicyTest
```

### 浏览器交互

先按[首页](../README.md)启动本地静态服务。另开终端，准备 Chrome 和 Playwright。若模块不在测试脚本的默认位置，将 `PLAYWRIGHT_PATH` 设为 Playwright 模块绝对路径。统一设置端口后可分别运行以下用例。

```sh
export TEST_BASE_URL=http://127.0.0.1:8765
node tests/foreground.cjs
node tests/hourly.cjs
node tests/touch-sort.cjs
node tests/refresh.cjs
node tests/ui.cjs
node tests/ime.cjs
node tests/location.cjs
node tests/location-native.cjs
```

### 验收重点

| 场景 | 期望结果 |
| --- | --- |
| 手动城市与定位地相同或不同 | 定位卡始终置顶，无 ×。手动卡可排序和删除，重启后顺序保留。 |
| 午夜、跨年、异地时区 | 每个城市按当地日期列出五天，缺报只按日期补齐。完整 CMA 数据不触发备用查询。 |
| 逐小时卡片 | 首屏不请求小时数据，翻面后可横滑。检查跨日标签、曲线、重试及缓存复用。 |
| 城市上限 | 保留 15 个手动城市及定位卡，重开后数量不变。满额直接在主页提示。删除后可再添加，重复项在弹窗内提示。 |
| 前后台 | 刚好 2 小时不触发过期刷新，超过后只更新已翻开的小时曲线。后台不触发，恢复后检查，连续事件不重复发起请求。 |
| 刷新与手势 | 按钮和下拉均有旋转反馈，横滑、短拉及排序不触发全量刷新。 |
| 真机定位 | 分别验证粗略和精确权限、无权限、名称解析失败、锚点内移动、超过 2km 后同区及跨区。 |
| 网络和升级 | 离线保留已有结果，恢复网络可刷新。检查覆盖安装后的城市、主题和首次启动。 |

浏览器用例使用模拟接口。核对请求次数时需区分模型识别、缺报补齐和用户主动刷新。系统服务、权限和网络链路需要另用真机验证。

## 11. 数据流与许可

- 本地存储包含最近位置和天气。天气查询向 Open-Meteo 发送经纬度，本地地名搜索无结果时在线发送搜索词。定位名称由系统服务处理，备用路径涉及代理和高德，详见[代理文档](../server/README.md)。
- 国内城市快照见[索引来源](../CITY-DATA.md)。天气来自 [Open-Meteo](https://open-meteo.com/)，补充地名来自 [GeoNames](https://www.geonames.org/)。
- `web/original.css` 保留原应用的基础样式。项目代码与文档采用 [MIT License](../LICENSE)，第三方数据、服务及资产遵循各自条款。
