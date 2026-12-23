# 智慧课程平台（EduCourse）v1.0

《刑事侦查学》课程建设、资源管理、教学活动、学生学习、考核与科研工作区。改造依据为工作区中的《云南警官学院智慧课程项目_演示系统改造开发说明书_v3.2.docx》。

## 从 Codeup 部署

在装有 Git 和 Node.js 22 或更高版本的机器上执行这条命令。首次构建需要联网下载依赖。

```sh
git clone -b main https://codeup.aliyun.com/63f43e914d5c1c5f057358ae/class.git && cd class && npm ci && npm run build:local && npm start
```

打开 [http://localhost:8095](http://localhost:8095)。服务会读取随仓库拉取的 `.env.local`，内置课程素材随项目构建，课程数据默认保存在 `.educourse-data`。在 Windows PowerShell 5.1 中请分别执行各段命令。

有 Docker Compose 的环境也可以用容器启动：

```sh
git clone -b main https://codeup.aliyun.com/63f43e914d5c1c5f057358ae/class.git && cd class && docker compose up -d --build
```

Compose 会读取同一份 `.env.local`，并把课程数据保存在 Docker 卷中。升级时在同一目录执行 `git pull && docker compose up -d --build`。

从其他设备使用摄像头、麦克风时，需要通过设备信任的 HTTPS 访问。

## 本机启动

在项目目录下使用 Node.js 20.12 或更高版本。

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

## 3D 教学模型与热点

1. 教师打开「内容资源 → 3D 模型与热点」。在「公共模型」浏览 126 个内置资源，打开模型后可点击「复用到本课程」。复用副本的热点和媒体可独立编辑。
2. 点击「文生 3D」，输入知识点、物体、组成部件和教学要求。点击「图生 3D」，上传一张 10 MB 以内的 PNG、JPEG 或 WebP，按需补充说明。两种方式都会生成带有实体部件的教学示意模型，可旋转查看并下载 GLB。图生 3D 根据参考图推断空间结构，背面、内部和实际尺寸需要教师校对。可在编辑区导入 40 MB 以内的 GLB 或资源内嵌的 GLTF。
3. 点击「编辑热点和动画 → 批量识别部件」，生成贴在网格表面的热点草稿，包括名称、简介、部件图和浏览器可朗读的讲解。部件命名清晰、网格独立的模型更容易识别。选中识别出的热点可点击「生成部件视频」，录制对应部件的旋转短片。也可在模型表面手动增设热点、重新定位、排序，或上传图片、音频和视频，再点击「保存热点和动画」。
4. 点击「嵌入章节」，从本课程实际任务点选择目标和初始播放方式。学生打开已解锁的任务点，在页面内查看模型，可点击热点或切换自动轮播。教师可回到嵌入面板调整播放设置或移除嵌入。

### AI 服务配置

文生 3D、图生 3D 和门户 AI 素材共用模型网关。请在项目根目录的 `.env.local` 或服务进程环境中配置密钥，再执行 `npm start`。仅配置密钥时，使用下列默认地址和模型。

```dotenv
EDUCOURSE_MODEL_AI_URL=https://ai.mthreadstone.cn/v1
EDUCOURSE_MODEL_AI_MODEL=qwen3.8-flash
EDUCOURSE_MODEL_AI_KEY=<替换为该网关对应的密钥>
```

网关模型需要支持 OpenAI 兼容的 `/chat/completions`，图生 3D 和未知部件识别需要支持图片输入。服务端发送参考图片或带部件编号的模型预览图给所配置的网关。公共模型、手动热点和已保存的课内模型可继续离线使用。网关未配置时，上传模型仍可按网格生成基础热点。

### Windows 构建和打包

在 F 盘项目根目录执行。下面的发布包包含前端、教学模型、服务端模块和环境变量模板。目标环境在解压后的目录执行 `npm ci --omit=dev`，按需设置持久数据目录，再执行 `npm start`。

```powershell
$packageWork = Join-Path (Get-Location) '.audit\package'
New-Item -ItemType Directory -Path $packageWork -Force | Out-Null
$env:TEMP = $packageWork
$env:TMP = $packageWork
$env:npm_config_cache = Join-Path $packageWork 'npm-cache'

npm ci
npm run build:local
tar.exe -a -c -f EduCourse-release.zip dist dist-server scripts package.json package-lock.json README.md .env.example
```

需要交接源码时，可另行打包下列文件。下面两个 ZIP 命令都只打包环境变量模板。升级已有服务时保留 `EDUCOURSE_DATA_DIR` 指向的持久数据目录，包括课程模型、热点素材和嵌入关系。

```powershell
tar.exe -a -c -f EduCourse-source.zip src public scripts index.html vite.config.ts tsconfig.json tsconfig.node.json package.json package-lock.json README.md .env.example
```

部件视频封装使用 Mediabunny 1.66.8，采用 MPL-2.0 许可证。对应源码和许可证随该版本的 npm 发布包提供。 [Mediabunny 1.66.8](https://www.npmjs.com/package/mediabunny/v/1.66.8)

## 验证记录

```powershell
npm run typecheck
npm test
npm run check:copy
```

[主线操作表](docs/acceptance/主线操作表.md) · [逐项自测记录](docs/acceptance/自测记录.md) · [截图索引](docs/acceptance/截图索引.md) · [媒体实测规格](public/course-media/manifest.json)
