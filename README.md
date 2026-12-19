# 智慧课程平台（EduCourse）v1.0

《刑事侦查学》课程建设、资源管理、教学活动、学生学习、考核与科研工作区。改造依据为工作区中的《云南警官学院智慧课程项目_演示系统改造开发说明书_v3.2.docx》。

## 本机启动

在项目目录下使用 Node.js 20 或更高版本。

```powershell
npm ci
npm run build:local
npm start
```

浏览器打开 [http://127.0.0.1:8095](http://127.0.0.1:8095)。本机服务以 `.educourse-data` 保存课程业务数据及上传文件。构建完成后，浏览课程和播放随包媒体无需互联网。多角色联调可使用不同标签页或浏览器配置文件。教师可从「平台设置 → 一键重置」清除学习运行数据并保留课程结构、编辑配置和已上传素材。

| 账号 | 角色 | 密码 |
| --- | --- | --- |
| T-01 | 教师 | edu2026 |
| STU-01 | 学生 · 高阶拓展 | edu2026 |
| STU-02 | 学生 · 基础强化 | edu2026 |

初始考试码为 `384915`。教师在考试监控页保存白名单、生成考试码或更新发布的试卷。初始教学日历在开考窗口内。

## 局域网与文件服务

- `EDUCOURSE_HOST` 默认为 `127.0.0.1`，`EDUCOURSE_PORT` 默认为 `8095`。可指定局域网监听地址和 `EDUCOURSE_DATA_DIR`。跨设备摄像头、录音和直播使用由设备信任的 HTTPS，分别用 `EDUCOURSE_TLS_KEY`、`EDUCOURSE_TLS_CERT` 指定服务端证书。默认 WebRTC 连接使用同一局域网。
- 查重支持 TXT、DOCX、带文字层的 PDF、ZIP。旧版 DOC 使用 LibreOffice，RAR 使用具备 RAR 读取能力的 tar。可用 `EDUCOURSE_SOFFICE` 指定 LibreOffice 路径。加密或无法读出文字层的文件会返回具体原因。
- `npm run dev` 与 `npm run preview` 可单独运行网页，业务数据保存在当时使用的浏览器。共享通知、直播、磁盘素材及实际来源 IP 验证通过本机服务使用。
- 账号与课堂时钟用于本次本地交付。学校统一认证、教务、真实人脸识别和外部模型的接入状态见逐项自测。

## 更新前端

发布时将上一版的构建目录单独保留，并将 EDUCOURSE_PREVIOUS_DIST 指向该目录。容器部署时可将上一版目录只读挂载，例如将其挂载到 /previous-dist 后设置 EDUCOURSE_PREVIOUS_DIST=/previous-dist。服务优先读取当前版本，仅对缺失的 /assets/ 文件回退到上一版。请将 EDUCOURSE_DATA_DIR 保持在同一持久卷，以便更新后继续使用有效登录会话。

## 验证记录

```powershell
npm run typecheck
npm test
npm run check:copy
```

[主线操作表](docs/acceptance/主线操作表.md) · [逐项自测记录](docs/acceptance/自测记录.md) · [截图索引](docs/acceptance/截图索引.md) · [媒体实测规格](public/course-media/manifest.json)
