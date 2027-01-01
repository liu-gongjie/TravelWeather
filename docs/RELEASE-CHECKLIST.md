# Android 发布检查清单

每个版本使用独立的发布说明和附件目录。发布前在本地完成以下核对。

## 版本与文档

- [ ] 核对 `android/AndroidManifest.xml` 的 versionName 和 versionCode。版本代码须高于上一发布版。
- [ ] 核对 `web/index.html` 关于窗口、[首页](../README.md)、[开发文档](DESIGN.md) 和对应的 `docs/RELEASE-版本号.md`。
- [ ] 检查新增模块、测试、资源和文档是否纳入待提交文件。排除本机配置、设备日志、个人设置及临时截图。
- [ ] 按[验收重点](DESIGN.md#验收重点)运行回归测试，记录未通过或未覆盖的场景。用同一候选包验证全新安装和覆盖升级，检查已有城市、排序及主题。

## 构建与校验

使用原发布签名构建。需要备用地址解析时，在构建环境中指定 `GEOCODER_PROXY_URL`。将最终 APK 与对应的 SHA256SUMS 放在同一版本目录。以下为 macOS 示例，在项目根目录运行，版本号按实际替换。

```sh
version=0.20
apk="TravelWeather-$version.apk"
tools="$ANDROID_HOME/build-tools/${ANDROID_BUILD_TOOLS:-35.0.0}"
(
  set -e
  cd "dist/$version"
  "$tools/aapt" dump badging "$apk" | head -1
  "$tools/apksigner" verify --print-certs "$apk"
  shasum -a 256 -c SHA256SUMS
)
```

- [ ] 将签名证书 SHA-256 与上一正式包对照。文件摘要与签名证书指纹用途不同。
- [ ] 首次准备或更换候选包时，在对应的附件目录执行 `shasum -a 256 "$apk" > SHA256SUMS`，重新校验。仅修改文档无需重新签名。
- [ ] 检查 APK 内网页资源与本次源码一致，包内没有敏感配置或诊断文件。

## 发布时

- [ ] 确认标签指向已验收的提交，Release 正文使用该版本说明，附件包含 APK 与 `SHA256SUMS`。
- [ ] 先检查工作流的标签过滤条件及附件来源。仓库现有工作流绑定历史版本，新标签不会自动沿用。默认忽略的 APK 可直接作为 Release 附件上传。若工作流从仓库读取 APK，需先确认该文件已被跟踪。
- [ ] 确认发布成功后检查首页版本链接，核对下载入口、版本号、说明、附件和下载文件的校验结果。
