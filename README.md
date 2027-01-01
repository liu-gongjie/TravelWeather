# 旅人天气 · Travel Weather

在一屏比较多个城市的当前天气和五日预报，点开卡片查看未来 24 小时的温度变化。仅支持 Android，中文界面，无广告，无需注册。

Compare five-day forecasts across cities and tap a card for the next 24 hours. Android only, with a Chinese interface.

**[下载已发布的 APK](https://github.com/liu-gongjie/TravelWeather/releases/latest)** · [0.20 更新说明](docs/RELEASE-0.20.md) · [设计与开发](docs/DESIGN.md)

**[旅人天气 0.20](https://github.com/liu-gongjie/TravelWeather/releases/tag/v0.20)** · Android

## 查看和管理城市

- **五日预报**　每张卡片都从该城市当地的“今天”开始，依次显示五天的天气和最高、最低温。
- **逐小时预报**　点卡片或右下角的 → 翻面，左右滑动查看曲线。曲线保留每小时的温度，每隔两小时标注一次。点 ← 返回。
- **添加与排序**　用中文或拼音搜索，可手动添加 1 至 15 个城市。长按五日卡片上下拖动，点 × 删除。自动定位卡固定在首位，另计一张。
- **主题与版本**　左上角切换浅色或深色，页底“关于/about”显示版本、作者和数据来源。

## 天气何时更新

打开应用、点右上角刷新或在页面顶部下拉松手，都会重新定位并更新所有城市的当前天气和五日预报。箭头停止旋转表示本轮刷新结束。

应用在前台每 5 分钟检查一次，回到前台时也会检查。只要有城市超过 2 小时未更新，应用就会按已有坐标更新全部城市，同时更新已翻开的逐小时卡片。后台不启动自动刷新。

页底“天气更新时间”显示最近一次成功获取城市天气的时间。部分城市更新失败时会有提示。

## 数据与隐私

[Open-Meteo](https://open-meteo.com/) 提供天气。当前天气是模型估算值，可能与附近气象站的实测值有差异。各地区的模型选择及缺报处理见[天气适配](docs/DESIGN.md#73-天气适配)。

城市、主题、最近位置及天气缓存保存在本机。搜索优先查询[国内城市索引](CITY-DATA.md)，查不到时将搜索词发送至 Open-Meteo 地名搜索服务（GeoNames）。天气查询会向 Open-Meteo 发送坐标。地名优先由系统解析，失败且已配置备用服务时，坐标会经 HTTPS 代理发送给高德。拒绝定位仍可查看手动城市。

## 开发与维护

Android 外壳使用 Java WebView，界面使用 HTML、CSS 和原生 JavaScript。在项目根目录运行以下命令后，打开[本地预览](http://127.0.0.1:8765)。浏览器预览不包含 Android 原生定位与地址解析接口。

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory web
```

- [构建与测试](docs/DESIGN.md#9-本地构建) · [备用地址解析服务](server/README.md) · [发布检查清单](docs/RELEASE-CHECKLIST.md)
- 历史版本说明　[0.13](docs/RELEASE-0.13.md) · [0.12](docs/RELEASE-0.12.md) · [0.11](docs/RELEASE-0.11.md) · [0.1](docs/RELEASE-0.1.md)

## 作者与许可

作者为 [Leo Gorge（liu-gongjie）](AUTHORS.md)。项目采用 [MIT License](LICENSE)。第三方数据、服务和资产遵循各自条款。
