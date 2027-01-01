# 备用逆地理编码代理

应用已经取得坐标、需要查询地名且系统 Geocoder 失败时，才会使用构建时配置的代理。代理不会获取手机位置，也不处理天气和城市搜索。

## 请求与数据流

客户端通过 HTTPS 发送 `GET /v1/reverse-geocode?lat=…&lon=…`。服务端校验 WGS84 坐标，调用高德[坐标转换](https://lbs.amap.com/api/webservice/guide/api/convert)和[逆地理编码](https://lbs.amap.com/api/webservice/guide/api/georegeo)，返回区县或城市名称及行政标识。天气查询仍使用原始坐标。

一次成功解析通常消耗两次高德调用。此服务是公开入口，不验证 APK 身份。随附 Nginx 配置按来源 IP 每分钟 6 次、总体每分钟 30 次限流，另有短时突发额度，超限返回 429。Python 服务限制上游并发为 4。实际部署应按配额调整。

## 部署文件

| 文件 | 用途 |
| --- | --- |
| [geocoder.py](geocoder.py) | Python 3 标准库服务，监听本机 127.0.0.1:8081 |
| [travelweather-geocoder.service](travelweather-geocoder.service) | systemd 进程管理、服务账号与环境文件 |
| [nginx-http.conf](nginx-http.conf) | 80 端口只处理 ACME 验证 |
| [nginx-ip.conf](nginx-ip.conf) | IP 证书、HTTPS 接口、限流与反向代理 |
| [nginx.conf.example](nginx.conf.example) | 使用域名时的配置模板 |
| [certbot-renew-hook.sh](certbot-renew-hook.sh) | 证书更新后检查并重载 Nginx |

1. 在服务器安装 Python 3、Nginx 和 Certbot。创建无登录权限的 `travelweather` 用户。将程序放入 `/opt/travelweather/`，由 root 所有，服务用户只读。
2. 在部署环境中单独配置上游服务。请勿提交实际配置值。
3. 将服务单元放入 `/etc/systemd/system/`，运行 `sudo systemctl daemon-reload` 和 `sudo systemctl enable --now travelweather-geocoder`。在本机检查 `http://127.0.0.1:8081/health`，另用公开测试坐标确认上游返回的地名。
4. 选用 IP 或域名配置。核对实际地址、证书路径和已有站点，先启用验证入口并取得受信任证书，再启用 HTTPS。运行 `sudo nginx -t` 成功后重载 Nginx。8081 不对公网开放。
5. 构建客户端时将 `GEOCODER_PROXY_URL` 设为 HTTPS 入口，路径为 `/v1/reverse-geocode`。不配置时仅使用系统 Geocoder。参见[客户端构建说明](../docs/DESIGN.md)。

## 隐私与运维

坐标会经过代理和高德。仓库中的代理不持久化坐标，IP 站点配置关闭访问日志。部署其他网关时也要避免记录带坐标的请求串和上游认证信息。

随附 IP 配置使用证书名 `travelweather-ip`。使用 snap 安装的 Certbot 时检查 `snap.certbot.renew.timer` 和部署钩子 `/etc/letsencrypt/renewal-hooks/deploy/travelweather-nginx`。以下命令在服务器运行。

```sh
sudo systemctl status travelweather-geocoder nginx
sudo systemctl list-timers --all | grep certbot
sudo /snap/bin/certbot renew --cert-name travelweather-ip --dry-run --run-deploy-hooks
```

若服务器公网 IP 变化，需要重新签发证书并修改 APK 配置。定期检查续期结果及实际证书有效期。

IP 证书申请参见[Let’s Encrypt 官方说明](https://letsencrypt.org/2026/03/11/shorter-certs-certbot)。
