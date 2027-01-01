# 国内城市索引

[和风天气城市列表 CSV](https://github.com/qwd/LocationList/blob/master/China-City-List-latest.csv) · [官方说明](https://dev.qweather.com/en/docs/resource/location-list/)

抓取日期：2026-09-28

上游版本：China-City-List v202506200

记录数：3577

原 CSV SHA256：95bdaeef4f273feb03d706a066526c61b9e2aee599b1b79c1b54aafc2279b8be

[本地索引](web/china-cities.js)保存地点 ID、中文名称、英文名或拼音、省市、国家和经纬度。索引用于搜索城市，不包含天气数据，也不用于把 GPS 坐标解析为区县。天气由 Open-Meteo 提供。

新设或更名的区县可能尚未收录。

## 更新快照

在项目根目录运行以下命令。导入脚本会覆盖索引和本文件，且抓取日期为固定值。更新后请按实际下载日期核对来源、版本、条数及摘要，保留本节维护说明。

```sh
python3 scripts/import_cities.py /path/to/China-City-List-latest.csv
node tests/city-search.mjs
```

新索引随下次 APK 构建分发。搜索排序与去重规则见[设计开发文档](docs/DESIGN.md)。
