# EduCourse 智课平台演示系统 · 方案设计

> 文档性质：方案设计（design）交付物。本文描述受影响模块、主流程、关键异常、接口与数据契约、页面状态、权限、验证映射与发布/恢复路径，供开发实现、独立评审、测试验证与现场验收使用。
> 版本 v1.2：按 `review.md`（第 1 轮）REV-01～REV-03 与 N-01～N-07 返工；返工处理记录见 §17.2。
> **本文不含任何已完成的实现、测试或验收结论。** 第 13 章“验证映射”全部是待执行的验证设计，不代表已通过。

**方案要点**

1. **形态**：本地离线 Web 应用（React + Fastify + SQLite），同源 HTTPS 部署、素材全本地化，支持一键重置与降级。
2. **范围**：1 门《刑事侦查学》主课 + 1 门条件性课程壳；**15 个功能模块 = 14 项现场演示能力（FR-01～FR-12、FR-14、FR-15）+ 学情看板 1 项非演示能力（FR-13）**；68 项 AC（AC-01～AC-68）；1 教师 + 2 学生。
3. **主线**：图谱节点 → 任务点 → 资源/规则 → 学习记录/抓拍 → 成绩 → 看板/分层，链路同一 ID 可追溯；视频替换采用版本化，历史记录与成绩不变。
4. **规则**：闯关、选学、分层、组卷、互评、查重、看板全部服务端权威判定；随机结果记录种子，可复现。
5. **招标约束**：按 D-014 承接 ★12 / ▲19 / 一般技术指标 9 分 / ●现场演示 14 项 16 分（3+6+7）与“真实产品现场操作、设备自带”；按 D-017 承接 6 项合规硬约束与 11 项量化指标；逐项条款清单缺失部分标“待核对”，不虚构。
6. **待确认**：Q-01 已由 D-013 落定；Q-02～Q-12、Q-13～Q-19 仍待产品书面确认，按 D-019 执行对应 AI 建议口径并给出回退开关，但不写成“已确认”；设计层 DQ-01～DQ-17 待设计评审。
7. **本轮返工**：REV-01 重复率不可达/静默取整、REV-02 差异题口径矛盾、REV-03 未执行证据被写成 provided/specValid:true，均已按 §17.2 在文档范围内修正；未执行任何构建、ffprobe、TLS 扫描或现场演示。

## 0. 文档信息与依据

### 0.1 基本信息

| 项目 | 内容 |
|---|---|
| 文档编号 | DES-EDUCOURSE-DEMO-001 |
| 版本 | v1.2（按 review.md REV-01～REV-03、N-01～N-07 返工；需求基线仍为 requirement v1.2） |
| 上一轮版本 | v1.1，sha256 `1388ce10a388a68eac366fa0b61c01f2099a45a7c8a038a9e6b32de80b3a62d5`（本轮评审对象） |
| 日期 | 2026-12-09 |
| 状态 | 返工修订完成，待独立复评与开发实现；未验证 |
| 工作项 | issue-1796801452070125863（来源：本地；外部 ID：无） |
| 上游需求 | `requirement.md` v1.2（REQ-EDUCOURSE-DEMO-001，68 项验收 AC-01～AC-68；14 项现场演示 + 学情看板 1 项非演示；15 个功能模块） |
| 裁决台账 | `decisions.md`（D-001～D-020，唯一权威；D-019/D-020 为本轮人工补充上下文与返工指令） |
| 仓库 | github:SeanYoung-yd/class；工作分支 `feature/requirement-1-20261209-0731`；目标 `main` |
| 代码现状 | 仓库仅初始化提交 `4a95773`，`git ls-tree -r HEAD` 为空；无既有源码、无历史设计/评审 |
| 本轮反馈 | `review.md` 第 1 轮：REV-01～REV-03 阻断、N-01～N-07 建议；原文见 `decisions.md` D-020。本轮只修复失败项，不扩大范围；修改位置与自检证据见 §17.2 |
| 归档 | 本文件位于运行工作区根目录；节点约定文档目录由后续归档/合并节点处理，本节点不写入仓库子目录 |

### 0.2 本轮输入与证据边界

| 输入 | 读取结果 | 对本文的作用 |
|---|---|---|
| `requirement.md` v1.2 | 9 个场景（S-01～S-09）、15 个功能模块（14 项现场演示 + 学情看板 1 项非演示）、68 项验收（AC-01～AC-68）、27 条假设（A-01～A-27）、19 个待决问题（Q-01～Q-19，Q-01 已落定）、§9.4 新增量化指标、§11.2～11.4 指标分层/合规/服务、§14.1 暂定口径 | 设计的唯一需求基线 |
| `decisions.md` | D-001～D-020，均为原文照录；D-013 落定 Q-01；D-014 指标分层；D-015 覆盖矩阵；D-016 未纳入清单；D-017 合规与量化指标；D-018 保留 v1.1 内容；D-019 待确认问题按 AI 建议、返工按评审边界；D-020 本轮返工说明 | 与需求冲突时以裁决为准；D-019 不把 Q 项写成产品已确认；本文不新增产品裁决 |
| `clarify` 上游 | 终态 pass；交付物 v1.2、D-012～D-018；明确“无实现、无测试、Q 项待确认” | 本文不得把暂定口径写成“已确认” |
| `clarify/loop-retro.md` | 上一轮曾因 Q-01 计数冲突与 P0 口径转人工；本轮已由 D-013 落定 Q-01，其余 Q 项仍待确认 | 设计只承接已落定部分，其余标注可回退 |
| `review.md`（第 1 轮） | 已读；REV-01～REV-03 阻断、N-01～N-07 建议；结论为 rework | 本轮返工的唯一问题清单与复评范围；不引用其未执行的测试/扫描为证据 |
| 仓库 `class` | 空仓库、工作区干净 | 无源码可复用；本文按新建项目设计 |

**真实性声明**：本文中的数量、字段、路由、算法均为**设计规格**，用于指导实现与验证；不是运行结果。第 13 章的验证方法需由下游节点真实执行后才能形成证据。本轮未执行任何构建、测试、ffprobe、TLS 扫描或验收；§7.4.8/§7.4.9 的 JSON 只是字段结构示例，未取得/未执行项一律 `pending`/`false`/`null`，不得作为“已提供/已合规”的证据。

### 0.3 效力顺序与冲突处理

1. `decisions.md` 原文（已生效裁决）优先。
2. `requirement.md`（含 §14.1 暂定口径，但暂定口径不具“已确认”效力）。
3. 本文（设计细化）。
4. 下游实现与测试。

本文不削减任何 AC；若设计细化与需求文字不一致，在文中标注“设计细化/待确认”，并给出可回退开关。发现裁决与需求原文冲突时，按裁决执行并在评审中列为“裁决风险提示”，不自行选边。

### 0.4 待确认口径在本设计中的承接（Q-01～Q-19）

> 状态来源为 `requirement.md` §14 / §14.1 与 `decisions.md`。**Q-01 已由 D-013 落定**；Q-02～Q-12、Q-13～Q-19 仍为“待产品确认”。按 D-019，本文执行对应 AI 建议口径（Q-10 采用本轮 `review.md` N-07 的“保留双口径、演示默认跨套”建议），但**不表述为产品已确认**；产品书面确认前，对外材料/验收说明必须标注“暂定口径”。

| 编号 | 状态 | 设计采用的暂定口径 | 设计落点 | 可回退开关 |
|---|---|---|---|---|
| Q-01 | **已落定（D-013）** | 14 项现场演示能力（FR-01～FR-12、FR-14、FR-15）+ 学情看板 1 项非演示能力（FR-13）；共 15 个功能模块；学情看板不计入 ●16 分 | §1、§2.1、§4.1、§9.5、§13.1、§13.10 | `capabilityLabel` 为常量；若产品另定须新裁决覆盖 D-013，不得只改文案 |
| Q-02 | 待产品确认 | 建 1 门仅含章节结构的课程壳 `COURSE-CSI-SHELL`；AC-09 为条件项 | 图谱同步目标选择器 | 隐藏同步入口；课程壳可下线 |
| Q-03 | 待产品确认 | 真实交互优先、预置/缓存兜底；默认 `AI_MODE=hybrid`（8s 超时回退缓存），离线自动 `cached` | AI 适配器、来源标识 | 切换 `AI_MODE=cached`（全缓存）或 `live`（全真实） |
| Q-04 | 待产品确认 | 自制 + 已授权素材，逐项登记来源，不现场下载 | 素材包、来源登记表 | 替换素材包并重做合规核对 |
| Q-05 | 待产品确认 | 模拟识别 + 预置抓拍，页面标注“演示数据”，不采集真实生物特征 | 识别适配器、抓拍组件 | 替换为本地真实算法需另做合规审批 |
| Q-06 | 待产品确认 | 默认不提供课程管理员账号；不提供“角色切换”入口 | 角色与账号种子 | 增 1 个只读账号即可 |
| Q-07 | 待产品确认 | 本地部署 + 离线缓存为基线 | 部署脚本、服务启动顺序 | 可切换云端部署 |
| Q-08 | 待产品确认 | 按 NFR-01/NFR-02 建议值验收 | 性能预算与兼容矩阵 | 阈值集中配置 |
| Q-09 | 待产品确认 | 综合成绩 <60 为默认预警阈值（可配）；督学通知默认站内信 | 看板服务、通知服务 | 阈值/维度/渠道可配 |
| Q-10 | 待产品确认（按 D-019 执行 AI 建议） | 一次 3 套；互评三项权重合计 100%；重复率保留双口径：演示主指标为跨套两两重合率 `k/n`，套内重复率并列展示；**不写成“已确认口径”**，页面标注 Q-10 待确认；精确算法见 §8.11 | 组卷服务、互评服务、§14.7 S-07 | `repeatRateBasis` / 套数可配 |
| Q-11 | 待产品确认 | 12 个闯关任务点为 27 个任务点的子集；选学不计入完成率分母 | 任务分组映射、统计口径 | 映射表与统计开关可配 |
| Q-12 | 待产品确认 | 允许预置基线与固定主线；计时从点击登录到科研结束，不含开场/Q&A | 演示脚本、计时埋点 | 脚本与口径可改 |
| Q-13 | 待产品确认（P0） | 建立 ★12 / ▲19 / 一般 9 分的响应证据框架；**逐项条款、分值与条款号留空标“待核对”，不虚构** | §8.21、§13.9、§14.8 证据包 | 取得招标文件原件后只填表与证据，不改业务功能 |
| Q-14 | 待产品确认 | 展厅展板**目标**总数 40：4 块为导览路径展板，36 块为自由展区/主题展板；4 块路径基线不删除；实测计数不等于目标值 | DATA-26、§8.16、§9.1、§14.6 | `EXHIBITION_TOTAL_BOARDS` 可降至 4；AC-66 该项标“不适用”并说明 |
| Q-15 | 待产品确认 | 保留 3 分钟富媒体视频；新增 1 段 8:00 微课（落在 5–15 分钟区间）；两者独立上下架 | DATA-27、§8.7、§8.18 | `MICROCOURSE_ENABLED=false`；恢复仅 3 分钟基线 |
| Q-16 | 待产品确认 | ≥5 门同类课程 × 内容/资源/教学/技术四维对标清单，作为交付报告数据，不新增业务模块 | DATA-28、§14.8 | 可退化为定性说明，不参与软件验收 |
| Q-17 | 待产品确认（P0） | 演示系统提供统一认证（SSO）与教务同步适配器、接口文档与联调样例；等保以生产环境测评/整改承诺证据响应，演示系统不替代测评 | §7.3.11、§8.20、§12.4 | `SSO_MODE=mock/disabled`；教务同步任务可停用 |
| Q-18 | 待产品确认 | 培训 4 次 + 1 次工作坊、3 年售后、修改量 ≤15% 作为服务交付承诺；软件提供导出、运行手册、证据模板 | §14.8 | 若仅投标承诺，移出本次演示交付 |
| Q-19 | 待产品确认（P0） | NIS-01～NIS-08 默认**不构建、无入口、不写入验收计数**；确认纳入者另开 FR/AC、素材与时长 | §2.3、§13.10 | 特性开关预留；不得用现有模块冒充 |

### 0.5 设计层待定问题（DQ，需设计评审确认，不等同产品确认）

> `requirement.md` §13 的假设 A-01～A-27 继续有效，本文不重复罗列、不改变其状态；下表 DQ-01～DQ-17 是设计实现层新增的待定项，需设计评审确认，**不是产品确认**。DQ-11～DQ-17 为本轮（v1.2/D-013～D-018）新增。

| 编号 | 问题 | 本文默认处理 | 影响 | 关联 |
|---|---|---|---|---|
| DQ-01 | “试题重复率”按套内还是跨套计算（§14.1 字面为套内，但与“多套差异题”语义冲突） | 同时计算两个指标：套内重复率（§14.1 字面，正常抽题下为 0.0%，作为校验）+ 跨套两两重合率 `k/n`（用于体现 0/20% 差异）；演示主指标用跨套并在页面/验收说明标注“Q-10 待确认、暂定跨套”；可切换。按 D-019 采用 N-07 建议，不把跨套写成已确认口径 | 组卷结果与 AC-32 判定 | Q-10 |
| DQ-02 | 互评“教师分/学生分/互评参与”三者的确切定义 | 教师评分、生生互评均分、互评参与率（折算 0–100）三项加权；权重和必须 100% | 互评总分与 AC-35 | Q-10 |
| DQ-03 | 演示文稿“原版式”如何保证 | 构建期将 PPTX 预渲染为逐页 PNG（1600×900）+ 缩略图；运行时只读展示，不引入 Office 插件 | 版式保真与实现成本 | FR-06 |
| DQ-04 | 3D“批量识别部件”是真实几何分割还是预置映射 | 默认读取模型 `parts.json` 部件元数据模拟识别，结果可编辑，页面标注“演示识别” | AC-25 证据表述 | Q-03 |
| DQ-05 | “进入课程”抓拍的触发频次与会话语义 | 每次进入课程路由触发 1 次；同一会话 10 分钟内重复进入不重复抓拍 | 抓拍记录数量与 AC-26 | Q-05 |
| DQ-06 | 40 人班级数据与 2 个登录账号的关系 | 班级数据集独立存在；学生 A=STU-01、学生 B=STU-02，均为班级成员；STU-02 与 STU-31 为预警学生 | 看板与档案一致性 | A-09 |
| DQ-07 | 移动端展厅访问方式 | 同一局域网 HTTPS 访问（摄像头/音频需安全上下文）；展厅本身不强制摄像头 | 现场移动端演示 | Q-07 |
| DQ-08 | “一键同步在线课程内容”的同步源 | 同步平台内本课程章节/知识点/资源快照，不对接外部教务/LMS；增量按内容哈希。**与 CMP-06 的教务同步是两条独立链路**：本项是知识库内容同步，教务同步见 §8.20 | 知识库演示与 AC-19；避免与 CMP-06 混淆 | FR-05/CMP-06 |
| DQ-09 | 学术引擎检索在离线环境如何呈现 | 使用本地文献索引 + 明确“本地检索”标识；不伪造外部检索结果 | 知识星链 AC-44 | Q-03/Q-04 |
| DQ-10 | 语音对话/翻译的降级方式 | 浏览器 Web Speech API 可用则用；不可用自动转文字输入；翻译用预置逐段译文 | AC-29/AC-45 | Q-03 |
| DQ-11 | 40 块展板与 4 块导览路径的空间组织 | 单一展厅场景，划分为“导览路径 4 展区”+“自由展区 36 展板”；导览只经过 4 块路径展板，自由展区可手动到达；总数与路径数分别统计 | AC-18/AC-66；Q-14 确认后调整 | Q-14 |
| DQ-12 | 8 分钟微课与 3 分钟富媒体视频的资产关系 | 两个独立 `VideoAsset`；微课挂“微课”标签并单独校验 5–15 分钟；3 分钟视频保持章节内容演示；均走同一视频规格/字幕校验 | AC-22/AC-66 | Q-15 |
| DQ-13 | “对标≥5 门”在产品中的呈现 | 不新增业务模块；作为交付报告 `benchmark.json` + 课程门户“建设参考”只读页（可下线），避免为指标造功能 | 交付材料；不占 14 项演示 | Q-16 |
| DQ-14 | 统一身份认证与教务同步在演示环境如何“有证据” | 提供本地 Mock IdP + SSO 适配器（OIDC 授权码）与教务同步 Job/接口；演示主线仍用本地账号，接口文档、联调样例、失败回退说明进证据包 | CMP-06/AC-65 | Q-17 |
| DQ-15 | 等保二级“设计合规”如何落到本系统 | 本次只做可核查的设计与配置：TLS、最小权限、审计、数据本地化、备份恢复、口令策略；测评/备案以生产环境证据响应，不冒充已测评 | CMP-04/AC-65 | Q-17 |
| DQ-16 | AI 生成内容的“人工审核”在演示中如何可见 | 所有 AI 结果带 `ai_generated=true` 与“AI 生成”标识；进入成绩/发布前需 `review_status=approved` 且记录审核人/时间；未审核只能保存草稿 | CMP-05/AC-65 | Q-03 |
| DQ-17 | 培训/售后指标是否需要软件功能承载 | 不新增模块；提供运行手册、导出、审计与工单记录模板，指标以服务交付证据响应 | AC-68 | Q-18 |

### 0.6 术语与缩写

| 缩写 | 含义 |
|---|---|
| KP | 知识点（Knowledge Point） |
| TP | 任务点（Task Point） |
| PROJ / TASK | 项目 / 任务（岗位能力图谱后三层） |
| KB | 课程知识库 |
| RBAC | 基于角色的访问控制 |
| SSE | Server-Sent Events，服务端推送 |
| DTO | 接口数据传输对象 |
| AC | 验收项（requirement.md §12） |
| ● 现场演示 | 招标 14 项单独计 16 分（模块完整 3 + 功能完整 6 + 操作与运行 7）；真实产品现场操作 |
| 非演示能力 | 学情看板（FR-13）；保留功能与数据闭环，不计入 14 项与 ●16 分 |
| 演示真实性 | 不接受远程演示、视频、录屏、静态截图替代；设备由供方自带（D-014） |
| 微课 | 5–15 分钟独立视频资产；本设计基线 8:00，区别于 3 分钟富媒体视频（Q-15） |
| 路径展板 | 自动导览经过的 4 块展板；展厅另有 36 块自由展区展板，总 40 块（Q-14） |
| 合规证据 | CMP-01～06 与 DATA-29/30 的可核查材料；状态 provided/pending/not_applicable |
| 基线 | 演示基线数据状态，可一键恢复 |

---

## 1. 设计目标与原则

### 1.1 设计目标

1. **一条主线可走通**：以《刑事侦查学》1 门课、1 个教师、2 个学生，在 25 分钟内完成“建课 → 内容 → 教学 → 考核 → 分析 → 科研”；**14 项现场演示能力逐项可操演**，学情看板作为 1 项非演示能力保留数据闭环，不占 14 项与 ●16 分。
2. **数据可追溯**：图谱节点 → 任务点 → 资源/规则 → 学习记录 → 成绩 → 看板/分层，同一对象 ID 双向可查、数值可复算。
3. **规则真实生效**：组间闯关、选学、高阶分层由服务端判定，学生端实时呈现锁定/解锁与不同任务集。
4. **现场稳定可重复**：本地部署、素材本地化、AI/识别可降级、一次重置回到基线；演示为真实产品现场操作，不设“演示专用”假入口。
5. **交互一致**：三区布局、两层导航、统一设计令牌与页面模板，同类操作同一形式。
6. **合规可举证**：TLS、数据本地化、学习数据不用于第三方训练、等保设计/承诺、AI 生成标识与人工审核、统一认证/教务同步均有可核查证据或明确“待提供”。
7. **证据诚实**：预置数据、模拟识别、缓存 AI 结果均明确标注，不冒充真实采集或真实模型输出。

### 1.2 设计原则

| 编号 | 原则 | 落地要求 |
|---|---|---|
| P-01 | 单一数据源 | 8 种图谱形态共用一套节点/边；看板指标由记录实时复算；不维护第二套“展示数据” |
| P-02 | 服务端权威 | 权限、锁定、分层、成绩、重复率均由 API 判定；前端不得自行放行 |
| P-03 | 确定性 | 随机组卷/考试码/随机抓拍使用可记录种子的 PRNG；同基线同操作可复现 |
| P-04 | 离线优先 | 无 CDN、无外部字体、无热链；外部依赖失败不阻断主线 |
| P-05 | 诚实标注 | “演示数据”“演示识别”“缓存结果”“本地检索”四类标识在页面可见 |
| P-06 | 25 分钟预算 | 每页首屏与关键动作有性能预算；长任务可跳过/预置；支线不阻塞主线 |
| P-07 | 一个交互模型 | 新建右上、保存底部、危险操作二次确认、文字按钮优先 |
| P-08 | 可回退 | 每个待确认口径有配置开关；素材/AI/识别适配层可替换 |
| P-09 | 可验证 | 每个 AC 有明确页面落点、可观察结果与证据类型（§13） |
| P-10 | 不伪造 | 不生成假测试报告、假识别记录、假检索来源、假“已确认”文案 |
| P-11 | 计数单一来源 | “14 项现场演示 + 学情看板 1 项非演示”由同一常量与接口字段驱动，页面、评分表、交付材料不得各写一套 |
| P-12 | 合规内建 | TLS、审计、AI 标识/审核、数据用途提示作为组件与中间件内建，不做事后补丁；未取得证据的合规项显示“待提供/待测评/待联调” |
| P-13 | 指标可核对 | 每项量化指标有计数接口/页面/清单落点；不把“4 块展板”表述为“≥40 已满足”，不把“3 分钟视频”表述为“微课 5–15 分钟已满足” |

---

## 2. 设计范围

### 2.1 范围内模块（15 个 = 14 项现场演示 + 学情看板 1 项非演示）

> 仓库为空仓库，以下 15 个模块均为**新建**，无既有模块可复用或回归；因此本文的“受影响模块”即全部模块。计数口径按 D-013，**不得**表述为“15 项能力”或“十四项业务能力”。

| 模块 | 工作区 | 路由前缀 | 演示属性 | 需求覆盖判定（D-015） | 覆盖验收 |
|---|---|---|---|---|---|
| 知识图谱 | 课程设计 | `/design/graph` | ● 演示项 01 | 部分覆盖（跨课程同步缺第二门课程壳，Q-02） | AC-06～AC-11、AC-59 |
| 岗位能力图谱 | 课程设计 | `/design/competency` | ● 演示项 02 | 部分覆盖（17 种任务点类型仅演示 4 类，Q-19） | AC-12～AC-14、AC-50 |
| 任务与闯关 | 课程设计 | `/design/tasks` | ● 演示项 03 | 覆盖 | AC-15～AC-17 |
| 课程门户与虚拟展厅 | 课程设计 | `/design/portal` | ● 演示项 04 | 部分覆盖（展板 4 块 vs ≥40，Q-14） | AC-18、AC-53、AC-66 |
| 课程知识库 | 内容资源 | `/content/kb` | ● 演示项 05 | 覆盖 | AC-19～AC-21 |
| 富媒体课程制作 | 内容资源 | `/content/media` | ● 演示项 06 | 部分覆盖（3 分钟视频 vs 微课 5–15 分钟，Q-15） | AC-22、AC-66 |
| 视频任务点（虚拟剪辑） | 内容资源 | `/content/media/video` | ● 演示项 07 | 覆盖 | AC-23、AC-24 |
| 3D 模型库 | 内容资源 | `/content/models` | ● 演示项 08 | 覆盖 | AC-25 |
| 课堂与考勤 | 教学运行 | `/teaching/attendance` | ● 演示项 09 | 部分覆盖（真实人脸/合规待 Q-05） | AC-26～AC-28 |
| AI 实践空间 | 教学运行 | `/teaching/practice` | ● 演示项 10 | 覆盖（真实性待 Q-03） | AC-29、AC-30 |
| 组卷与阅卷 | 考核评价 | `/assessment` | ● 演示项 11 | 覆盖（计算口径待 Q-10） | AC-31～AC-35 |
| 作业查重 | 考核评价 | `/assessment/dedup` | ● 演示项 12 | 部分覆盖（真实库/版权待 Q-03/Q-04） | AC-36 |
| 学情看板 | 学习分析 | `/analytics` | **非演示能力（不计入 14 项/16 分）** | 非演示能力；功能与数据闭环保留 | AC-37～AC-40 |
| 文献阅读 | AI 科研助手 | `/research/literature` | ● 演示项 13 | 部分覆盖（真实模型/文献版权待 Q-03/Q-04） | AC-41～AC-43 |
| 知识星链 | AI 科研助手 | `/research/chains` | ● 演示项 14 | 覆盖（学术引擎真实性待 Q-03） | AC-44～AC-46 |

> **不新增业务模块的部分**：40 块展板是展厅模块的数据/场景扩展；8 分钟微课是富媒体模块的资产扩展；对标≥5 门是交付报告数据；统一认证/教务同步、TLS、AI 审核、等保证据是**横切能力**（中间件 + 适配器 + 证据包），不立“演示模块”，也不占 14 项名额。未纳入演示范围的 NIS-01～NIS-08 见 §2.3，不构建入口。
>
> **覆盖判定口径**：上表“需求覆盖判定”沿用 requirement §8.3（对现有需求文本的判定），**不是设计已补齐/已实现的结论**。本设计对 DEMO-01/02/04/06/09/12/13 的缺口给出补齐方案（课程壳、4 类任务点边界、40 块展板、8 分钟微课、模拟识别、预置库、AI 标识/审核），但在 Q-02/Q-05/Q-14/Q-15/Q-19 等确认前仍按条件项处理，不得把“部分覆盖”改写为“覆盖”，更不得写成“已实现”。

### 2.2 范围边界

- 仅演示系统，不建设 15 门课程；只建《刑事侦查学》+ 待确认的轻量课程壳。
- 不做生产级多租户/支付/短信/邮件通道/移动 App；**统一身份认证与教务同步按 CMP-06 提供适配器、接口文档与联调样例（Q-17），不以“演示”为由缺失**。
- 不接入真实商业文献库、查重库；不采集真实人脸；**等保以生产环境测评/整改承诺证据响应，演示系统不替代测评（CMP-04）**。
- 不做真实模型训练/微调；学习数据不用于第三方模型训练（CMP-03）。
- 不定义视觉稿源文件；设计令牌与组件规范在本文固化，实现按令牌落地。
- 不执行 Git 推送、PR 或合并；仓库写操作由开发与合并节点按 SOP 执行。

### 2.3 条件项、未纳入项与默认不交付项

| 项 | 处理 | 依据/回退 |
|---|---|---|
| AC-09 跨课程同步 | 条件项。默认建课程壳以支撑演示；Q-02 未确认前不计入通过率 | Q-02；隐藏同步入口 |
| 课程管理员账号 | 默认不提供；仅保留只读角色与权限模板 | Q-06；可增 1 个只读账号 |
| 移动端 | 仅虚拟展厅强制自适应；其余页面保证 1366×768 可用 | 需求 §10.5 |
| 英语界面 | 不做；英文仅作为文献内容 | A-18 |
| 40 块展板 | 默认建 40 块（4 块导览路径 + 36 块自由展区）；Q-14 未确认前按条件项登记，AC-66 该项不写成“已达成” | Q-14；`EXHIBITION_TOTAL_BOARDS` 可降 |
| 8 分钟微课 | 默认新增 8:00 微课并保留 3 分钟视频；Q-15 未确认前按条件项登记 | Q-15；`MICROCOURSE_ENABLED` |
| 对标≥5 门 | 作为交付报告数据，不新增业务模块、不占演示时长 | Q-16 |
| 培训/售后 | 作为服务交付承诺与证据模板，不新增软件模块 | Q-18 |

**招标文件存在但本需求未纳入演示范围（D-016/NIS-01～NIS-08）**

> 本表只登记处理方式与默认设计边界，**不构成“已纳入”或“已确认不演示”**；每一项仍待 Q-19。默认实现为“不构建、无入口、不写入验收计数”，不得用现有模块冒充。

| 编号 | 能力 | 建议（仍待产品确认） | 设计默认处理 | 若确认纳入的变更 | 状态 |
|---|---|---|---|---|---|
| NIS-01 | AI 教案/课件/出题/批阅 | 建议纳入（至少 1 条 AI 出题/批阅闭环） | 不构建独立流程；现有 AI 仅用于图谱/问答/摘要/试题生成等既有 FR 内能力，且带 AI 标识与审核 | 新增 FR/AC、AI 出题与批阅页面、审核流与素材 | 待产品确认 |
| NIS-02 | 虚拟数字人 | 明确不演示 | 不构建；AI 实践中的三维智能体**不是**数字人，界面不得如此命名 | 新增数字人资产、驱动与交互 | 待产品确认 |
| NIS-03 | 毒品检验与鉴定虚拟仿真六大模块 | 明确不演示；若为★/●项须重评 | 不构建；现有 3 个 3D 模型属于《刑事侦查学》知识热点，不冒充六大模块 | 新增 6 个仿真模块、场景与素材 | 待产品确认 |
| NIS-04 | 教室端超级黑板 | 明确不演示 | 不构建；本系统为 Web 端，无教室硬件端 | 新增硬件/客户端与联调 | 待产品确认 |
| NIS-05 | 17 种任务点类型 | 建议部分纳入（先演示 4 类） | 仅实现 video/doc/quiz/homework 4 类，类型枚举可扩展；页面不宣称 17 类 | 扩充类型枚举、编辑器、播放/作答器与种子 | 待产品确认 |
| NIS-06 | DeepResearch | 建议纳入（若招标列为科研演示项） | 不构建；文献阅读/知识星链不标注为 DeepResearch | 新增深度研究任务流、引用链与报告 | 待产品确认 |
| NIS-07 | 课程申报与成果培育 | 明确不演示 | 不构建；无申报/成果培育入口 | 新增申报流程与材料管理 | 待产品确认 |
| NIS-08 | 其他未列明但招标文件存在的功能 | 暂不纳入（待原件补充） | 不推测、不编造功能名；待原件补充后逐项核对 | 按清单新增 | 待产品确认 |

### 2.4 招标指标分层与演示真实性的设计承接（D-014）

> 仅承接**规则与证据框架**；★12/▲19 的逐项条款清单未随本轮反馈提供（Q-13），设计不编造条款号、条款名或分值。

| 层级 | 规则 | 设计承接 | 证据落点 | 当前状态 |
|---|---|---|---|---|
| ★ 实质性 12 项 | 任一项不满足即无效 | `TenderResponseItem(tier=star)`；条款列留空 + “待核对”；优先把 6 项合规硬约束与核心量化指标作为准备方向，但不声称即 ★ 清单 | `/admin/compliance/tender-response`、§14.8 | 待 Q-13；未判定 |
| ▲ 重要参数 19 项 | 每项负偏离扣 1 分 | `TenderResponseItem(tier=important)`；逐项响应/负偏离/扣分字段；无“部分满足”模糊 | 响应表导出、负偏离清单 | 待 Q-13；未判定 |
| 一般技术指标 9 分 | 按评分细则 | `TenderResponseItem(tier=general)`；不与 ★/▲/● 重复计分 | 评分细则对照表 | 待 Q-13；未判定 |
| ● 现场演示 14 项 16 分 | 模块完整 3 + 功能完整 6 + 操作与运行 7；≤25 分钟 | 14 项模块入口/功能/操作分别有设计落点；§14.7 计时；计数常量 | 评分表、计时记录、逐项操作证据 | 待实现/待现场验证 |
| 演示真实性 | 真实产品现场操作；不接受远程/视频/录屏；设备自带 | 本地部署、真实页面写库；无演示专用假入口；设备清单与随机抽查 | AC-61；§14.6 清单 | 待现场验证 |

> 设计层不把“准备方向”写成“★ 已满足”；Q-13 确认后只填响应表与证据，不改业务功能。

---

## 3. 总体架构

### 3.1 架构图

```text
┌──────────────────────────────────────────────────────────────────────┐
│ 浏览器：Chrome/Edge（桌面 1920×1080 基准）、iOS Safari / Android Chrome │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │ Web SPA（React + TypeScript）                                   │  │
│  │  AppShell（左导航/顶路径/右辅助面板）                            │  │
│  │  15 个功能模块页面 + 页面模板 + 设计令牌                          │  │
│  │  渲染器：SVG/Canvas 图谱｜three.js 3D｜PDF.js｜预渲染幻灯片       │  │
│  │  数据层：TanStack Query 缓存 + SSE 失效通知 + 表单校验（Zod）      │  │
│  └──────────────────────────┬─────────────────────────────────────┘  │
│                             │ HTTPS（TLS 1.2+，CMP-02）同源，Cookie 会话  │
│  ┌──────────────────────────▼─────────────────────────────────────┐  │
│  │ API（Fastify + TypeScript）                                     │  │
│  │  Auth/RBAC  │  SSO/教务同步适配器  │  Course Context  │  Audit   │  │
│  │  Compliance（AI 标识/人工审核、数据用途、证据清单）│ Idempotency  │  │
│  │  领域服务：Graph / Competency / TaskRule / KB / Media / 3D /     │  │
│  │           Attendance / Practice / Exam / Dedup / Analytics /     │  │
│  │           Research / Exhibit / Reset                            │  │
│  │  适配器：AI（hybrid/cached/live）、Recognition（simulated/live）、       │  │
│  │          AcademicSearch（local/remote）、SSO（oidc/mock/disabled）│  │
│  │  仓储：SQLite（WAL）+ 本地文件存储 + 种子/快照 + 证据包            │  │
│  └──────────────────────────┬─────────────────────────────────────┘  │
│                             │ 数据不出境、默认不上公有云（CMP-01）     │
│  ┌──────────────────────────▼─────────────────────────────────────┐  │
│  │ 本地资产：视频（1080p/25fps/H.264/AAC + ≤14 字/行字幕）/音频/    │  │
│  │ 图片/幻灯片/PDF/GLB/预置抓拍/字体/题库媒体/40 块展板/8 分钟微课   │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

### 3.2 技术选型

> 版本为实现建议基线，最终以仓库 lockfile 锁定；不得在运行时从 CDN 拉取。

| 层 | 选型 | 理由 | 约束 |
|---|---|---|---|
| Web 框架 | React 18 + TypeScript 5 + Vite 5 | 组件化、生态成熟、构建快 | 路由级代码分割 |
| 路由 | React Router 6 | 嵌套路由与权限守卫 | 路由表集中定义 |
| 服务端状态 | TanStack Query 5 | 缓存、失效、重试、错误态 | 所有写操作后精确失效 |
| 本地状态 | Zustand 4 | 轻量 UI 状态 | 不复制服务端数据 |
| 组件库 | Ant Design 5（ConfigProvider 令牌） | 表格/表单/弹层完备，可统一令牌 | 必须覆盖为设计令牌，不使用默认蓝 |
| 图表 | ECharts 5 | 看板/分布/薄弱项 | 图表必须带口径与时间范围 |
| 2D 图谱 | SVG（自绘）+ d3-force/d3-hierarchy 布局 | 8 形态共用数据、可控交互 | 节点 >200 时切 Canvas |
| 3D | three.js + @react-three/fiber + drei | 展厅/模型/实践场景 | GLB + Draco；提供降级 |
| PDF | pdfjs-dist 4 | 文献预览、目录、检索、定位 | 仅使用带文本层的 PDF |
| 幻灯片 | 构建期预渲染 PNG（1600×900）+ 缩略图 | 免插件、版式保真 | 不做在线 PPT 编辑 |
| 视频规格 | 构建期 ffprobe 校验 1080p/25fps/H.264/AAC；字幕 SRT/WebVTT 校验 ≤14 字/行 | 满足 DATA-29/30；失败阻断打包 | 不做运行时转码 |
| 统一认证 | OIDC 授权码流程适配器；本地 Mock IdP 用于联调；`SSO_MODE=oidc/mock/disabled` | CMP-06；演示主线仍可用本地账号 | 不存第三方口令；会话映射到本地用户 |
| 教务同步 | 定时/手动 Job + 幂等接口（课程/选课/成绩） | CMP-06；联调样例与失败回退 | 字段与频率待 Q-17，映射表可配 |
| 合规证据 | `compliance/` 目录 + 证据清单 JSON + 页面证据导出 | CMP-01～06 可核查 | 未取得证据时只写“待提供/待测评/待联调” |
| API | Node 20 LTS + Fastify 4 | 轻量、Schema 校验、SSE | 同源部署 |
| 校验 | Zod 3 | 请求/响应/种子校验 | 契约包共享 |
| 数据库 | SQLite（better-sqlite3，WAL） | 单文件、可快照、可重置、零运维 | 演示规模足够；写操作串行化 |
| 日志 | pino（本地文件 + 控制台） | 现场定位 | 不记录敏感信息/密码 |
| 测试 | Vitest + Playwright | 单测 + 端到端 | 测试命令由开发节点落地 |
| 包管理 | pnpm 9 workspace | 单仓多包 | 锁定版本 |

### 3.3 代码组织（建议）

```text
class/
├─ pnpm-workspace.yaml
├─ package.json
├─ apps/
│  ├─ web/
│  │  ├─ src/app/            # AppShell、路由、权限守卫
│  │  ├─ src/features/       # 15 个业务模块 + 平台/合规，按 feature 分目录
│  │  ├─ src/components/     # 设计系统组件
│  │  ├─ src/renderers/      # graph / three / pdf / slides
│  │  ├─ src/api/            # 生成的 typed client + query hooks
│  │  └─ src/styles/tokens.css
│  └─ api/
│     ├─ src/routes/         # 按领域拆路由
│     ├─ src/services/       # 业务规则与算法
│     ├─ src/repos/          # SQLite 仓储
│     ├─ src/adapters/       # AI / Recognition / AcademicSearch / SSO
│     ├─ src/compliance/     # AI 标识与审核、数据用途、证据清单、TLS 检查
│     ├─ src/seed/           # 种子与快照
│     └─ src/plugins/        # auth, rbac, audit, errors, sse, security-headers
├─ packages/
│  ├─ contracts/             # Zod schema + 共享类型 + 错误码
│  └─ seed-spec/             # 数据规格与校验器
├─ assets/
│  ├─ media/  slides/  pdf/  models/  exhibition/  captures/  microcourse/
│  └─ manifest.json          # 资产清单 + sha256 + 规格（分辨率/帧率/编码/字幕）
├─ compliance/               # 合规证据清单、TLS/等保/数据流向/联调记录模板
├─ scripts/                  # build/seed/start/verify-assets/verify-spec/reset
└─ docs/                     # 下游归档（requirement/design/review/test）
```

### 3.4 运行形态与部署

- **单机本地部署**：API 与静态资源同一 Node 进程/同源端口；SQLite 与资产在本地磁盘；现场不依赖外网；数据与学习记录不在境外、默认不上公有云（CMP-01）。
- **访问**：桌面 `https://localhost:8443`（摄像头需安全上下文）；移动端通过局域网 `https://<host>:8443` 访问展厅，使用本地自签证书并在演示设备预置信任；仅启用 TLS 1.2+，HTTP 请求 301 到 HTTPS（CMP-02）。
- **会话**：HttpOnly + Secure + SameSite=Lax Cookie；服务端会话表；单账号单会话（学生双标签页使用两个账号，不共享会话）；SSO 登录映射到本地用户，不保存第三方口令。
- **进程**：`start-demo` 脚本依次执行资产校验（含视频规格/字幕）→ 数据库版本检查 → TLS 配置检查 → 启动 API/静态服务 → 健康检查；失败即拒绝启动并输出可读原因。
- **资源**：所有媒体、字体、模型、PDF 本地化；CSP 禁止外部脚本/连接；第三方模型调用如启用须关闭训练选项并记录配置证据（CMP-03）。

### 3.5 关键架构决策（DD）

| 编号 | 决策 | 备选与取舍 | 影响 |
|---|---|---|---|
| DD-01 | 模块化单体 + SQLite，不拆微服务 | 微服务增加部署/网络/一致性成本，演示无收益 | 单进程启动、单文件备份 |
| DD-02 | Web 与 API 同源部署 | 分离部署需 CORS、证书与额外配置 | 摄像头安全上下文、简化鉴权 |
| DD-03 | 8 形态由同一 `GraphNode/GraphEdge` 驱动 | 每形态独立数据会漂移，违反 AC-06 | 布局器可插拔，数据不变 |
| DD-04 | 服务端权威规则判定 | 前端判定易被绕过且多端不一致 | 锁定/分层/成绩统一 |
| DD-05 | 视频零转码，片段仅存元数据 | 转码耗时且可能损失画质 | 替换视频不重算历史 |
| DD-06 | AI 三模适配器（hybrid/cached/live），默认 hybrid | 全真实接入受网络与模型稳定性影响；全缓存缺少真实交互 | `AI_MODE` 可切换，来源可标注，超时自动回退 |
| DD-07 | 识别双模适配器，默认模拟 | 真实人脸涉及合规与硬件 | 页面标注“演示数据” |
| DD-08 | 幻灯片构建期预渲染 | 前端解析 PPTX 版式偏差大 | 只读展示；测验作为外层块插入 |
| DD-09 | 种子版本化 + 快照重置 | 手工修复数据不可重复 | 每次演示前可回基线 |
| DD-10 | SSE 推送规则变更 + 10s 轮询兜底 | 纯轮询有延迟，纯 WebSocket 增复杂度 | “实时生效”可观察 |
| DD-11 | 统一设计令牌 + 六类页面模板 | 逐页手写导致不一致 | AC-51/52 可核查 |
| DD-12 | 全部素材本地化、禁止外链 | 外链受网络与版权影响 | 离线可演示 |
| DD-13 | 审计日志与演示数据标识内建 | 事后补标识易遗漏 | 证据可追溯、不冒充真实 |
| DD-14 | 明确“条件项”开关 | 避免未确认能力被计入通过率 | AC-09 可控 |
| DD-15 | 计数与演示属性由单一常量/字段驱动 | 防止页面、评分表、材料各写“14/15”一套 | `capabilityLabel` + `demoAttribute`；AC-59 可核 |
| DD-16 | 合规横切层（TLS、审计、AI 标识/审核、数据用途、证据清单） | 合规要求分散在各页易漏、难举证 | 中间件 + 组件 + `/admin/compliance` 证据包；不新增业务模块 |
| DD-17 | 资产规格前置校验（ffprobe + 字幕行宽） | 现场才发现 720p/帧率/字幕超宽会导致 AC-66/67 失败 | 打包期 `verify-spec` 阻断；页面标注规格 |
| DD-18 | 展板分“导览路径/自由展区”两类 | 40 块全塞进 90 秒导览会超时且体验差 | 4 块路径 + 36 块自由展区；分别计数 |
| DD-19 | 微课与 3 分钟视频双资产 | 直接把 3 分钟拉长会破坏富媒体演示与既有素材 | 独立 `VideoAsset` + 5–15 分钟校验；可开关 |
| DD-20 | AI 生成内容审核状态机 | 仅加“AI 生成”标识不足以满足人工审核 | `draft → pending_review → approved/rejected`；未审核不得发布/计分 |

### 3.6 前端模块划分

| 模块 | 主要页面 | 关键依赖 |
|---|---|---|
| `features/auth` | 登录、会话恢复 | auth API |
| `features/course-shell` | 课程首页、左导航、面包屑、右面板 | context API |
| `features/graph` | 图谱列表/编辑/问题图谱/同步 | graph API、布局器 |
| `features/competency` | 五层树、项目/任务/任务点详情（双角色） | competency API |
| `features/task-rules` | 分组、闯关、选学、分层、学生学习路径 | task API、SSE |
| `features/portal` | 门户配置、展厅入口 | portal API |
| `features/exhibition` | 3D 展厅、导览、展板、移动端 | three.js、音频 |
| `features/kb` | 文档、切片、问答、公共库 | kb API |
| `features/media` | 富媒体编辑、幻灯片、录音、测验块 | media API |
| `features/video` | 片段编辑、替换、学习记录 | video API |
| `features/models3d` | 模型库、热点、批量识别、嵌入 | three.js、model API |
| `features/attendance` | 抓拍、策略、记录检索 | capture API |
| `features/practice` | 场景、对话、评分、布展、互动任务 | practice API |
| `features/exam` | 题库、组卷、差异、监控、阅卷、互评 | exam API |
| `features/dedup` | 查重报告、逐句命中、库切换 | dedup API |
| `features/analytics` | 看板、预警、档案、维度、导入 | analytics API |
| `features/research` | 文献阅读、星链、翻译、图谱、海报、成果、任务 | research API |
| `features/platform` | 登录/SSO 回调、会话、合规证据页（后台）、健康检查 | auth/SSO/compliance API |
| `components/compliance` | `AiGeneratedBadge`、`HumanReviewBadge`、`DemoBadge`、`DataUsageNotice`、`SpecBadge` | 各页面复用 |

---

## 4. 信息架构与导航

### 4.1 全局布局

```text
┌──────────────┬───────────────────────────────────────────────┬──────────────────┐
│ 左导航 232px  │ 顶部 56px：课程切换 · 面包屑 · 用户/角色        │ 右辅助面板 320px  │
│              ├───────────────────────────────────────────────┤                  │
│ 课程设计      │                                               │ 随模块变化：      │
│  知识图谱     │              主内容区（最大 1440）              │ 统计/口径/状态/   │
│  岗位能力图谱 │                                               │ 快捷说明          │
│  任务与闯关   │                                               │                  │
│  课程门户     │                                               │                  │
│ 内容资源      │                                               │                  │
│ 教学运行      │                                               │                  │
│ 考核评价      │                                               │                  │
│ 学习分析      │                                               │                  │
│ ─────────    │                                               │                  │
│ AI 科研助手   │                                               │                  │
└──────────────┴───────────────────────────────────────────────┴──────────────────┘
```

- 左侧仅两层：工作区（一级）→ 模块（二级）；对象详情不增加导航层级，通过页面内标签/面包屑表达。
- **品牌一致性**：登录页、浏览器标题、页面页脚、导出件与对外材料统一为“EduCourse 智课平台”，由 `BRAND_NAME` 常量渲染；不得出现其他产品名或简称。
- **演示属性标识**：左侧“学习分析 / 学情看板”模块名旁显示“非演示”中性标签；其余 14 个模块不标注“演示项”序号（避免占用业务界面），序号仅出现在交付清单、评分表与右面板统计。全平台不得出现“十五项能力/十四项业务能力”文案。
- 顶部面包屑格式：`课程名 / 工作区 / 模块 / 对象名`；对象名缺失时省略最后一段。
- 右侧面板可折叠；移动端（展厅）隐藏左右栏，仅保留顶部返回与音频控制。
- 任一页面左下角显示“当前课程 · 工作区 · 模块”的文本上下文，满足 AC-02 的“同时可见”。

### 4.2 路由表

| 路由 | 页面 | 教师 | 学生 | 课程管理员 |
|---|---|---|---|---|
| `/login` | 登录 | 是 | 是 | 是 |
| `/auth/sso/callback` | 统一身份认证回调（Mock/OIDC） | 公开 | 公开 | 公开 |
| `/c/:cid/overview` | 课程首页 | 是 | 是 | 是（只读） |
| `/c/:cid/notifications` | 通知中心（督学等） | 是 | 是 | 否 |
| `/c/:cid/design/graph` | 图谱列表 | 是 | 否 | 只读 |
| `/c/:cid/design/graph/:gid` | 图谱编辑 | 是 | 只读 | 只读 |
| `/c/:cid/design/graph/:gid/problem` | 问题图谱 | 是 | 只读 | 只读 |
| `/c/:cid/design/competency` | 岗位能力图谱 | 是 | 是 | 只读 |
| `/c/:cid/design/competency/projects/:pid` | 教师：任务列表编辑；学生：项目学习 | 是 | 是 | 只读 |
| `/c/:cid/design/competency/tasks/:tid` | 教师：项目编辑；学生：任务学习 | 是 | 是 | 只读 |
| `/c/:cid/design/competency/taskpoints/:tpid` | 教师：任务点编辑；学生：任务点学习 | 是 | 是 | 只读 |
| `/c/:cid/design/tasks` | 分组与闯关总览 | 是 | 否 | 只读 |
| `/c/:cid/design/tasks/groups/:gid` | 分组规则编辑 | 是 | 否 | 只读 |
| `/c/:cid/design/tasks/tiers` | 高阶分层规则 | 是 | 否 | 只读 |
| `/c/:cid/design/portal` | 课程门户配置 | 是 | 只读 | 只读 |
| `/c/:cid/design/portal/boards` | 展厅展板管理（40 块/路径标记） | 是 | 否 | 只读 |
| `/c/:cid/design/portal/benchmark` | 建设参考/对标清单（只读，可下线） | 是 | 否 | 只读 |
| `/c/:cid/design/portal/exhibition` | 虚拟展厅（桌面） | 是 | 是 | 是 |
| `/m/exhibition/:cid` | 虚拟展厅（移动端布局） | 是 | 是 | 是 |
| `/c/:cid/content/kb` | 知识库总览 | 是 | 否 | 只读 |
| `/c/:cid/content/kb/documents/:did` | 文档与切片 | 是 | 否 | 只读 |
| `/c/:cid/content/kb/public` | 公共库 | 是 | 否 | 只读 |
| `/c/:cid/content/media` | 富媒体资源列表 | 是 | 否 | 只读 |
| `/c/:cid/content/media/decks/:did` | 幻灯片/章节内容 | 是 | 只读 | 只读 |
| `/c/:cid/content/media/microcourse` | 微课（8:00，5–15 分钟校验） | 是 | 只读 | 只读 |
| `/c/:cid/content/media/video/:tpid` | 视频任务点编辑 | 是 | 否 | 只读 |
| `/c/:cid/content/models` | 3D 模型库 | 是 | 是 | 只读 |
| `/c/:cid/content/models/:mid` | 模型与热点 | 是 | 是 | 只读 |
| `/c/:cid/teaching/attendance` | 考勤与抓拍 | 是 | 本人记录 | 否 |
| `/c/:cid/teaching/practice` | 实践空间列表 | 是 | 是 | 否 |
| `/c/:cid/teaching/practice/:sid` | 实践场景/对话/评分 | 是 | 是 | 否 |
| `/c/:cid/assessment/questions` | 题库 | 是 | 否 | 否 |
| `/c/:cid/assessment/papers` | 试卷列表/组卷 | 是 | 否 | 否 |
| `/c/:cid/assessment/papers/:pid` | 试卷详情与差异 | 是 | 否 | 否 |
| `/c/:cid/assessment/exams/:eid/monitor` | 考试监控 | 是 | 否 | 否 |
| `/c/:cid/assessment/grading` | 阅卷列表（按人/按题） | 是 | 否 | 否 |
| `/c/:cid/assessment/grading/:sheetId` | 单份阅卷与批注 | 是 | 否 | 否 |
| `/c/:cid/assessment/peer` | 互评权重与结果 | 是 | 本人 | 否 |
| `/c/:cid/assessment/dedup` | 作业查重列表 | 是 | 否 | 否 |
| `/c/:cid/assessment/dedup/:aid` | 查重报告 | 是 | 否 | 否 |
| `/c/:cid/analytics/dashboard` | 学情看板（非演示，不计入 ●16 分） | 是 | 否 | 否 |
| `/c/:cid/analytics/students/:sid` | 学生学习档案 | 是 | 仅本人 | 否 |
| `/c/:cid/research/literature` | 文献列表 | 是 | 否 | 否 |
| `/c/:cid/research/literature/:lid` | 文献阅读 | 是 | 否 | 否 |
| `/c/:cid/research/chains` | 知识星链列表 | 是 | 否 | 否 |
| `/c/:cid/research/chains/:chainId` | 星链详情 | 是 | 否 | 否 |
| `/c/:cid/research/outputs` | 成果与海报 | 是 | 否 | 否 |
| `/c/:cid/research/jobs` | 并行任务 | 是 | 否 | 否 |
| `/c/:cid/admin/demo-reset` | 演示重置（隐藏） | 维护令牌 | 否 | 否 |
| `/admin/compliance` | 合规证据包（后台，不在左导航） | 维护/只读证据 | 否 | 否 |

**导航约束**：工作区与模块两级；对象详情的高亮仍停留在所属模块；任意相邻模块切换 ≤2 次点击；浏览器后退保留筛选条件（查询参数入 URL）。

### 4.3 面包屑与对象上下文规则

1. 面包屑每段可点击，最后一段为当前对象且不可点击。
2. 对象详情必须显示对象名称与稳定 ID（如 `TP-001`），用于 AC-13/AC-50 的“落点一致”核对。
3. 从岗位图谱点击项目/任务/任务点时，按“点击对象类型”路由到对应详情，不得统一落到列表页：
   - 项目 → `/competency/projects/:pid`
   - 任务 → `/competency/tasks/:tid`
   - 任务点 → `/competency/taskpoints/:tpid`
4. 教师端与学生端使用同一路径，仅页面模式（edit/learn）不同；服务端按角色返回可编辑字段或学习态字段。
5. `project_key` 缺失时显示空态“未关联项目标识”，不抛 500；跨课程 ID 访问返回 404 并记录审计。

### 4.4 右侧辅助面板内容

| 模块 | 面板内容 |
|---|---|
| 知识图谱 | 节点/关系/层级统计、形态切换说明、最近保存时间 |
| 岗位能力图谱 | 岗位群/岗位/项目/任务/任务点计数、类型分布 |
| 任务与闯关 | 3 组进度、锁定条件、选学数量、分层区间 |
| 课程门户 | 发布状态、展厅嵌入状态、内容完整度、展板总数/路径展板数 |
| 知识库 | 文档数、切片数、问答命中率、同步状态 |
| 富媒体 | 资源完整度、幻灯片页数、视频时长与规格、微课时长、测验块数、AI 标识/审核状态 |
| 视频任务点 | 原视频时长、片段时长、记录/成绩条数、版本、1080p/25fps/H.264/AAC |
| 3D 模型 | 模型总数、当前模型热点数、识别状态 |
| 考勤 | 今日抓拍、策略、失败策略、异常数 |
| AI 实践 | 角色、对话轮次、评分维度、素材数 |
| 组卷阅卷 | 题库计数、试卷套数、待阅/已阅、权重 |
| 查重 | 比对库状态、总体相似度、命中句数 |
| 学情 | 筛选范围、口径、时间范围、预警人数、**“非演示能力”标签** |
| 文献 | 页数、当前章节、词云/摘要/试题状态、AI 生成标识 |
| 星链 | 成员、订阅、资源数、任务状态 |

### 4.5 全平台一致性检查点（对应 AC-02/AC-51/AC-52）

- 左侧入口顺序固定：课程设计、内容资源、教学运行、考核评价、学习分析、AI 科研助手。
- 每个模块页头统一为：标题 + 一句说明 + 右上主操作 + 筛选区。
- 列表页默认列：名称/ID、状态、关键数量、更新时间、操作；筛选与排序在表头或筛选条。
- 详情页统一分区：基本信息、资源/内容、规则、记录、统计。
- 保存统一底部固定操作区；取消在左、保存在右；离开有未保存提示。
- 删除、替换视频、重置等危险操作二次确认，写明影响范围。
- AI 生成/辅助生成内容统一显示“AI 生成”标识与审核状态；未审核内容不出现“已发布/已计分”。
- 全平台计数文案由常量渲染：`14 项现场演示能力 + 学情看板 1 项非演示能力（共 15 个功能模块）`；页面不得硬编码“十四项/十五项能力”。

---

## 5. 设计系统与页面规范

### 5.1 设计令牌

#### 颜色

| 令牌 | 值 | 用途 |
|---|---|---|
| `color-primary` | `#1B4F8A` | 主按钮、选中态、链接、重点图表 |
| `color-primary-hover` | `#2A67A8` | 悬停 |
| `color-primary-active` | `#123A66` | 按下 |
| `color-primary-soft` | `#E8F1FB` | 选中背景、标签底 |
| `color-accent` | `#C9A227` | 关键结论强调（少量） |
| `color-success` | `#2E7D32` | 已达标、成功 |
| `color-warning` | `#B26A00` | 预警、锁定提示 |
| `color-danger` | `#C62828` | 错误、删除、异常 |
| `color-info` | `#1565C0` | 提示信息 |
| `color-bg` | `#F5F7FA` | 页面背景 |
| `color-surface` | `#FFFFFF` | 卡片/表格 |
| `color-border` | `#DDE3EA` | 分隔线、边框 |
| `color-text` | `#1F2937` | 正文 |
| `color-text-secondary` | `#5B6675` | 辅助文字 |
| `color-text-disabled` | `#9AA4B2` | 置灰/范围外 |
| `color-mask` | `rgba(15,23,42,0.45)` | 弹层遮罩 |

> 主色为“警务蓝”方向，具体色值可在视觉评审时微调；一旦确定必须全平台复用，不允许页面私自定义。

#### 间距、圆角、阴影

| 类别 | 令牌 | 值 |
|---|---|---|
| 间距 | `space-1/2/3/4/6/8/10` | 4/8/12/16/24/32/40 px |
| 圆角 | `radius-sm` / `radius-md` / `radius-pill` | 4 / 8 / 999 px |
| 阴影 | `shadow-sm` / `shadow-md` | `0 1px 2px rgba(16,24,40,.06)` / `0 4px 12px rgba(16,24,40,.08)` |
| 边框 | `border-default` | 1px solid `#DDE3EA` |

#### 字体与字号

| 层级 | 字号/行高 | 字重 | 用途 |
|---|---|---|---|
| 页面标题 | 28/40 | 600 | 页面 H1 |
| 区块标题 | 20/28 | 600 | 卡片/分区 |
| 卡片标题 | 16/24 | 600 | 表格标题、对象名 |
| 正文 | 14/22 | 400 | 通用 |
| 辅助 | 12/20 | 400 | 口径、时间、ID |
| 数字强调 | 24/32 | 600 | 看板 KPI |

字体栈：`-apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", "Segoe UI", sans-serif`。不加载外部 Web Font；如需 Noto Sans SC，随资产包本地提供。

#### 布局尺寸

| 项 | 值 |
|---|---|
| 左导航 | 232 px（可折叠至 64） |
| 顶部栏 | 56 px |
| 右面板 | 320 px（可折叠） |
| 内容最大宽 | 1440 px；两侧最小 24 px |
| 表格行高 | 44 px（紧凑 36） |
| 断点 | ≥1440 宽屏；1200–1439 标准；1024–1199 收窄（右面板折叠）；<768 移动（仅展厅） |

### 5.2 组件清单与统一规则

| 组件 | 规则 | 对应一致性要求 |
|---|---|---|
| `AppShell` | 三区固定；左导航两级；顶部课程切换与面包屑 | AC-02 |
| `PageHeader` | 标题 + 说明 + 右上主操作；主操作不超过 2 个 | 新建右上 |
| `FilterBar` | 筛选可折叠；已选条件以标签展示；重置按钮文字化 | 列表筛选 |
| `DataTable` | 默认关键列；排序；分页；空/错/加载态；行操作文字按钮 | AC-52 |
| `DetailSection` | 分区卡片，标题 + 内容 + 可选右侧操作 | 详情分区 |
| `FormFooter` | 底部固定：取消左、保存右；未保存离开提示 | 保存底部 |
| `ConfirmDialog` | 标题、影响说明、危险按钮；危险操作必须二次确认 | 破坏性操作 |
| `EmptyState` | 说明“为什么空”+ 一个下一步操作 | 空态 |
| `ErrorState` | 原因 + 重试 + 联系信息（本地演示） | 错误态 |
| `LoadingSkeleton` | 骨架屏；>2s 显示“正在加载” | 加载态 |
| `StatCard` | 数值 + 单位 + 口径 + 时间范围 | 统计口径 |
| `ChartCard` | 标题 + 口径 + 时间范围 + 图表 + 数据表切换 | AC-52 |
| `StatusTag` | 文字 + 颜色；不仅靠颜色表达 | 可读性 |
| `LockNotice` | 锁定原因 + 具体条件 + 当前进度 + 下一步 | AC-15 |
| `DemoBadge` | “演示数据/演示识别/缓存结果/本地检索” | 真实性 |
| `AiGeneratedBadge` | 固定文案“AI 生成” + 来源（live/cached）；不可折叠/遮挡 | CMP-05 |
| `HumanReviewBadge` | 审核状态：待审核/已通过/已驳回 + 审核人 + 时间 | CMP-05 |
| `DataUsageNotice` | 人脸/学习数据/第三方模型/等保/统一认证页面的用途与范围提示 | CMP-01～06 |
| `SpecBadge` | 视频 1080p/25fps/H.264/AAC、字幕 ≤14 字/行、微课 5–15 分钟 | DATA-29/30 |
| `NonDemoTag` | “非演示能力”中性标签（学情看板） | D-013 |
| `ObjectBreadcrumb` | 课程/工作区/模块/对象名 + ID | AC-13 |
| `MediaPlayer` | 视频片段区间、抓拍节点标记、字幕/音量 | AC-23/26 |
| `GraphCanvas` | 8 形态切换、缩放、节点编辑、图例 | AC-06 |
| `HotspotEditor` | 3D 热点列表 + 表单 + 批量识别 | AC-25 |
| `AnnotationCanvas` | 图片批注（归一化坐标）、颜色、撤销 | AC-34 |
| `TaskJobList` | 并行任务状态、重试、取消 | AC-46 |

**内容克制**：页面只呈现业务信息、操作与必要说明；不使用装饰性插画、无意义动效或占位假数据；空态才使用示意。重要结论用“强调色 + 文字标签”双重标识，不仅靠颜色。

### 5.3 六类页面模板

| 模板 | 结构 | 适用 |
|---|---|---|
| T1 列表页 | 页头 + 筛选 + 表格 + 分页 | 题库、文档、模型、试卷、作业、星链 |
| T2 详情页 | 页头 + 对象摘要 + 分区 + 右面板 | 任务点、项目、学生档案、查重报告 |
| T3 编辑器 | 页头 + 画布/表单 + 底部保存栏 | 图谱、任务规则、展厅配置、互评权重 |
| T4 分析页 | 页头 + 筛选 + KPI 行 + 图表网格 + 明细 | 学情看板、考试监控 |
| T5 沉浸页 | 全屏画布 + 悬浮控制 + 返回 | 展厅、3D 模型、AI 实践 |
| T6 阅读页 | 左目录 + 中正文 + 右问答/工具 | 文献阅读、知识库问答 |

### 5.4 页面状态规范

| 状态 | 呈现 | 行为 |
|---|---|---|
| 加载 | 骨架屏；>2s 文案“正在加载” | 可取消长任务 |
| 空 | 说明原因 + 主操作（如“上传文档”） | 不显示误导性 0 |
| 错误 | 页内/行内错误，含原因与重试 | 不白屏、不吞错 |
| 无权限 | “当前角色无此操作权限” + 所需角色 | 不渲染可操作控件 |
| 锁定 | 锁定图标 + 条件 + 当前进度 + 达成后自动解锁说明 | 服务端 403 同步提示 |
| 置灰 | 范围外内容灰显，保留结构 | 电子书页码范围外 |
| 成功 | 轻提示 + 数据即时刷新 | 重要操作写审计 |
| 危险确认 | 影响范围 + 二次确认 | 可取消 |
| 降级 | 顶部条说明降级原因 + 替代内容 | 3D/音频/AI 失败 |
| 待审核 | AI 标识 + “待人工审核”标签；发布/计分按钮禁用并说明 | 审核通过后才可发布/计分 |
| 证据缺失 | “待提供/待测评/待联调” + 负责人/计划 | 合规证据页；不得显示“已通过” |

### 5.5 全局格式

| 类型 | 格式 | 示例 |
|---|---|---|
| 日期 | `YYYY-MM-DD` | 2026-12-09 |
| 时间 | `HH:mm:ss` | 14:05:32 |
| 时长 | `mm:ss` | 09:30 |
| 分数 | 0–100，1 位小数 | 88.5 |
| 百分比 | 1 位小数 | 32.4% |
| 相似度 | 1 位小数 | 18.7% |
| 文件大小 | MB，1 位小数 | 12.4 MB |
| 时区 | Asia/Shanghai | — |
| ID | 前缀 + 3/4 位序号 | TP-001、Q-0001 |

---

## 6. 数据模型与契约

### 6.1 ID 与命名规则

| 实体 | 前缀 | 规则 | 示例 |
|---|---|---|---|
| 课程 | `COURSE` | `COURSE-<CODE>` | `COURSE-CSI-001` |
| 章节 | `CH` | 两位序号 | `CH-01` |
| 知识点 | `KP` | 三位序号 | `KP-001` |
| 图谱 | `GRAPH` | 课程+序号 | `GRAPH-CSI-01` |
| 图节点/边 | `GN` / `GE` | 四位序号 | `GN-0001` / `GE-0001` |
| 岗位群/岗位 | `JG` / `JOB` | 两位 | `JG-01` / `JOB-01` |
| 项目/任务/任务点 | `PROJ` / `TASK` / `TP` | 两位/三位 | `PROJ-01` / `TP-001` |
| 任务分组 | `TG` | 两位 | `TG-01` |
| 资源/媒体 | `RES` / `MEDIA` | 三位 | `RES-001` |
| 微课/资产规格 | `MC` / `SPEC` | 两位/三位 | `MC-01` / `SPEC-001` |
| 展板 | `BRD` | 三位 | `BRD-001` |
| 对标课程 | `BENCH` | 两位 | `BENCH-01` |
| AI 生成/审核 | `AIG` / `REV` | 五位/四位 | `AIG-00001` / `REV-0001` |
| 合规证据 | `EVID` | 三位 | `EVID-001` |
| 视频版本 | `VV` | 三位 | `VV-001` |
| 文档/切片 | `DOC` / `CHUNK` | 三位/五位 | `DOC-001` / `CHUNK-00001` |
| 公共库条目 | `PUB` | 四位 | `PUB-0001` |
| 题库/试卷 | `Q` / `PAPER` | 四位/字母 | `Q-0001` / `PAPER-A` |
| 答卷/作业 | `SHEET` / `ASG` | 三位 | `SHEET-001` / `ASG-001` |
| 学生/教师 | `STU` / `T` | 两位 | `STU-01` / `T-01` |
| 抓拍/记录/成绩 | `ATT` / `REC` / `SCORE` | 四位/五位 | `ATT-0001` |
| 预警/通知 | `WARN` / `NOTICE` | 两位/四位 | `WARN-01` |
| 文献/星链 | `LIT` / `CHAIN` | 三位 | `LIT-001` / `CHAIN-001` |
| 成果/海报/任务 | `DELIV` / `POSTER` / `JOB` | 三位 | `DELIV-001` |

**约定**：ID 全局唯一、不可变；显示名称可编辑；删除采用软删除（`deleted_at`）或明确级联，禁止产生孤立引用。

### 6.2 实体关系（文字 ER）

```text
Course 1─n Chapter 1─n KnowledgePoint
Course 1─n Graph 1─n GraphNode / GraphEdge
KnowledgePoint 1─n GraphNode (source_kp_id)
GraphNode 1─n TaskPoint (generated_from_node_id)
JobGroup 1─n Job 1─n Project 1─n Task 1─n TaskPoint
TaskPoint n─n Resource；TaskPoint 1─n VideoClip / VideoVersion
TaskPoint n─n TaskGroup（闯关映射，12 个）
TaskGroup 1─1 GateRule（指向下一组）
Course 1─n TierRule 1─n TierTaskSet 1─n TaskPoint
Student n─n Course (Enrollment)；Student 1─n LearningRecord / Score / AttendanceRecord
TaskPoint 1─n LearningRecord 1─n Score
Score 1─n MetricSnapshot / Warning
Course 1─n Question 1─n PaperItem；Paper 1─n ExamSession
ExamSession 1─n ProctorEvent；AnswerSheet 1─n Annotation / Grade
Assignment 1─n DedupReport 1─n DedupHit；DedupReport n─n CompareLibrary
Literature 1─n Page / WordCloudTerm / Summary / GeneratedQuiz
StarChain 1─n ChainMessage / ChainResource；Job 独立并行
Course 1─n ExhibitionBoard（4 块 path_order + 36 块自由展区）
VideoAsset 1─1 AssetSpec；Course 1─n BenchmarkCourse
AiGenerationMeta 1─1 ReviewRecord（AI 内容 → 人工审核）
User 1─n SsoIdentity；AcademicSyncJob 独立（课程/选课/成绩）
```

### 6.3 核心实体与字段（节选，完整字段由 contracts 包固化）

#### 课程与图谱

| 实体 | 关键字段 | 约束 |
|---|---|---|
| `Course` | id, code, name, college, term, status, shell(bool), created_at | 主课 `COURSE-CSI-001`；课程壳 `shell=true` |
| `Chapter` | id, course_id, parent_id, name, order_no, level | 层级 ≥3；`level` 由结构计算 |
| `KnowledgePoint` | id, chapter_id, name, description, level, order_no, resource_ids | ≥60；层级 ≥3 |
| `Graph` | id, course_id, name, source(ai/import/chapter/sync), status, seed | 8 形态共用 |
| `GraphNode` | id, graph_id, name, level, parent_id, source_kp_id, x, y, style | 名称/层级可编辑；`source_kp_id` 可空 |
| `GraphEdge` | id, graph_id, source_id, target_id, relation_type, label | 禁止自环；循环检测 |
| `GraphView` | graph_id, form(direct/network/tree/timeline/ring/matrix/fishbone/ladder), options | 视图不持久化节点副本 |
| `ProblemGraph` | id, graph_id, core_question | 1 个核心问题 |
| `ProblemNode` | id, problem_graph_id, parent_id, question, answer, order_no | 5 个子问题 + 标准答案 |

#### 岗位、任务与规则

| 实体 | 关键字段 | 约束 |
|---|---|---|
| `JobGroup` | id, name, description | 1 个岗位群 |
| `Job` | id, job_group_id, name, description | 1 个岗位（侦查员） |
| `Project` | id, job_id, code, name, project_key, order_no | `project_key` 为任务引擎关联标识 |
| `Task` | id, project_id, name, order_no, objective | 3 任务/项目 |
| `TaskPoint` | id, task_id, name, type(video/doc/quiz/homework), resource_id, duration_sec, effective_duration_sec, elective(bool), tier_tag, order_no, status | 27 个；4 类型 |
| `TaskGroup` | id, course_id, name, order_no, student_ids | 3 组 |
| `GateRule` | id, from_group_id, to_group_id, required_completion_rate, required_avg_score, enabled | 条件边界含等号；演示 `required_avg_score=0`（只按完成率） |
| `TierRule` | id, course_id, name, min_score, max_score, task_set_id, enabled | 区间不重叠；覆盖 0–100 |
| `TierTaskSet` | id, name, task_point_ids | 两套集合不同 |
| `TaskPointProgress` | student_id, task_point_id, status(not_started/in_progress/completed), completed_at, source | 完成判定服务端 |

#### 内容与媒体

| 实体 | 关键字段 | 约束 |
|---|---|---|
| `Resource` | id, course_id, name, type, url, size, checksum, source, license | 本地路径，无外链 |
| `Document` | id, course_id, name, page_count, status, checksum | 3 份 |
| `Chunk` | id, document_id, title, content, page_start, page_end, order_no, content_hash | 可编辑/删除；页码必填 |
| `QaPair` | id, course_id, question, answer, citations[{chunk_id,page}] | 6 组 |
| `PublicItem` | id, title, subject, major, source_type, year, url | 520 条 |
| `Subscription` | id, user_id, item_id, created_at | 幂等 |
| `SlideDeck` | id, course_id, name, page_count, status | 8 页 |
| `SlidePage` | deck_id, page_no, image_url, thumb_url, width, height | 1600×900 |
| `VideoAsset` | id, name, duration_sec, url, checksum, format, width, height, fps, video_codec, audio_codec, subtitle_url, is_microcourse | 10 分钟 / 3 分钟 / 8 分钟微课（5–15 分钟）；1080p/25fps/H.264/AAC |
| `AssetSpec` | asset_id, width, height, fps, video_codec, audio_codec, subtitle_max_chars_per_line, spec_valid(bool), evidence_path, verified_at, verified_by | 打包期 ffprobe + 字幕校验；`spec_valid` 默认 false，只有真实执行并通过才为 true；失败阻断 |
| `VideoVersion` | id, video_id, version_no, url, checksum, created_at | 替换新增版本 |
| `VideoClip` | id, task_point_id, start_sec, end_sec, effective_sec, updated_at | 0≤start<end≤duration |
| `LearningRecord` | id, student_id, task_point_id, video_version_id, event(start/play/pause/resume/end), position_sec, created_at | 12 条基线 |
| `Score` | id, student_id, task_point_id, score, max_score, graded_at, source | 8 条基线；替换不重算 |

#### 教学运行

| 实体 | 关键字段 | 约束 |
|---|---|---|
| `AttendancePolicy` | id, course_id, scene_enter(bool), video_nodes(json), strategy(interval/random), interval_sec, random_range, failure_policy(continue_with_exception/block) | 可配置 |
| `AttendanceRecord` | id, student_id, course_id, scene, captured_at, image_path, result(matched/failed), source(preset/camera_preview), strategy, note | 12 条基线；默认预置图 |
| `PracticeScenario` | id, course_id, title, topic, template, status, layout_json | 1 个 |
| `AgentRole` | id, scenario_id, name, persona, greeting | 1 个 |
| `DialogTurn` | id, scenario_id, student_id, turn_no, role, content, mode(text/voice), context_tag | 6 组情境 |
| `Rubric` | id, scenario_id, dimensions[{key,name,max}], total | 四维，合计 100 |
| `RubricScore` | id, scenario_id, student_id, dimension_scores, total, feedback, created_at | 结束后生成 |
| `BoothAsset` | id, name, category, url, tags | 库 ≥500；场景用 60 |
| `BoothLayout` | scenario_id, items[{asset_id,x,y,scale,rotation}] | 可保存还原 |
| `InteractiveTask` | id, scenario_id, type(quiz/connect), config_json, status | 两类 |

#### 考核与查重

| 实体 | 关键字段 | 约束 |
|---|---|---|
| `Question` | id, course_id, kp_id, type(single/multiple/judge), stem, options, answer, difficulty, fingerprint | 200 题；5 KP；3 题型 |
| `Paper` | id, course_id, name, set_no, question_count, repeat_rate_requested, repeat_rate_actual, repeat_rate_basis(cross_set/intra_set), shared_count, seed, status | 3 套；`repeat_rate_actual = shared_count/question_count`，必须等于请求值（不可达时请求被拒绝） |
| `PaperItem` | paper_id, question_id, order_no, score | 一题一座位 |
| `PaperDiff` | base_paper_id, target_paper_id, same_ids, unique_base_ids, unique_target_ids, symmetric_diff_ids, diff_definition(固定为 single_set_unique) | `diff = n-k` 指单套独有；`symmetric_diff = 2(n-k)`；`same+diff=n`（I-29）；`diff_definition` 不允许改为 symmetric |
| `Exam` | id, course_id, paper_id, name, ip_allowlist, access_code, start_at, end_at, status | IP/考试码 |
| `ExamSession` | id, exam_id, student_id, started_at, submitted_at, status | 单会话 |
| `ProctorEvent` | id, session_id, type(capture/switch_screen/face), at, payload | 可检索 |
| `AnswerSheet` | id, exam_id, student_id, images[], status, total_score | 3 份 |
| `Annotation` | id, sheet_id, image_index, x, y, w, h, color, note, author_id | 归一化 0–1 |
| `Grade` | id, sheet_id, question_id, score, comment, graded_by, graded_at | 保存可追溯 |
| `PeerAssignment` | id, course_id, name, assigned_reviewers, submitted_reviewers | 参与率 |
| `PeerWeight` | course_id, teacher_weight, student_weight, participation_weight | 合计 100 |
| `PeerReview` | id, assignment_id, reviewer_id, reviewee_id, score, comment | 互评记录 |
| `Assignment` | id, course_id, title, student_id, content, file_url | 3 份 |
| `DedupReport` | id, assignment_id, library, overall_rate, segment_rates, status, checked_at | 5 库结果 |
| `DedupHit` | id, report_id, sentence, start_offset, end_offset, source_type, source_title, source_snippet, rate | 逐句命中 |

#### 学习分析

| 实体 | 关键字段 | 约束 |
|---|---|---|
| `Student` | id, name, student_no, class_id, account_id | 40 人；A/B 映射 |
| `Enrollment` | student_id, course_id, class_id | 课程成员 |
| `MetricSnapshot` | course_id, class_id, metric_key, value, scope_json, period, computed_at | 可复算 |
| `Warning` | id, course_id, student_id, metric, value, threshold, status, created_at | 2 条 |
| `Notification` | id, warning_id, channel(inapp), title, body, status, sent_at | 下发记录 |
| `AnalysisDimension` | id, course_id, name, expression, created_by | 自定义维度 |
| `ImportBatch` | id, course_id, file_name, status, row_errors, imported_count | 全量成功或回滚 |

#### 科研

| 实体 | 关键字段 | 约束 |
|---|---|---|
| `Literature` | id, title, authors, language, page_count, file_url, has_text_layer | 2 篇，≤20 页 |
| `LiteraturePage` | literature_id, page_no, text, width, height | 文本层 |
| `WordCloudTerm` | literature_id, category(person/org/place), term, count, pages[], rects[] | 三类 |
| `LiteratureSummary` | literature_id, chapter, summary, key_points | 按章节 |
| `GeneratedQuiz` | literature_id, chapter, type, stem, options, answer, difficulty | 可筛选 |
| `StarChain` | id, name, type(team/personal), owner_id, published, subscriber_ids | 4 条 |
| `ChainMessage` | id, chain_id, user_id, content, created_at | 订阅者可对话 |
| `ChainResource` | id, chain_id, type(file/url/search/refmanager), title, url, metadata | 4 种加入方式 |
| `TranslationSegment` | literature_id, page_no, para_no, source, target | 逐段对照 |
| `Poster` | id, title, layout_json, image_url, pdf_url | 可导出 |
| `Deliverable` | id, type(report/deck/lesson_plan), title, content, file_url, status | 3 份 |
| `Job` | id, type, status(queued/running/succeeded/failed), progress, result, owner_id | 并行独立 |

#### 合规、展厅与交付证据

| 实体 | 关键字段 | 约束 |
|---|---|---|
| `ExhibitionBoard` | id, course_id, title, description, narration_url, image_url, zone(path/free), path_order, x, y, z | 目标总数 ≥40；`path_order` 仅 4 块；导览只走 path 区；40/4 为目标值，实测计数须由真实记录统计 |
| `BenchmarkCourse` | id, name, school, url, dimensions[{content,resource,teaching,tech}], note | ≥5 门；四维；仅交付报告/只读页，不占演示 |
| `AiGenerationMeta` | id, entity_type, entity_id, source(live/cached), prompt_hash, generated_at, ai_generated(bool) | AI 内容必须 `ai_generated=true`；来源可见 |
| `ReviewRecord` | id, ai_generation_id, status(pending/approved/rejected), reviewer_id, reviewed_at, comment | 发布/计分前必须 approved；驳回需原因 |
| `SsoIdentity` | id, user_id, provider, subject, email, last_login_at | 不存第三方口令；映射失败拒绝登录并提示 |
| `AcademicSyncJob` | id, type(course/enrollment/grade), mode(manual/scheduled), status, started_at, finished_at, stats, error | 幂等；失败可重试；字段/频率待 Q-17 |
| `ComplianceEvidence` | id, code(CMP-01～06/DATA-29/30), title, status(provided/pending/not_applicable), evidence_path, owner, note, updated_at | 种子默认 `pending`、`evidence_path=null`；未取得只能 pending；不得写“已通过” |
| `TenderResponseItem` | id, tier(star/important/general/demo), clause_no, requirement_text, response, deviation, score, note | `clause_no/requirement_text` 未取得时留空并标“待核对”；不得编造 |

### 6.4 数据不变量（实现与测试必须校验）

| 编号 | 不变量 |
|---|---|
| I-01 | 8 形态切换前后 `GraphNode`/`GraphEdge` 的数量、ID 集合、名称集合完全一致 |
| I-02 | 每个 `GraphNode.source_kp_id` 若存在，必须指向本课程知识点；任务点 `generated_from_node_id` 可反查 |
| I-03 | `Project.project_key` 唯一且非空；`TaskPoint → Task → Project` 链路完整，无跨课程引用 |
| I-04 | 27 个任务点类型均属 {video, doc, quiz, homework}；12 个闯关任务点必须是 27 的子集 |
| I-05 | `TierRule` 区间两两不重叠；`[min,max)`，最后一档 `max` 含 100；边界分数归属唯一 |
| I-06 | 选学任务点不计入闯关条件与完成率分母；页面口径标注“不含选学” |
| I-07 | `VideoClip.effective_sec = end_sec - start_sec`；`0 ≤ start < end ≤ duration` |
| I-08 | 替换视频只新增 `VideoVersion` 并切换 `current_version_id`；历史 `LearningRecord`/`Score` 不更新、不删除 |
| I-09 | `Paper` 内题干指纹不得重复；`k = question_count × repeat_rate_requested` 必须为整数；`repeat_rate_actual = k / question_count` 必须与请求值完全一致；不可整除时返回 `REPEAT_RATE_UNREACHABLE`，不得静默四舍五入或截断；`PAPER_BANK_INSUFFICIENT` 只用于题库容量不足。 |
| I-10 | 互评三项权重之和 = 100%；总分可由三项分与权重复算 |
| I-11 | `DedupReport.overall_rate` 可由命中句字符数/总字符数复算；切换库后重算而非改旧值 |
| I-12 | 看板指标可由 `LearningRecord`/`Score` 复算；学生档案与班级汇总一致 |
| I-13 | 预警名单 = 综合成绩低于阈值的在册学生；阈值变化后实时重算 |
| I-14 | 一门课程的数据不得出现在另一门课程上下文；所有查询必须带 `course_id` 过滤 |
| I-15 | 抓拍记录 `source=preset` 时页面必须显示“演示数据”；不得伪装为真实摄像头结果 |
| I-16 | AI 结果 `source=cached` 时必须标注“缓存结果”；不得把缓存输出标为实时生成 |
| I-17 | 所有列表查询分页稳定排序（`updated_at desc, id asc`），避免翻页重复/遗漏 |
| I-18 | 重置后所有计数回到种子基线，且 `seed_version` 与资产清单校验一致 |
| I-19 | 全平台演示计数只能来自同一常量：14 项现场演示 + 学情看板 1 项非演示；学情看板不得计入 ●16 分或 14 项清单 |
| I-20 | 展厅展板总数 ≥40，其中 `path_order` 非空的路径展板恰为 4 块；导览路径只经过 4 块；两数分别统计、不得互相替代 |
| I-21 | 微课时长 ∈ [300, 900] 秒；3 分钟富媒体视频与微课为不同资产，时长不等于可互相冒充 |
| I-22 | 演示视频规格 = 1920×1080 / 25fps / H.264 / AAC；字幕每行 ≤14 字；规格校验失败阻断资产打包 |
| I-23 | 任何 AI 生成/辅助生成内容必须 `ai_generated=true` 且页面显示“AI 生成”；进入成绩/发布前 `ReviewRecord.status=approved` |
| I-24 | 学习数据、作答、抓拍、文献内容不得进入第三方模型训练/微调调用；如启用第三方模型，训练开关必须为关闭且有配置证据 |
| I-25 | 全站仅 HTTPS/TLS 1.2+ 可访问业务接口；HTTP 必须跳转；不存在明文传输账号/成绩/抓拍/文献 |
| I-26 | 演示数据与学习记录默认存于本地/采购人指定环境，不上传公有云、不出境；上传/外链白名单为空 |
| I-27 | 合规证据状态只能是 `provided/pending/not_applicable`；`pending` 在页面与交付材料中显示“待提供/待测评/待联调”，不得显示“已通过” |
| I-28 | 统一认证登录必须映射到本地用户；映射失败拒绝登录；教务同步任务幂等，重复执行不产生重复课程/选课/成绩 |
| I-29 | `PaperDiff.diff = question_count - shared_count`（单套独有题数）；`symmetricDiff = 2 × diff`；`uniqueToBase = uniqueToTarget = diff`；`same + diff = question_count`；API、页面文案与 AC-32 断言必须引用同一字段，不得用 `diff` 同时表示单套独有与对称差 |
| I-30 | `ComplianceEvidence` 种子默认 `pending`、`evidence_path=null`；`AssetSpec.spec_valid` 默认 `false`；`ExhibitionBoard` 的实测 `totalBoards` 默认 `0`、`pathComplete=false`；40 块/8 分钟/1080p 等是**目标值**，只有真实生成/真实执行并通过后才可写入实测字段或展示“已满足” |

### 6.5 种子数据基线

| 编号 | 数据 | 设计规格 | 关键约束 |
|---|---|---|---|
| DATA-01 | 主课 | `COURSE-CSI-001`《刑事侦查学》 | 1 门；侦查学院 |
| DATA-02 | 课程壳 | `COURSE-CSI-SHELL` | 仅章节结构；Q-02 条件项 |
| DATA-03 | 章节/知识点 | 5 章、12 节、64 个知识点；最大层级 4 | 图谱 82 节点、93 边 |
| DATA-04 | 图谱形态 | 8 种 | 共用同一数据 |
| DATA-05 | 问题图谱 | 1 核心 + 5 子问题 + 5 标准答案 | 可编辑 |
| DATA-06 | 岗位图谱 | 1 岗位群 / 1 岗位 / 3 项目 / 9 任务 / 27 任务点 | 见 §6.6 |
| DATA-07 | 任务点类型 | video 8、doc 9、quiz 6、homework 4 | 合计 27 |
| DATA-08 | 闯关分组 | 3 组（每组 4 个闯关任务点）、2 套分层 | 12 为 27 子集 |
| DATA-09 | 展厅 | 简介 300 字、图片 3 张、片花 1 段（60s）、4 块导览路径展板 + 文字/旁白；总展板 40 见 DATA-26 | 桌面 + 移动 |
| DATA-10 | 知识库文档 | 3 份（22/18/16 切片，共 56） | 已校订；页码完整 |
| DATA-11 | 知识库问答 | 6 组 | 均带引用 |
| DATA-12 | 公共库 | 520 条 | 学科/专业可筛 |
| DATA-13 | 富媒体 | 8 页幻灯片、3 分钟视频、1 份图文+测验章节 | 预渲染幻灯片 |
| DATA-14 | 视频任务点 | TP-001，10:00；1 条片段；12 条记录；8 条成绩 | 替换不变 |
| DATA-15 | 3D 模型 | 3 个精模型 × 8 热点；模型库 120 个 | ≥100 |
| DATA-16 | 考勤 | 2 学生；12 条历史抓拍 | 场景/时间可检索 |
| DATA-17 | AI 实践 | 1 智能体、6 组对话、四维评分、60 项布展素材（库 520） | 评分可复算 |
| DATA-18 | 题库 | 200 题；5 KP × 40；单选 100/多选 50/判断 50 | 指纹唯一 |
| DATA-19 | 手写答卷 | 3 份图片 + 批注示例 | 归一化坐标 |
| DATA-20 | 作业 | 3 份；5 库结果 | 含 0 命中样本 |
| DATA-21 | 学情 | 40 名学生；2 名预警（STU-02 55.2、STU-31 57.8） | 与记录一致 |
| DATA-22 | 文献 | 2 篇（中文 18 页、英文 16 页）+ 问答/词云/摘要/试题 | 自制示例，带文本层 |
| DATA-23 | 星链 | 4 条（2 团队/2 个人）、8 篇文献条目（含 LIT-001/002 精读）、1 套图谱、1 张海报、3 份成果 | 引用可追溯 |
| DATA-24 | 账号 | 1 教师 `T-01`、2 学生 `STU-01`（A）/`STU-02`（B） | 默认无课程管理员 |
| DATA-25 | 时长 | 主线 ≤25:00 | 计时埋点 |
| DATA-26 | 展厅展板总量 | **目标** 40 块：4 块导览路径（`path_order=1..4`）+ 36 块自由展区；每块含标题/文字说明，路径展板另含旁白 | ≥40；两数分开统计；**目标值不等于已生成值**，未生成时实测 `totalBoards=0`（Q-14） |
| DATA-27 | 微课 | 1 段 8:00（480s）微课，落在 5–15 分钟区间；与 3 分钟富媒体视频并存 | 独立资产；`is_microcourse=true`（Q-15） |
| DATA-28 | 对标课程 | 5 门同类课程 × 内容/资源/教学/技术四维，含来源与说明 | 交付报告/只读页；不新增演示（Q-16） |
| DATA-29 | 视频规格 | **目标** 1920×1080、25fps、H.264、AAC；3 分钟/8 分钟/10 分钟视频统一 | 打包期 ffprobe 校验；未执行时 `specValid=false`，实测字段为 null |
| DATA-30 | 字幕 | SRT/WebVTT，每行 ≤14 个汉字（英文按等效宽度，口径待确认） | 校验失败阻断打包 |
| DATA-31 | 培训 | ≥4 次培训 + 1 次工作坊（对象/时长/形式待 Q-18） | 服务交付，不在软件内造模块 |
| DATA-32 | 售后 | 3 年；修改量 ≤15%（分母待 Q-18） | 承诺函/SLA + 变更记录模板 |
| DATA-33 | 合规证据包 | CMP-01～06 六类证据 + DATA-29/30 规格记录；状态 provided/pending/not_applicable | 种子全部 pending、路径 null；未取得只写 pending |
| DATA-34 | 课程材料 | 1 套（教学大纲、教案、课件、案例集） | 设计扩展编号；门户/内容资源；随资产包本地化 |

> 数据中的姓名、学号、答卷、抓拍均为虚构或自制演示素材；文献为自制示例文献，避免版权风险。

### 6.6 岗位任务结构（3 项目 / 9 任务 / 27 任务点）

| 项目 | 任务 | 任务点（类型） |
|---|---|---|
| PROJ-01 现场处置 | TASK-01 接警与初查 | TP-001 视频、TP-002 文档、TP-003 测验 |
| PROJ-01 现场处置 | TASK-02 现场保护 | TP-004 文档（选学）、TP-005 视频、TP-006 测验 |
| PROJ-01 现场处置 | TASK-03 现场勘查 | TP-007 文档、TP-008 作业、TP-009 视频 |
| PROJ-02 侦查取证 | TASK-04 询问取证 | TP-010 视频、TP-011 文档、TP-012 测验 |
| PROJ-02 侦查取证 | TASK-05 勘验检查 | TP-013 文档（选学）、TP-014 视频、TP-015 作业 |
| PROJ-02 侦查取证 | TASK-06 证据固定 | TP-016 文档、TP-017 测验、TP-018 视频 |
| PROJ-03 案件侦破 | TASK-07 案情分析 | TP-019 视频、TP-020 文档、TP-021 测验 |
| PROJ-03 案件侦破 | TASK-08 抓捕 | TP-022 作业、TP-023 视频、TP-024 文档 |
| PROJ-03 案件侦破 | TASK-09 移诉 | TP-025 文档、TP-026 测验、TP-027 作业 |

**闯关映射（12 个，均为 27 的子集）**

| 分组 | 闯关任务点 | `requiredCompletionRate` | `requiredAvgScore` | 说明 |
|---|---|---|---|---|
| TG-01 基础认知 | TP-001、TP-002、TP-003、TP-005 | 1.0 | 0 | 组内必做完成率 100% 解锁 TG-02；初始完成 TP-001/TP-002 |
| TG-02 取证技能 | TP-010、TP-011、TP-012、TP-014 | 1.0 | 0 | 组内必做完成率 100% 解锁 TG-03 |
| TG-03 综合侦破 | TP-019、TP-020、TP-021、TP-023 | 1.0 | 0 | 最后一组，无后续门禁 |

- **分数条件基线（N-03）**：演示两条门禁均设 `requiredAvgScore=0`，即只按完成率判定，不依赖未定义的任务点分数基线；若产品将 `requiredAvgScore` 设为 >0，未评分任务点按 0 计并在页面标注，且须先补充分数基线后再启用。条件边界含等号：完成率/平均分**大于等于**条件即解锁。
- **选学与门禁的可观察性（N-02）**：TP-004、TP-013 默认不进入门禁。为让 AC-16 可现场观察，演示脚本把 **TG-01 门禁点 TP-005** 临时切换为选学：分母由 4 变 3（已完成 2/3），页面显示“不含选学”；随后恢复必做，分母回到 4。门禁点总数仍为 12，不新增/删除任务点。
- 初始种子：TG-01 完成 TP-001、TP-002（2/4），TG-02 锁定；现场完成 TP-003、TP-005 两个后 4/4 自动解锁，用于 AC-15；该过程与 AC-16 的临时选学切换互不改变最终基线。
- 分层集合：
  - 低分区间 `[0,60)`：`TIER-LOW` = {TP-015, TP-025, TP-026}
  - 高分区间 `[60,100]`：`TIER-HIGH` = {TP-016, TP-017, TP-027}
  - 学生 A（88.5）进入高分集合；学生 B（55.2）进入低分集合；60 分归属高分集合。

### 6.7 数据派生与复算

| 指标 | 派生公式 | 数据源 |
|---|---|---|
| 任务完成率 | 已完成必做任务点数 ÷ 必做任务点总数（不含选学） | `TaskPointProgress` |
| 班级平均分 | Σ学生综合成绩 ÷ 在册学生数（40） | `Score` / `Grade` |
| 成绩分布 | 分段 `[0,60)`、`[60,70)`、`[70,80)`、`[80,90)`、`[90,100]` 人数 | `Score` |
| 知识点薄弱项 | 该知识点关联题目得分率升序；取前 5 | `Grade` / `Question.kp_id` |
| 预警 | 综合成绩 < 阈值（默认 60，可配），在册学生 | `Score` + `SystemConfig` |
| 视频有效时长 | `end_sec - start_sec` | `VideoClip` |
| 查重总体相似度 | 命中字符数 ÷ 有效字符总数 ×100%，1 位小数 | `DedupHit` |
| 互评总分 | `T×wT + S×wS + P×wP`，权重和 100% | `PeerWeight` / `PeerReview` |
| 展厅展板总数 | `count(ExhibitionBoard)`；路径展板数 `count(path_order != null)`；两值分别展示 | `ExhibitionBoard` |
| 微课时长 | `duration_sec`；校验 `300 ≤ duration_sec ≤ 900` | `VideoAsset` |
| AI 审核通过率 | `approved / (approved + rejected + pending)`，页面标注口径 | `ReviewRecord` |
| 合规证据完成度 | `provided / (provided + pending)`，`not_applicable` 单列，不计入分子分母 | `ComplianceEvidence` |

> 所有统计页面必须展示口径与时间范围；口径变化（如“不含选学”）需在同一视觉层级标注。

---

## 7. 接口与数据契约

### 7.1 通用约定

| 项 | 约定 |
|---|---|
| 基础路径 | `/api`；静态资源由同源 `/assets` 提供 |
| 内容类型 | `application/json; charset=utf-8`；上传为 `multipart/form-data` |
| 鉴权 | HttpOnly Cookie 会话；写操作校验 `Origin`；单账号单会话；支持 SSO 登录映射（CMP-06） |
| 传输 | 仅 HTTPS/TLS 1.2+；HSTS；HTTP 301；禁止明文传输账号/成绩/抓拍/文献（CMP-02） |
| 安全头 | `Strict-Transport-Security`、`X-Content-Type-Options: nosniff`、`Referrer-Policy`、CSP `default-src 'self'` |
| 数据治理 | 学习数据/作答/抓拍/文献不用于第三方训练；第三方模型调用须关闭训练并记录配置（CMP-03） |
| 课程上下文 | 路径显式携带 `:cid`；服务端校验用户是否为该课程成员 |
| 成功响应 | `{ "data": <T>, "meta"?: { "page": 1, "pageSize": 20, "total": 40 } }` |
| 错误响应 | `{ "error": { "code": "...", "message": "...", "details"?: {...}, "traceId": "..." } }` |
| 分页 | `page` 从 1 开始，`pageSize` 默认 20、最大 100 |
| 排序 | `sort=field:asc 或 desc`；默认 `updated_at:desc,id:asc` |
| 时间 | 传输 ISO 8601（含时区）；展示 `Asia/Shanghai` |
| 幂等 | 生成/同步/替换/重置支持 `Idempotency-Key`，24h 内重放返回首次结果 |
| 并发 | 可编辑实体带 `version`；保存传 `If-Match: <version>`，冲突返回 409 `STALE_VERSION` |
| 请求追踪 | 响应头 `X-Request-Id`；错误体 `traceId` 与本地日志一致 |
| 长任务 | 返回 `202` + `jobId`；通过 `/api/research/jobs/:id` 或 SSE 查询 |
| 降级 | 外部依赖失败返回 200 + `meta.degraded=true` + `meta.reason`，不阻断主线；不可降级时 503 |

### 7.2 错误码

| HTTP | code | 含义 | 前端处理 |
|---|---|---|---|
| 400 | `BAD_REQUEST` | 参数缺失/格式错误 | 行内提示 |
| 401 | `AUTH_REQUIRED` | 未登录/会话过期 | 跳登录并回原页 |
| 403 | `FORBIDDEN` | 角色/归属不允许 | 提示所需角色 |
| 403 | `TASKPOINT_LOCKED` | 任务点/分组未解锁 | 展示锁定条件与进度 |
| 404 | `NOT_FOUND` | 对象不存在或跨课程 | 空态 + 返回列表 |
| 409 | `CONFLICT` | 状态冲突（重复同步、重复提交） | 提示并刷新 |
| 409 | `STALE_VERSION` | 并发编辑冲突 | 展示差异，要求刷新 |
| 422 | `VALIDATION_FAILED` | 业务校验失败（字段级） | 字段级错误 |
| 422 | `REPEAT_RATE_UNREACHABLE` | 当前题量/题库约束下重复率无法精确表达（`k=n×r` 非整数） | 显示粒度、最近可达值、可选题量；不静默取整 |
| 422 | `PAPER_BANK_INSUFFICIENT` | 题库容量不足以生成所需套数（所需去重题量 > 题库） | 显示所需题量/题库量与最大可行题量 |
| 422 | `WEIGHT_SUM_INVALID` | 互评权重不等于 100% | 高亮权重输入 |
| 422 | `IMPORT_ROW_ERROR` | 导入行级错误 | 下载错误行，不部分写入 |
| 422 | `CLIP_RANGE_INVALID` | 片段越界/倒置/过短 | 时间轴标红 |
| 422 | `ASSET_SPEC_INVALID` | 视频规格/字幕行宽/微课时长不合规 | 显示具体规格与修复建议 |
| 422 | `AI_REVIEW_REQUIRED` | AI 内容未人工审核即发布/计分 | 跳转审核；禁用发布 |
| 409 | `ACADEMIC_SYNC_CONFLICT` | 教务同步数据冲突/重复 | 展示差异与跳过/覆盖选项 |
| 503 | `SSO_UNAVAILABLE` | 统一认证不可用 | 提示改用本地演示账号；记录降级 |
| 403 | `TLS_REQUIRED` | 非 HTTPS 访问业务接口 | 跳转 HTTPS；不返回业务数据 |
| 429 | `RATE_LIMITED` | 频繁请求 | 倒计时重试 |
| 500 | `INTERNAL_ERROR` | 未预期错误 | 错误页 + traceId |
| 503 | `DEPENDENCY_UNAVAILABLE` | 不可降级依赖 | 提示稍后重试 |

### 7.3 接口清单（按领域）

> 下表为契约基线；未列出的纯 CRUD 按同一约定实现。所有路径默认前缀 `/api`，`:cid` 为课程 ID。

#### 7.3.1 认证、课程与系统

| 方法 | 路径 | 用途 | 角色 |
|---|---|---|---|
| POST | `/auth/login` | 登录，建立会话 | 公开 |
| GET | `/auth/sso/start` | 跳转统一身份认证（OIDC/Mock） | 公开 |
| GET | `/auth/sso/callback` | 认证回调，映射本地用户并建会话 | 公开 |
| POST | `/auth/logout` | 退出并清理会话 | 登录 |
| GET | `/auth/me` | 当前用户、角色、可访问课程 | 登录 |
| GET | `/courses` | 课程列表 | 登录 |
| GET | `/courses/:cid/context` | 课程名、工作区、模块、权限、版本、演示属性 | 成员 |
| GET | `/courses/:cid/nav` | 左导航与可见模块（含学情看板“非演示”标签） | 成员 |
| GET | `/health` | 健康检查（DB/资产/TLS/适配器/证据包） | 本地 |
| GET | `/courses/:cid/events` | SSE：规则/记录/任务/预警变更 | 成员 |
| GET | `/admin/demo/status` | 种子版本、计数、资产校验、规格校验 | 维护令牌 |
| POST | `/admin/demo/reset` | 重置到演示基线 | 维护令牌 |
| GET | `/admin/compliance/evidence` | 合规证据清单与状态（CMP-01～06） | 维护/证据只读 |
| GET | `/admin/compliance/tender-response` | ★/▲/一般/● 响应表（条款未取得时空列 + 待核对） | 维护 |
| POST | `/admin/integration/academic-sync` | 手动触发教务同步（幂等） | 维护 |
| GET | `/admin/integration/academic-sync/:jobId` | 同步状态/统计/错误 | 维护 |

#### 7.3.2 知识图谱

| 方法 | 路径 | 用途 | 角色 |
|---|---|---|---|
| GET | `/courses/:cid/graphs` | 图谱列表 | 教师/管理员 |
| POST | `/courses/:cid/graphs/generate` | AI 生成（可缓存） | 教师 |
| POST | `/courses/:cid/graphs/import` | 导入 JSON/Excel | 教师 |
| POST | `/courses/:cid/graphs/from-chapters` | 章节一键转化并关联资源 | 教师 |
| GET | `/courses/:cid/graphs/:gid` | 图数据（节点/边/统计） | 成员 |
| PUT | `/courses/:cid/graphs/:gid/nodes/:nid` | 编辑节点名称/层级/样式 | 教师 |
| POST | `/courses/:cid/graphs/:gid/nodes` | 新增节点 | 教师 |
| DELETE | `/courses/:cid/graphs/:gid/nodes/:nid` | 删除节点（有子节点需确认/迁移） | 教师 |
| POST | `/courses/:cid/graphs/:gid/edges` | 新增关系 | 教师 |
| DELETE | `/courses/:cid/graphs/:gid/edges/:eid` | 删除关系 | 教师 |
| POST | `/courses/:cid/graphs/:gid/beautify` | 自然语言美化（样式） | 教师 |
| GET/PUT | `/courses/:cid/graphs/:gid/problem` | 问题图谱读写 | 教师 |
| POST | `/courses/:cid/graphs/:gid/sync/preview` | 跨课程同步差异预览 | 教师 |
| POST | `/courses/:cid/graphs/:gid/sync` | 执行全量/按章节同步 | 教师 |

#### 7.3.3 岗位能力、任务与规则

| 方法 | 路径 | 用途 | 角色 |
|---|---|---|---|
| GET | `/courses/:cid/competency/tree` | 五层树 + 计数 | 成员 |
| GET | `/courses/:cid/projects/:pid` | 项目详情（教师编辑态/学生学习态） | 成员 |
| GET | `/courses/:cid/tasks/:tid` | 任务详情（同上） | 成员 |
| GET | `/courses/:cid/taskpoints/:tpid` | 任务点详情（资源/规则/记录摘要） | 成员 |
| PUT | `/courses/:cid/taskpoints/:tpid` | 编辑任务点 | 教师 |
| POST | `/courses/:cid/taskpoints/:tpid/from-node` | 由图谱节点生成任务点 | 教师 |
| GET | `/courses/:cid/taskpoints/:tpid/chain` | 数据贯通链路（来源/引用） | 成员 |
| GET | `/courses/:cid/task-groups` | 3 组及进度 | 教师/管理员 |
| PUT | `/courses/:cid/task-groups/:gid/gate` | 配置组间闯关 | 教师 |
| PUT | `/courses/:cid/taskpoints/:tpid/elective` | 选学开关 | 教师 |
| GET/PUT | `/courses/:cid/tiers` | 分层规则与集合 | 教师 |
| GET | `/courses/:cid/students/:sid/learning-path` | 学生路径与分层结果 | 教师/本人 |
| GET | `/courses/:cid/students/:sid/groups/:gid/status` | 锁定/进度/条件 | 教师/本人 |

#### 7.3.4 门户与展厅

| 方法 | 路径 | 用途 | 角色 |
|---|---|---|---|
| GET/PUT | `/courses/:cid/portal` | 门户配置与发布状态 | 教师 |
| GET/PUT | `/courses/:cid/exhibition` | 展厅配置（模板/展板/音视频） | 教师 |
| GET/POST | `/courses/:cid/exhibition/boards` | 展板列表/新建（40 块，含 zone/path_order） | 教师 |
| PUT/DELETE | `/courses/:cid/exhibition/boards/:bid` | 编辑/删除展板；路径展板不得少于 4 块 | 教师 |
| GET | `/courses/:cid/exhibition/stats` | 展板总数、路径展板数、旁白/图文完整度 | 成员 |
| GET | `/courses/:cid/benchmarks` | 对标课程清单（≥5 门 × 四维；只读） | 教师/维护 |
| GET | `/courses/:cid/exhibition/assets` | 展厅素材清单 | 成员 |
| POST | `/courses/:cid/exhibition/events` | 导览/展板访问埋点（非验收数据） | 成员 |

#### 7.3.5 知识库

| 方法 | 路径 | 用途 | 角色 |
|---|---|---|---|
| POST | `/courses/:cid/kb/sync` | 一键同步（`mode=full 或 incremental`） | 教师 |
| GET | `/courses/:cid/kb/sync/status` | 同步状态、时间、差异 | 教师 |
| GET | `/courses/:cid/kb/documents` | 文档列表 | 教师 |
| POST | `/courses/:cid/kb/documents/import` | 上传文档（≤30） | 教师 |
| GET | `/courses/:cid/kb/documents/:did` | 文档详情 + 切片 | 教师 |
| PUT/DELETE | `/courses/:cid/kb/chunks/:chid` | 编辑/删除切片 | 教师 |
| POST | `/courses/:cid/kb/ask` | 依据切片问答 | 教师 |
| GET | `/courses/:cid/kb/public` | 公共库检索（学科/专业） | 教师 |
| POST/DELETE | `/courses/:cid/kb/public/:pid/subscribe` | 订阅/取消 | 教师 |

#### 7.3.6 富媒体、视频、3D

| 方法 | 路径 | 用途 | 角色 |
|---|---|---|---|
| GET | `/courses/:cid/decks` | 幻灯片列表 | 教师 |
| GET | `/courses/:cid/decks/:did` | 页清单 + 缩略图 | 成员 |
| GET | `/courses/:cid/decks/:did/pages/:pageNo` | 单页图片 | 成员 |
| PUT | `/courses/:cid/taskpoints/:tpid/page-range` | 电子书页码范围 | 教师 |
| POST/DELETE | `/courses/:cid/taskpoints/:tpid/quiz-blocks` | 章节测验块插入/移除 | 教师 |
| GET | `/courses/:cid/taskpoints/:tpid/quiz-responses` | 测验作答关联 | 教师 |
| POST | `/courses/:cid/media/recordings` | 在线录音上传 | 教师 |
| GET/POST | `/courses/:cid/media/microcourses` | 微课列表/新建（5–15 分钟校验） | 教师 |
| GET | `/courses/:cid/media/microcourses/:mcid` | 微课详情与规格 | 成员 |
| GET | `/courses/:cid/media/:mediaId/spec` | 资产规格（分辨率/帧率/编码/字幕）与校验结果 | 教师 |
| PUT | `/courses/:cid/taskpoints/:tpid/clip` | 保存视频片段 | 教师 |
| POST | `/courses/:cid/taskpoints/:tpid/video/replace` | 替换视频（新版本） | 教师 |
| GET | `/courses/:cid/taskpoints/:tpid/video/history` | 视频版本历史 | 教师 |
| GET | `/courses/:cid/taskpoints/:tpid/records` | 学习记录与成绩 | 教师/本人 |
| GET | `/courses/:cid/models` | 模型库（检索/分类） | 成员 |
| GET | `/courses/:cid/models/:mid` | 模型 + 热点 | 成员 |
| PUT | `/courses/:cid/models/:mid/hotspots` | 热点增删改 | 教师 |
| POST | `/courses/:cid/models/:mid/hotspots/detect` | 批量识别（模拟） | 教师 |
| POST | `/courses/:cid/models/:mid/embed` | 嵌入章节 | 教师 |

#### 7.3.7 考勤与实践

| 方法 | 路径 | 用途 | 角色 |
|---|---|---|---|
| GET/PUT | `/courses/:cid/attendance/policy` | 抓拍节点/策略/失败策略 | 教师 |
| POST | `/courses/:cid/attendance/capture` | 触发抓拍（含场景） | 学生 |
| GET | `/courses/:cid/attendance/records` | 按学生/时间/场景检索 | 教师/本人 |
| GET | `/courses/:cid/attendance/records/:rid/image` | 抓拍图（权限校验） | 教师/本人 |
| POST | `/courses/:cid/practice/scenarios` | 由主题生成场景 | 教师/学生 |
| GET | `/courses/:cid/practice/scenarios/:sid` | 场景、角色、评分规则 | 成员 |
| POST | `/courses/:cid/practice/scenarios/:sid/dialogs` | 发送对话/语音转写 | 学生 |
| POST | `/courses/:cid/practice/scenarios/:sid/finish` | 结束并评分 | 学生 |
| PUT | `/courses/:cid/practice/scenarios/:sid/layout` | 保存布展 | 教师/学生 |
| POST | `/courses/:cid/practice/scenarios/:sid/interactive-tasks` | 新增答题/连线 | 教师 |
| GET | `/courses/:cid/practice/assets` | 布展素材（≥500） | 成员 |

#### 7.3.8 考核与查重

| 方法 | 路径 | 用途 | 角色 |
|---|---|---|---|
| GET | `/courses/:cid/questions` | 题库筛选/分页 | 教师 |
| GET | `/courses/:cid/questions/stats` | 5 KP × 3 题型统计 | 教师 |
| POST | `/courses/:cid/papers/generate` | 一次生成多套 | 教师 |
| GET | `/courses/:cid/papers` | 试卷列表 | 教师 |
| GET | `/courses/:cid/papers/:pid` | 试卷题目 | 教师 |
| GET | `/courses/:cid/papers/:pid/diff` | 差异题清单 | 教师 |
| PUT | `/courses/:cid/exams/:eid/settings` | 指定 IP/考试码/监控 | 教师 |
| POST | `/courses/:cid/exams/:eid/start` | 开考（校验 IP/码） | 学生 |
| POST | `/courses/:cid/exams/:eid/proctor-events` | 抓拍/切屏/人脸事件 | 学生端 |
| GET | `/courses/:cid/exams/:eid/events` | 监控事件 | 教师 |
| GET | `/courses/:cid/answer-sheets` | 阅卷列表（按人/按题） | 教师 |
| GET | `/courses/:cid/answer-sheets/:sheetId` | 答卷与批注 | 教师 |
| PUT | `/courses/:cid/answer-sheets/:sheetId/grade` | 打分/评语 | 教师 |
| POST/DELETE | `/courses/:cid/answer-sheets/:sheetId/annotations` | 图片批注 | 教师 |
| GET/PUT | `/courses/:cid/peer/weights` | 互评三项权重 | 教师 |
| GET | `/courses/:cid/peer/assignments/:aid` | 互评任务与参与率 | 教师/学生 |
| POST | `/courses/:cid/peer/reviews` | 提交互评 | 学生 |
| GET | `/courses/:cid/assignments` | 作业列表 | 教师 |
| GET | `/courses/:cid/assignments/:aid/dedup` | 查重报告（按库） | 教师 |
| POST | `/courses/:cid/assignments/:aid/dedup/check` | 发起/重新检测 | 教师 |
| GET | `/courses/:cid/dedup/libraries` | 5 个比对库状态 | 教师 |
| GET | `/courses/:cid/dedup/:reportId/hits` | 逐句命中与来源 | 教师 |

#### 7.3.9 学情

| 方法 | 路径 | 用途 | 角色 |
|---|---|---|---|
| GET | `/courses/:cid/analytics/overview` | 平均分/完成率/分布/筛选 | 教师 |
| GET | `/courses/:cid/analytics/weak-points` | 薄弱知识点排序 | 教师 |
| GET | `/courses/:cid/analytics/warnings` | 预警名单与阈值 | 教师 |
| POST | `/courses/:cid/analytics/warnings/notify` | 一键下发督学通知 | 教师 |
| GET | `/courses/:cid/notifications` | 学生接收本人督学通知 | 学生 |
| GET | `/courses/:cid/analytics/students/:sid` | 学生档案 | 教师/本人 |
| GET/POST | `/courses/:cid/analytics/dimensions` | 自定义维度 | 教师 |
| POST | `/courses/:cid/analytics/imports` | 导入外部成绩表 | 教师 |
| GET | `/courses/:cid/analytics/imports/:iid` | 导入结果/行错误 | 教师 |

#### 7.3.10 科研

| 方法 | 路径 | 用途 | 角色 |
|---|---|---|---|
| GET | `/research/literatures` | 文献列表 | 教师 |
| GET | `/research/literatures/:lid` | 元数据 + 目录 | 教师 |
| POST | `/research/literatures/:lid/ask` | 默认/自问问答 | 教师 |
| GET | `/research/literatures/:lid/wordcloud` | 人物/机构/地名 | 教师 |
| GET | `/research/literatures/:lid/summary` | 按章节摘要 | 教师 |
| GET | `/research/literatures/:lid/concepts` | 概念脑图/Markdown | 教师 |
| GET | `/research/literatures/:lid/quizzes` | 按章节试题 + 筛选 | 教师 |
| GET | `/research/literatures/:lid/pages/:pageNo` | 原文预览/定位 | 教师 |
| GET | `/research/literatures/:lid/search` | 全文检索 | 教师 |
| GET | `/research/literatures/:lid/translation` | 逐段对照译文 | 教师 |
| GET/POST | `/research/chains` | 星链列表/新建 | 教师 |
| GET | `/research/chains/:chainId` | 详情、资源、消息 | 教师 |
| POST | `/research/chains/:chainId/publish` | 发布团队链 | 教师 |
| POST | `/research/chains/:chainId/subscribe` | 订阅 | 教师 |
| POST | `/research/chains/:chainId/messages` | 链内对话 | 订阅者 |
| POST | `/research/chains/:chainId/resources` | 4 种方式加资源 | 教师 |
| POST | `/research/digests` | 结构摘要/单篇/多篇速览 | 教师 |
| POST | `/research/graphs` | 多篇生成知识图谱 | 教师 |
| POST | `/research/posters` | 生成海报 | 教师 |
| GET | `/research/posters/:pid/export?format=png 或 pdf` | 导出海报 | 教师 |
| GET/PUT/DELETE | `/research/deliverables/:did` | 成果元数据/编辑/删除 | 教师 |
| GET | `/research/deliverables/:did/download` | 下载成果文件 | 教师 |
| GET/POST | `/research/jobs` | 并行任务列表/新建 | 教师 |
| GET | `/research/jobs/:jid` | 任务状态/结果 | 教师 |

#### 7.3.11 合规、接入与交付证据

| 方法 | 路径 | 用途 | 角色 |
|---|---|---|---|
| GET | `/compliance/profile` | 部署形态、数据流向、TLS/等保/AI 治理摘要（只读） | 维护/证据只读 |
| GET | `/compliance/evidence` | 证据清单（CMP-01～06、DATA-29/30）、状态与负责人 | 维护/证据只读 |
| POST | `/compliance/evidence/:code/verify` | 上传/登记证据并记录时间（不自动判“通过”） | 维护 |
| GET | `/compliance/tender-response` | ★12/▲19/一般 9 分/●14 项响应表；未取得条款显示“待核对” | 维护 |
| GET | `/compliance/ai-generations` | AI 生成内容清单、来源、审核状态 | 教师/维护 |
| POST | `/compliance/ai-generations/:id/review` | 人工审核（通过/驳回 + 评语） | 教师 |
| GET | `/integration/sso/metadata` | SSO 元数据/接口说明（不含密钥） | 维护 |
| GET/POST | `/integration/academic-sync` | 教务同步配置/触发（课程/选课/成绩） | 维护 |
| GET | `/integration/academic-sync/jobs/:id` | 同步任务状态、统计、失败明细 | 维护 |

### 7.4 关键契约示例

#### 7.4.1 图数据（8 形态共用）

```json
{
  "data": {
    "id": "GRAPH-CSI-01",
    "courseId": "COURSE-CSI-001",
    "name": "刑事侦查学知识图谱",
    "stats": { "nodeCount": 82, "edgeCount": 93, "maxLevel": 4 },
    "nodes": [
      { "id": "GN-0001", "name": "刑事侦查学", "level": 1, "parentId": null, "sourceKpId": null, "style": { "tone": "primary" } },
      { "id": "GN-0002", "name": "现场勘查", "level": 2, "parentId": "GN-0001", "sourceKpId": "KP-001", "style": { "tone": "default" } }
    ],
    "edges": [
      { "id": "GE-0001", "sourceId": "GN-0001", "targetId": "GN-0002", "relationType": "contains", "label": "包含" }
    ],
    "forms": ["direct", "network", "tree", "timeline", "ring", "matrix", "fishbone", "ladder"],
    "version": 7,
    "updatedAt": "2026-12-09T10:00:00+08:00"
  }
}
```

#### 7.4.2 任务点详情（学习态/编辑态共用）

```json
{
  "data": {
    "id": "TP-001",
    "name": "接警与初查要点",
    "type": "video",
    "projectId": "PROJ-01",
    "taskId": "TASK-01",
    "generatedFromNodeId": "GN-0012",
    "resource": { "id": "RES-001", "name": "接警处置流程", "type": "video" },
    "video": {
      "currentVersionId": "VV-002",
      "durationSec": 600,
      "clip": { "startSec": 30, "endSec": 570, "effectiveSec": 540 }
    },
    "rules": {
      "elective": false,
      "groups": ["TG-01"],
      "tierSets": [],
      "unlock": { "locked": false, "reason": null }
    },
    "records": { "learningRecordCount": 12, "scoreCount": 8 },
    "permissions": { "canEdit": true, "canLearn": false }
  }
}
```

#### 7.4.3 替换视频（保证历史不变）

```json
POST /api/courses/COURSE-CSI-001/taskpoints/TP-001/video/replace
{
  "newVideoId": "MEDIA-011",
  "expectedCurrentVersionId": "VV-002",
  "idempotencyKey": "replace-TP-001-20261209"
}
```

```json
{
  "data": {
    "taskPointId": "TP-001",
    "previousVersionId": "VV-002",
    "currentVersionId": "VV-003",
    "invariants": {
      "learningRecordCount": 12,
      "scoreCount": 8,
      "scoresUnchanged": true
    },
    "notice": "历史学习记录与成绩按原视频版本保留，不受本次替换影响。"
  }
}
```

> 服务端在事务中只更新 `current_version_id` 并新增版本记录；若任何历史记录/成绩被更新，事务失败并返回 500 `INTERNAL_ERROR`，由测试断言“替换前后计数与分值完全一致”（AC-24）。

#### 7.4.4 组卷（重复率精确判定与差异题唯一口径）

**定义与算法（REV-01/REV-02 修复）**

```text
n = questionCount                 // 单套题量；演示默认 20，允许 1..200
r = repeatRateRequested           // 0 或 1%..80%；UI 整数百分比，API 小数
bp = round(r * 10000)             // 万分比整数，避免浮点误差
k = n * bp / 10000                // 共同题数（必须为整数）
achievable = (n * bp) % 10000 == 0
if !achievable:
    return 422 REPEAT_RATE_UNREACHABLE
       { rateStep: 1/n, nearestBelow: floor(n*r)/n, nearestAbove: ceil(n*r)/n,
         requested: r, questionCount: n, availableBankCount, minNonZeroAchievableWithBank }
requiredDistinct = k + setCount * (n - k)   // 公共 k 题 + 每套独有 n-k 题
if requiredDistinct > availableBankCount:
    return 422 PAPER_BANK_INSUFFICIENT
       { requiredDistinct, availableBankCount, maxQuestionCount }
// 生成：公共区 shared(k) + 每套独立 unique(n-k)，随机顺序；种子保存
repeatRateActual = k / n          // 与请求值完全一致；不取整、不近似
intraSetDuplicate = 0             // 套内指纹校验，必须为 0
```

- **可设范围与校验**：输入控件接受 0 或 1–80 的整数百分比（API 接受对应小数）；任何值都可提交，服务端按上述规则判定。不可达时返回提示并保留用户输入，不自动改成 0%/5%、不禁用输入框；教师确认后才可改为最近可达值。
- **不静默取整**：`k` 非整数时直接拒绝，页面显示“当前题量粒度 1/n、最近可达值、可选题量/题库约束”，由教师确认后再提交；禁止把 1%/2% 变成 0%、把 3%–6% 变成 5% 后仍返回成功。
- **两层校验顺序**：先判“是否可精确表达”（`REPEAT_RATE_UNREACHABLE`），再判“题库是否够生成多套”（`PAPER_BANK_INSUFFICIENT`）；两个错误码不混用。
- **题库容量**：`availableBankCount` 为按 `kpIds/types` 过滤后的可用题数；演示基线全库 200 题、5 KP、3 套，`requiredDistinct ≤ availableBankCount`。例如 n=20、r=20% 时 `4+3×16=52`，可生成；n=100、r=20% 时 `20+3×80=260>200`，拒绝并提示最大可行题量。
- **1% 的可达性说明**：在 200 题库、3 套、公共区+独立区模型下，n=100 时 1% 需 `1+3×99=298` 道去重题，超出题库；n=20 时 1% 非整数。故 1% 属“可输入但不可达”，必须返回提示，不得伪造成功；当前题库下最小非零可达为 2%（n=50，`1+3×49=148`）。若产品要求 1% 必须成功生成，则需把题库扩到 ≥298 题或调整套数/题量，属需求基线变更，须新裁决；本设计不擅自扩大 200 题题库。
- **Q-10 标注**：重复率定义仍待产品确认；演示主指标为跨套两两重合率 `k/n`，套内重复率并列展示为校验值。页面公式旁标注“暂定口径（Q-10 待确认）”，不写成已确认。

**成功响应示例（n=20、r=20%、3 套）**

```json
POST /api/courses/COURSE-CSI-001/papers/generate
{
  "questionCount": 20,
  "setCount": 3,
  "repeatRate": 0.20,
  "repeatRateBasis": "cross_set",
  "kpIds": ["KP-001", "KP-002", "KP-003", "KP-004", "KP-005"],
  "types": ["single", "multiple", "judge"],
  "seed": 20261209
}
```

```json
{
  "data": {
    "papers": [
      { "id": "PAPER-A", "setNo": 1, "questionCount": 20 },
      { "id": "PAPER-B", "setNo": 2, "questionCount": 20 },
      { "id": "PAPER-C", "setNo": 3, "questionCount": 20 }
    ],
    "repeatRateRequested": 0.20,
    "repeatRateActual": 0.20,
    "sharedCount": 4,
    "repeatRateBasis": "cross_set",
    "formula": "跨套共同题数 ÷ 单套题量 = 4 ÷ 20",
    "diffDefinition": "diff = n - k（单套中不与该套共享的题数）；symmetricDiff = 2 × diff（两套对称差）",
    "pairwise": [
      { "pair": ["PAPER-A", "PAPER-B"], "same": 4, "diff": 16, "uniqueToBase": 16, "uniqueToTarget": 16, "symmetricDiff": 32 },
      { "pair": ["PAPER-A", "PAPER-C"], "same": 4, "diff": 16, "uniqueToBase": 16, "uniqueToTarget": 16, "symmetricDiff": 32 },
      { "pair": ["PAPER-B", "PAPER-C"], "same": 4, "diff": 16, "uniqueToBase": 16, "uniqueToTarget": 16, "symmetricDiff": 32 }
    ],
    "seed": 20261209
  }
}
```

> 页面严格显示“共同 4 题；每套独有 16 题；两套合计差异 32 题（对称差）”。AC-32 断言 `same=4`、`diff=16`、`symmetricDiff=32`；不得只写“差异 16/32”而不注明定义。

**不可达响应示例（n=20、r=1%）**

```json
{
  "error": {
    "code": "REPEAT_RATE_UNREACHABLE",
    "message": "单套 20 题时重复率粒度为 5%（1 题），1% 无法精确表达，请改为 0% 或 5%。",
    "details": {
      "requested": 0.01,
      "questionCount": 20,
      "setCount": 3,
      "availableBankCount": 200,
      "rateStep": 0.05,
      "nearestBelow": 0,
      "nearestAbove": 0.05,
      "minNonZeroAchievableWithBank": 0.02,
      "minNonZeroAchievableQuestionCount": 50
    },
    "traceId": "req-..."
  }
}
```

**AC-32 数值矩阵（题量 n / 重复率 r / 套数 3）**

| 用例 | n | r | 期望 | k | same | diff | symmetricDiff | requiredDistinct |
|---|---|---|---|---|---|---|---|---|
| 0% | 20 | 0 | 成功 | 0 | 0 | 20 | 40 | 60 |
| 1% | 20 | 0.01 | `REPEAT_RATE_UNREACHABLE`（粒度 5%，最近 0/5%） | — | — | — | — | — |
| 2% | 20 | 0.02 | `REPEAT_RATE_UNREACHABLE`（当前题量粒度 5%；改 n=50 才可达） | — | — | — | — | — |
| 3% | 20 | 0.03 | `REPEAT_RATE_UNREACHABLE`（粒度 5%，最近 0/5%） | — | — | — | — | — |
| 20% | 20 | 0.20 | 成功 | 4 | 4 | 16 | 32 | 52 |
| 80% | 20 | 0.80 | 成功 | 16 | 16 | 4 | 8 | 28 |
| 2% | 50 | 0.02 | 成功 | 1 | 1 | 49 | 98 | 148 |
| 1% | 100 | 0.01 | `PAPER_BANK_INSUFFICIENT`（需 298>200；虽有整数 k=1） | 1 | — | — | — | 298 |
| 20% | 100 | 0.20 | `PAPER_BANK_INSUFFICIENT`（需 260>200；最大可行 75 题） | 20 | — | — | — | 260 |

> 上表是**验证设计断言**，不是已执行的测试结果；测试节点须按此表逐行执行并保存真实响应。`requiredDistinct = k + 3(n-k)`。

#### 7.4.5 查重报告

```json
{
  "data": {
    "reportId": "DEDUP-0001",
    "assignmentId": "ASG-001",
    "library": "ALL",
    "overallRate": 32.4,
    "segmentRates": [
      { "segment": 1, "rate": 41.2 },
      { "segment": 2, "rate": 18.0 }
    ],
    "hits": [
      {
        "sentence": "现场勘查应当及时、全面、细致、客观。",
        "startOffset": 120,
        "endOffset": 141,
        "sourceType": "book",
        "sourceTitle": "侦查学原理（示例库）",
        "sourceSnippet": "现场勘查应当及时、全面、细致、客观……",
        "rate": 100.0
      }
    ],
    "checkedAt": "2026-12-09T10:20:00+08:00",
    "degraded": false
  }
}
```

#### 7.4.6 学情概览

```json
{
  "data": {
    "scope": { "courseId": "COURSE-CSI-001", "classId": "CLASS-01", "from": "2026-09-01", "to": "2026-12-09" },
    "studentCount": 40,
    "averageScore": 76.4,
    "completionRate": 78.5,
    "distribution": [
      { "bucket": "0-59", "count": 2 },
      { "bucket": "60-69", "count": 6 },
      { "bucket": "70-79", "count": 12 },
      { "bucket": "80-89", "count": 14 },
      { "bucket": "90-100", "count": 6 }
    ],
    "warningCount": 2,
    "formula": "平均分=Σ综合成绩÷在册学生数；完成率=已完成必做任务点÷必做任务点总数（不含选学）",
    "computedAt": "2026-12-09T10:30:00+08:00"
  }
}
```

> 上例中的数值为契约示例，不是种子数据的验收结果；实现后必须由底层记录复算一致。

#### 7.4.7 AI 生成与人工审核（CMP-05）

```json
{
  "data": {
    "aiGenerationId": "AIG-00001",
    "entityType": "literature_summary",
    "entityId": "LIT-001",
    "source": "cached",
    "aiGenerated": true,
    "badge": "AI 生成",
    "review": { "status": "pending", "reviewerId": null, "reviewedAt": null },
    "publishable": false,
    "notice": "内容由 AI 生成，发布/计分前需人工审核。"
  }
}
```

- `POST /compliance/ai-generations/AIG-00001/review` 传 `{ "status": "approved|rejected", "comment": "..." }`；仅 `approved` 后 `publishable=true`。审核记录不可改写，只能追加新版本。
- 审核状态为 `pending/rejected` 时，发布、计分、导出为正式成果的按钮禁用并说明原因（I-23）。

#### 7.4.8 合规证据与招标响应（CMP-01～06 / Q-13）

> **字段结构示例，不是当前验收结果。** 未取得/未执行的证据一律 `pending`、`evidencePath=null`；本节点未执行 TLS 扫描，故 CMP-02 不得写 `provided`。

```json
{
  "data": {
    "evidence": [
      { "code": "CMP-01", "title": "私有化/数据本地化", "status": "pending", "evidencePath": null, "owner": "交付负责人", "note": "待提供部署架构与数据流向" },
      { "code": "CMP-02", "title": "SSL/TLS", "status": "pending", "evidencePath": null, "owner": "运维", "note": "本轮未执行 TLS 扫描；取得证书链/配置/扫描输出并核验后再登记" },
      { "code": "CMP-03", "title": "学习数据不用于第三方训练", "status": "pending", "evidencePath": null, "owner": "合规", "note": "待提供模型/接口清单与训练关闭配置/审计" },
      { "code": "CMP-04", "title": "等保二级及以上", "status": "pending", "evidencePath": null, "owner": "合规", "note": "以生产环境测评/承诺响应；演示系统不替代测评" },
      { "code": "CMP-05", "title": "AI 生成标识与人工审核", "status": "pending", "evidencePath": null, "owner": "产品", "note": "待提供页面/导出件截图与审核记录" },
      { "code": "CMP-06", "title": "统一身份认证与教务同步", "status": "pending", "evidencePath": null, "owner": "交付负责人", "note": "待提供接口文档、Mock 联调记录与失败回退说明" }
    ],
    "tender": {
      "star":    { "total": 12, "items": [], "note": "条款清单待招标文件原件（Q-13），不得编造" },
      "important": { "total": 19, "items": [], "note": "同上" },
      "general": { "score": 9, "items": [], "note": "按评分细则" },
      "demo":    { "total": 14, "score": 16, "split": { "module": 3, "function": 6, "operation": 7 } }
    }
  }
}
```

- 证据状态只允许 `provided/pending/not_applicable`；`pending` 在页面与导出件显示“待提供/待测评/待联调”，不得显示“已通过/已满足”。
- `provided` 必须同时满足：`evidencePath` 非空、文件存在、sha256 与登记值一致、登记人与时间可追溯；否则服务端拒绝改为 `provided`（422 `VALIDATION_FAILED`）。
- **种子默认值**：`ComplianceEvidence` 全部 `pending`、`evidence_path=null`；只有真实证据登记动作可改为 `provided`；不得在种子/演示脚本中预置 `provided`。
- `star/important` 的 `items` 在 Q-13 确认前必须为空数组，不得填充推测条款；`total` 只是招标分层数量，不代表已响应/已满足。

#### 7.4.9 资产规格与展厅计数

> **字段结构示例，不是当前验收结果。** 本节点未执行 ffprobe、字幕扫描，也未生成 40 块展板；因此 `specValid=false`、`measured=null`、`totalBoards=0`、`pathComplete=false`。目标值（40 块/4 路径/1080p/25fps）与实测值必须分开返回。

```json
{
  "data": {
    "video": {
      "assetId": "MEDIA-MICRO-001",
      "declared": {
        "durationSec": 480, "width": 1920, "height": 1080, "fps": 25,
        "videoCodec": "h264", "audioCodec": "aac", "subtitleMaxCharsPerLine": 14,
        "isMicrocourse": true
      },
      "measured": null,
      "verifyStatus": "not_run",
      "specValid": false,
      "specValidReason": "未执行 ffprobe/字幕行宽校验；specValid 仅在 verify:spec 真实执行并通过后为 true"
    },
    "exhibition": {
      "targetBoards": 40,
      "pathTargetBoards": 4,
      "totalBoards": 0,
      "pathBoards": 0,
      "freeBoards": 0,
      "measureStatus": "not_built",
      "pathComplete": false,
      "note": "40/4 为目标值；totalBoards/pathBoards 必须由 ExhibitionBoard 实测统计，不得回填目标值"
    }
  }
}
```

- `specValid` 只由 `verify:spec` 的真实执行结果写入；未执行/执行失败必须为 `false`，`measured` 为 `null` 或失败明细，页面显示“未校验/不合规”，不得显示“已满足”。
- `totalBoards/pathBoards/freeBoards` 是实测计数；`targetBoards/pathTargetBoards` 是目标值。`totalBoards<40` 时 `/health` 与打包脚本返回失败并显示缺口；`measureStatus=not_built` 时显示“未生成”，不得把目标 40 当作已生成。
- 只有真实执行并通过后，`specValid` 才可为 `true`；只有 DB 中实际存在 ≥40 块且路径恰为 4 块时，`pathComplete` 才可为 `true`。

### 7.5 SSE 事件

| 事件 | 触发 | 负载 | 前端动作 |
|---|---|---|---|
| `rule.updated` | 闯关/选学/分层保存 | `{ courseId, entity, id, version }` | 失效学习路径/分组查询 |
| `record.created` | 学习记录/抓拍/成绩新增 | `{ courseId, studentId, taskPointId }` | 失效进度/看板 |
| `job.updated` | 科研/导入任务状态 | `{ jobId, status, progress }` | 更新任务列表 |
| `warning.updated` | 阈值/成绩变化 | `{ courseId, count }` | 失效预警 |

- 心跳 15s；断线自动重连（指数退避，最大 30s）；SSE 不可用时前端每 10s 轮询对应查询，保证“配置保存后学生端实时生效”（AC-17、FR-03）。

### 7.6 契约包共享类型（实现基线）

```ts
type Role = 'teacher' | 'student' | 'course_admin';
type TaskPointType = 'video' | 'doc' | 'quiz' | 'homework';
type GraphForm = 'direct' | 'network' | 'tree' | 'timeline' | 'ring' | 'matrix' | 'fishbone' | 'ladder';
type RecordStatus = 'not_started' | 'in_progress' | 'completed';
type FailurePolicy = 'continue_with_exception' | 'block';
type AiSource = 'live' | 'cached';
type DemoAttribute = 'demo' | 'non_demo';
type ReviewStatus = 'pending' | 'approved' | 'rejected';
type EvidenceStatus = 'provided' | 'pending' | 'not_applicable';
type SsoMode = 'oidc' | 'mock' | 'disabled';

interface ApiError { code: string; message: string; details?: unknown; traceId: string }
interface PageMeta { page: number; pageSize: number; total: number }
interface DegradableMeta { degraded?: boolean; reason?: string }
interface CourseContext { courseId: string; courseName: string; workspace: string; module: string; role: Role; version: number; demoAttribute: DemoAttribute }
interface AiGeneration { id: string; source: AiSource; aiGenerated: true; badge: 'AI 生成'; reviewStatus: ReviewStatus; publishable: boolean }
interface AssetSpec { assetId: string; width: number; height: number; fps: number; videoCodec: string; audioCodec: string; subtitleMaxCharsPerLine: number; specValid: boolean; verifiedAt: string | null; evidencePath: string | null }
interface PaperPairDiff { pair: [string, string]; same: number; diff: number; uniqueToBase: number; uniqueToTarget: number; symmetricDiff: number }
interface ComplianceEvidence { code: string; status: EvidenceStatus; evidencePath: string | null; owner: string; note?: string }
```

---

## 8. 关键业务流程

### 8.1 F-01 数据贯通主链（AC-47～AC-49）

**目标**：现场从图谱节点生成任务点，学生完成后记录→成绩→看板/分层全部可追溯。

**步骤与数据效果**

1. 教师在知识图谱选中 `KP-001` 对应节点，点击“生成任务点”。
2. 服务端创建 `TaskPoint`，写入 `generated_from_node_id` 与 `source_kp_id`，返回新任务点 ID；图谱节点右侧显示“已生成任务点”。
3. 教师为任务点挂资源（视频/文档/测验/作业）并配置规则（选学、分组、分层）。
4. 学生完成视频任务点：`LearningRecord` 新增 start/play/pause/resume/end 事件；完成判定写入 `TaskPointProgress`。
5. 评分规则生成 `Score`（视频完成分/测验分/作业分），写入 `graded_at` 与 `source`。
6. 看板查询实时聚合 `Score`/`TaskPointProgress`，生成指标快照；分层规则按学生成绩计算后续任务集合；预警按阈值重算。
7. 任一层页面点击“来源/引用”，可回到上游对象；任务点详情显示来源节点、资源、规则、记录、成绩。

**一致性与事务**

- 生成任务点：单事务写入任务点与图谱节点反向引用；重复点击幂等（同一 `nodeId + taskId` 返回已存在任务点）。
- 完成任务：先写记录，再更新进度，再计算成绩；三步同一事务，失败回滚。
- 看板不缓存“不可复算”的展示值；缓存 TTL 30s，可通过“刷新”强制重算。

**异常**

| 异常 | 处理 |
|---|---|
| 节点已生成任务点 | 返回已存在对象并提示，不重复创建 |
| 任务点资源缺失 | 学生端显示“资源待补充”，不允许完成；教师端红点提示 |
| 成绩计算失败 | 事务回滚，记录保留为“待评分”，看板标注“含待评分” |
| 跨课程 ID | 404，审计记录 |
| 删除被引用节点 | 阻止并列出引用任务点，要求先解绑或迁移 |

### 8.2 F-02 知识图谱生成、编辑与 8 形态（AC-06～AC-11）

**生成来源**

| 来源 | 流程 | 失败处理 |
|---|---|---|
| AI 生成 | 选择课程/章节/主题 → 适配器返回结构化节点/边 → 预览 → 确认写入 | 超时/失败回退缓存结果并提示“已使用缓存”；无缓存则字段级错误，不写半成品 |
| 导入既有图谱 | 上传 JSON/Excel → 模板校验 → 预览差异 → 导入 | 缺字段/类型错误给行级提示；整批事务，失败不写入 |
| 章节一键转化 | 读取章节树与知识点 → 生成节点 → 自动关联资源 | 无知识点的章节提示先补知识点；资源缺失仅告警 |

**8 形态**

| 形态 | 枚举 | 布局要点 |
|---|---|---|
| 知识导图 | `direct` | 中心主题向右发散，层级缩进 |
| 网状关系图 | `network` | 力导向，突出跨章节关联 |
| 树状层级图 | `tree` | 自上而下层级，折叠/展开 |
| 时间轴 | `timeline` | 按章节/知识点顺序横向排列 |
| 环形图 | `ring` | 同心环按层级分布 |
| 矩阵图 | `matrix` | 行=章节、列=层级/类型 |
| 鱼骨图 | `fishbone` | 主干+分支，归因/要素展开 |
| 思维阶梯 | `ladder` | 阶梯式递进，适合流程/层级 |

- 前端布局注册表 `{ direct, network, tree, timeline, ring, matrix, fishbone, ladder }`，输入统一 `nodes/edges`，输出坐标系；切换只改布局与样式，不请求新数据、不复制节点。
- 节点数 ≤200 用 SVG + 动画；>200 切 Canvas；切换耗时预算 ≤1.5s（NFR-01）。
- 形态切换后保留缩放/选中状态；刷新后保留最后编辑数据与用户选择的形态（存 `localStorage`，不作为业务数据）。

**编辑**

- 节点名称、层级、父节点、样式可编辑；关系可新增/删除；保存走 `PUT` + `If-Match`。
- 删除有子节点：弹出确认，提供“迁移到父节点/一并删除”两种选择；默认阻止。
- 关系循环检测：保存前 DFS；发现环返回 `VALIDATION_FAILED` 并高亮边。

**自然语言美化**

- 意图解析仅支持三类：配色（如“警务蓝”）、节点样式（圆角/描边/字号）、强调核心节点；不支持的指令返回“仅支持配色/样式/强调，未修改数据”。
- 输出只写 `style` 字段；节点/边数量与名称不变（AC-10 断言）。

**问题图谱**

- 独立视图，读取 `ProblemGraph` + `ProblemNode`；核心问题 1 个、子问题 5 个、每个子问题有标准答案；支持编辑保存。
- 与知识图谱共享课程上下文，不共享节点 ID，避免污染主图统计。

**跨课程同步**

- 目标课程选择器仅显示用户可编辑课程；默认 `COURSE-CSI-SHELL`（Q-02 条件项）。
- 预览返回新增/更新/冲突数量与明细；应用时按 `nodeKey` 去重，冲突需逐项确认；同步不删除目标课程自有节点。
- 未确认 Q-02 时入口可隐藏，AC-09 不计入通过率。

### 8.3 F-03 岗位图谱与跳转落点（AC-12～AC-14、AC-50）

**五层加载**

1. `GET /competency/tree` 返回岗位群→岗位→项目→任务→任务点及计数；服务端按 `project_key` 关联任务引擎。
2. 前端树展开懒加载任务/任务点；每层显示计数，底部统计与列表一致。

**跳转规则**

| 点击对象 | 教师端落点 | 学生端落点 | 校验 |
|---|---|---|---|
| 项目 | 任务列表编辑页（可增删任务、排序） | 项目学习页（任务列表 + 进度） | 面包屑/标题/`projectId` 一致 |
| 任务 | 项目编辑页（所属项目 + 任务信息） | 任务学习页（任务点列表） | `taskId` 与 `projectId` 一致 |
| 任务点 | 任务点编辑页（资源/规则/记录） | 任务点学习页（播放/阅读/作答） | `taskPointId` 一致；锁定态显示条件 |

- 同一路径由服务端按角色返回 `mode=edit|learn`；学生端不渲染编辑控件（AC-14）。
- 未关联 `project_key`：显示空态“未关联项目标识”，提供教师“去关联”；不抛 500。
- 跨课程 ID：404；变更项目标识后，任务引擎查询即时反映（AC-50）。

### 8.4 F-04 组间闯关、选学与高阶分层（AC-15～AC-17）

**闯关判定（服务端权威）**

```text
function evaluateGate(studentId, targetGroupId):
  gate = gates.find(g => g.toGroupId == targetGroupId && g.enabled)
  if gate == null: return { locked: false }
  sourceTps = taskPointsOf(gate.fromGroupId).filter(tp => !tp.elective)
  if sourceTps.length == 0:
      return { locked: false, rate: null, avg: null, reason: "EMPTY_SOURCE",
               notice: "该组无可统计任务点，已默认解锁" }
  completed = sourceTps.filter(tp => progress(studentId, tp) == completed)
  rate = completed.length / sourceTps.length
  avg = average(scores(studentId, sourceTps))   // 无成绩按 0 计，页面标注
  locked = (rate < gate.requiredCompletionRate) || (avg < gate.requiredAvgScore)
  return { locked, rate, avg, required: gate, remaining: sourceTps.length - completed.length }
```

- 边界：完成率/平均分**大于等于**条件即解锁；页面显示“已完成 2/3，还需 1 个”。
- 空分母（N-04）：组内全部任务点为选学/组为空时，`sourceTps.length=0`，按“无可统计任务点→默认解锁”处理，返回 `reason=EMPTY_SOURCE` 并在页面说明；不得出现 `NaN`/500，也不得把空组计为 100% 完成。
- 锁定：学生端任务点显示锁定与条件；直接访问 API 返回 403 `TASKPOINT_LOCKED`（附条件与进度），不泄露其他学生数据。
- 选学：`elective=true` 的任务点不进入 `sourceTps`，也不进入完成率分母；页面标注“不含选学”；完成选学仍记录学习行为，但不影响达标。
- 分数条件：演示 TG-01/TG-02 的 `requiredAvgScore=0`，只按完成率判定；若产品设为 >0，未评分任务点按 0 计，须先补充分数基线并页面标注。
- 分层：

```text
band = tiers.find(t => score >= t.minScore && (score < t.maxScore || t.maxScore == 100))
if band == null: return baseTaskSet
return band.taskSet
```

- 区间校验：重叠拒绝保存（422）；空档允许但提示“存在未覆盖分数段，将使用基础集合”；边界分数归属唯一（`[min,max)`，最后一档含 100）。
- 实时生效：保存后 `rule.updated` SSE 推送；学生端学习路径查询失效重取；无 SSE 时 10s 轮询。已在学习中的学生不强制跳转，页面顶部提示“任务集合已更新”。
- 学习顺序：学生端按 `order_no` 排序呈现任务点；组间门禁由服务端强制，组内顺序作为学习引导并保留回看，不额外阻断（避免与“按任务顺序学习”的引导性描述冲突）。

**演示状态**

- 初始 TG-01 完成 TP-001/TP-002（2/4），TG-02 锁定；现场完成 TP-003、TP-005 后 4/4 自动解锁（AC-15）。
- **AC-16 可观察路径**：现场把 TG-01 门禁点 TP-005 切换为选学 → 分母 4→3，已完成 2/3，页面显示“不含选学”；再恢复必做 → 分母回 4。TP-004/TP-013 默认选学，不进入任何门禁；门禁点总数仍为 12。
- 学生 A/B 分别触发高分/低分集合，展示不同后续任务点（AC-17）。
- 空组/全选学组：按 `EMPTY_SOURCE` 默认解锁并显示说明，不阻断后续学习（N-04）。

### 8.5 F-05 视频片段与替换不变性（AC-23、AC-24）

**片段编辑**

- 时间轴拖动或输入 `start/end`；实时计算 `effective = end - start`，与播放器联动。
- 校验：`0 ≤ start < end ≤ duration`；最小时长 5s；越界/倒置/过短返回 `CLIP_RANGE_INVALID` 并保留原值。
- 保存后任务点 `effective_duration_sec` 按片段计算；播放器从 `start` 开始，到 `end` 暂停并标记完成；拖动进度条限制在区间内。
- 不转码、不裁剪源文件；片段只是元数据。

**替换视频**

1. 教师上传/选择新视频 → 校验格式（MP4/H.264/AAC）与可读性。
2. 服务端新增 `VideoVersion`，事务内切换 `TaskPoint.current_version_id`。
3. 历史 `LearningRecord.video_version_id` 与 `Score` 不更新；播放器加载新版本，历史记录仍显示原版本标识。
4. 响应返回 `invariants`（记录数/成绩数/分数未变）供页面提示；测试以替换前后快照断言。
5. 替换失败（格式/读取/事务）：保留原版本，返回错误，不产生半成品。
6. 新视频时长与原视频不一致：片段按新时长重新校验；越界时要求教师重设片段后才可播放，历史记录/成绩仍不重算。

**历史数据展示**

- 任务点记录页显示“历史记录按原视频版本保留”；可查看版本号与完成时间；不提供“重算历史成绩”按钮。

### 8.6 F-06 课程知识库（AC-19～AC-21）

**同步（DQ-08）**

- 同步源为平台内本课程章节/知识点/资源快照，不对接外部 LMS；`full` 全量、`incremental` 按 `content_hash + updated_at` 增量。**教务系统同步（CMP-06）是独立链路，见 §8.20；两者互不替代。**
- 预览返回新增/更新/移除数量；应用在事务内完成；重复同步不产生重复条目（以 `source_type + source_id` 唯一）。
- 状态显示最近同步时间、耗时、差异计数、失败原因。

**文档与切片**

- 上传 PDF/DOCX/PPTX（≤30 本/次）；服务端解析文本层，按标题与段落切片（300–600 字，重叠 10%），保留页码。
- 切片可编辑标题/内容、删除；编辑更新 `content_hash` 并使相关问答缓存失效；删除需确认，若被问答引用则提示并允许（引用标记“来源已删除”）。
- 解析失败可重试，不丢原文档；无文本层提示 OCR 不可用（演示范围）。

**问答与引用**

- 检索：BM25（本地）+ 可选向量；取 Top 5 切片；答案模板要求逐条引用。
- 回答必须带 `documentName + page + chunkId`；点击跳转 `/content/kb/documents/:did?page=:p&chunk=:chunkId`，滚动并高亮。
- 无命中：返回“未在知识库中找到依据”，不生成无依据答案；前端显示空态与建议。
- 6 组预置问答各有预期引用，用于 AC-20 核对。

**公共库**

- 520 条元数据，字段：标题、学科、专业、来源类型、年份、摘要；按学科/专业筛选；订阅幂等；单位库与公共库分区展示。

### 8.7 F-07 富媒体课程制作（AC-22）

- 编辑器采用块模型：标题、正文、加粗、图片、视频、录音、测验块；块可拖拽排序；所见即所得（编辑态与预览态同一渲染器）。
- 幻灯片：构建期 PPTX → PDF → PNG（1600×900）+ 缩略图；运行时逐页展示、缩略图导航、全屏；不加载 Office 插件。
- 电子书页码范围：`[startPage,endPage]`；范围外页面置灰、不可选、不可读；页码范围保存后学生端生效。
- 章节测验块：插入正文指定块位置；与 `quizId` 关联；学生作答写入 `LearningRecord`/`QuizResponse`，教师端可查看作答记录。
- 在线录音：`getUserMedia` → 上传 → 生成音频块；权限拒绝时提示改用上传音频。
- 异常：媒体格式不支持（前置校验）、字体缺失（使用本地字体包）、测验位置无效（阻止保存并提示）。

### 8.8 F-08 3D 模型与热点（AC-25）

- 模型库 120 个条目（分类/检索）；3 个精模型含 GLB 与 `parts.json`。
- 加载：Draco 压缩 + LOD；首载预算 ≤5s；失败显示占位与重试，不阻断后续场景。
- 交互：旋转（拖拽）、缩放（滚轮/双指）、视角复位（按钮）；移动端手势不与页面滚动冲突。
- 热点：位置（模型局部坐标）、名称、简介、图文说明、音视频；编辑器可增删改；热点重叠时列表分组并提供选择。
- 批量识别（DQ-04）：读取 `parts.json` 生成候选热点，标注“演示识别”；结果进入待确认列表，教师可编辑后保存。
- 触发：自动轮播（间隔可配）与手动点击；嵌入章节后在任务点内展示。
- 降级：WebGL 不可用 → 静态模型图 + 热点列表；音频被拦截 → “点击播放”。

### 8.9 F-09 人脸识别与学习考勤（AC-26～AC-28）

**触发点**

| 场景 | 触发 | 记录 |
|---|---|---|
| 进入课程 | 进入课程路由（每会话 10 分钟内一次） | 时间、场景=enter_course、图像、结果 |
| 视频开始 | `play` 首次 | 场景=video_start |
| 播放中 | 定时/随机策略 | 场景=video_playing |
| 暂停再播放 | `pause → play` | 场景=video_resume |
| 结束 | `ended` | 场景=video_end |

**策略**

- `interval`：每 `intervalSec`（默认 600s）触发；`random`：在 `[min,max]`（默认 300–900s）内用种子 PRNG 取点；记录标注策略。
- 采集默认 `CAPTURE_SOURCE=preset`：每个触发点按“学生 + 场景”映射一张预置演示图，不调用真实摄像头、不采集真实生物特征；记录 `source=preset`，页面显示“演示数据”。
- 识别适配器默认 `RECOGNITION_MODE=simulated`：对预置记录返回 `matched|failed`；不做真实人脸比对；页面显示“演示识别”。
- 可选 `CAPTURE_SOURCE=camera_preview`：仅本地预览、不落盘、不上传、不比对，用于讲解摄像头交互；开启时页面持续标注“本地预览，不保存”，关闭即释放。
- 失败策略：`continue_with_exception` 写异常记录并允许继续；`block` 阻断播放/进入并提示联系教师；两种策略保存后即时生效；不得写成功记录冒充通过。
- 摄像头不可用/拒绝：默认方案不受影响；如开启预览则回退预置图并提示，不冒充真实采集。
- 检索：教师按学生/时间/场景筛选；学生仅看本人；抓拍图访问鉴权；退出登录关闭预览并清理会话临时帧；重置时清理抓拍文件与记录。

### 8.10 F-10 AI 实践空间（AC-29、AC-30）

**场景生成**

- 输入实践主题（如“入室盗窃案现场处置”）→ 选择模板 → 生成三维场景配置（房间/物体/角色位）；默认使用预置模板 + 主题变量，失败回退预置场景并提示。

**漫游与对话**

- 学生 360° 漫游（拖拽/陀螺仪可选）；接近智能体触发对话。
- 对话状态机：6 个情境节点，每个节点有进入条件、角色话术、学生可选/自由输入、推进条件；自由输入由适配器返回（缓存/真实）并按关键词匹配情境标签。
- 语音：Web Speech API 可用则语音输入/TTS；失败自动转文字并提示。
- 记录：`DialogTurn` 保存角色、内容、模式、情境标签；不记录与教学无关的音频。

**评分**

- 四维：程序规范、证据意识、处置决策、沟通表达，各 25 分，合计 100；每维有评分要点与扣分项。
- 结束触发评分：按对话覆盖情境、关键动作命中、违规操作扣分；生成维度分、总分、个性化反馈（指出最低维与改进建议）。
- 评分失败不产生半截成绩；可重试。

**布展与互动任务**

- 素材库 520 项，场景使用 60 项；拖拽放置、缩放/旋转、保存/重进还原。
- 新增答题闯关（题目/答案/分值）与知识连线（左右项/正确配对）；学生可作答，结果记录。

### 8.11 F-11 自动组卷、考试监控、阅卷与互评（AC-31～AC-35）

**题库**

- 200 题、5 KP × 40、单选 100/多选 50/判断 50；题干指纹唯一；筛选/排序/统计一致。

**组卷算法（DQ-01，可切换；REV-01/REV-02 修复）**

重复率按 §7.4.4 的精确算法执行，核心约束如下：

```text
n = questionCount；r = repeatRate；bp = round(r×10000)
k = n×bp/10000
若 (n×bp) % 10000 != 0 → 422 REPEAT_RATE_UNREACHABLE（不取整）
requiredDistinct = k + setCount×(n-k)
若 requiredDistinct > 200 → 422 PAPER_BANK_INSUFFICIENT
repeatRateActual = k/n（成功时必须与请求值完全一致）
```

- **差异题唯一定义（REV-02）**：`diff = n - k`，表示“任一套中不与该套共享的题数”；`symmetricDiff = 2(n-k)`，表示“两套对称差”；同时返回 `uniqueToBase=uniqueToTarget=diff`。页面显示“共同 k 题；每套独有 n-k 题；两套合计差异 2(n-k) 题（对称差）”，不得把 `diff` 与 `symmetricDiff` 混用。
- 示例：`n=20,k=4` → `same=4,diff=16,symmetricDiff=32`；`n=20,k=16` → `same=16,diff=4,symmetricDiff=8`；`r=0` → `same=0,diff=20,symmetricDiff=40`。
- **不可达提示（REV-01）**：n=20 时 1%/2%/3% 均非整数，返回 `REPEAT_RATE_UNREACHABLE`，页面显示“粒度 5%，最近可达 0%/5%”，不得静默生成 0% 或 5%。当前 200 题、3 套下 1% 即使 n=100 也需 298 道去重题，超出题库，须返回 `PAPER_BANK_INSUFFICIENT`，不得声称已支持 1%。
- **题库不足**：n=100、r=20% 需 `20+3×80=260>200`，返回 `PAPER_BANK_INSUFFICIENT` 并提示最大可行题量（75）；n=20、r=20% 需 52 题，可生成。
- **AC-32 断言矩阵**见 §7.4.4；至少覆盖 `0%/n=20`、`1%/n=20`、`2%/n=20`、`3%/n=20`、`20%/n=20`、`80%/n=20`、`2%/n=50`、`1%/n=100`、`20%/n=100` 九行。
- **双口径（Q-10）**：默认演示主指标 `repeatRateBasis=CROSS_SET`，同时计算 `INTRA_SET` 校验值（正常抽题下为 0.0%）并在页面并列展示；页面公式旁标注“暂定口径（Q-10 待确认）”。备选 `INTRA_SET` 仅作可切换项，不得把跨套默认写成“已确认口径”。Q-10 确认后只改口径、公式文案与断言，不改题库/试卷结构。
- 随机种子随试卷保存，支持复现；`Paper.repeat_rate_requested/actual/shared_count` 与 `PaperDiff` 字段按 §6.3 落库。

**考试设置与监控**

- 指定 IP：CIDR/单 IP 列表；保存时逐项校验格式，错误行内提示；非允许 IP 开考返回 403 并提示。
- 考试码：6 位数字，种子随机；可设置有效期；错误/过期提示。
- 监控事件：抓拍、切屏（`visibilitychange`/失焦）、人脸识别结果；记录时间与类型；学生端显示警示；教师端时间线可查。

**阅卷**

- 答卷 3 份图片；打分（0–100，1 位小数）、评语、图片批注（归一化坐标，缩放不漂移）。
- 按人视图：一份答卷所有题；按题视图：同一题所有学生；两视图共享同一 `Grade` 数据，切换一致。
- 批注可删除/撤销；保存后学生端可见（按发布策略）。

**互评（DQ-02）**

```text
T = 教师评分
S = 生生互评均分（收到的有效互评分）
P = 互评参与率 × 100 = 已提交互评数 ÷ 应评数 × 100
final = T×wT + S×wS + P×wP
约束：wT + wS + wP = 100%（否则 422 WEIGHT_SUM_INVALID）
```

- 页面展示三项分值、权重、公式与参与率；结果可追溯到每条互评。
- 未被分配互评的学生按参与率 0 计，页面标注；教师可补评。

### 8.12 F-12 作业智能查重（AC-36）

- 5 个比对库：`ALL`、`BOOK`、`NON_BOOK`、`LAW`、`SELF`；4 类内容来源（图书、报纸、期刊、网络文档）在命中结果中标注；`LAW`、`SELF` 库命中时来源类型分别标注“法律法规”“自建”，与库切换口径一致。
- 检测：作业按句/段切分 → 指纹与倒排索引匹配 → 计算每句最高相似度与来源 → 汇总总体与分段。
- 结果：总体相似度、分段相似度、命中句高亮（起止偏移）、来源类型/标题/原文片段；无命中显示 0.0% 与空列表，不报错。
- 切换库：按所选库过滤索引重算，生成新报告版本；旧报告保留可追溯，不就地改写。
- 长文档分块处理；库不可用标注降级；重复提交幂等。

### 8.13 F-13 学情看板与预警（AC-37～AC-40）

- 聚合：按课程/班级/时间范围筛选；时间范围作用于记录/成绩产生时间；图表展示口径与范围。
- 指标：班级平均分、任务完成率、成绩分布、知识点薄弱项排序（得分率升序 Top 5）。
- 预警：综合成绩 < 阈值（默认 60，可配）；名单含学生、分数、主要薄弱项；一键下发站内信，生成 `Notification` 与下发记录/状态。
- 学生档案：任务完成、作答记录、成绩明细；与看板一致；学生仅本人。
- 自定义维度：名称 + 表达式（如“视频完成率”“作业平均分”）；保存后参与统计；表达式白名单，禁止任意脚本。
- 导入外部成绩表：模板（学号/姓名/成绩）；行级校验；全量成功或回滚；重复导入提示覆盖/跳过；结果更新看板。
- 空数据：显示空态与口径，不显示误导性 0；阈值修改后名单实时更新。

### 8.14 F-14 文献阅读（AC-41～AC-43）

- 打开文献：生成/加载 3–5 个默认问题（缓存）；点击或自问；回答含文字与表格（表格用于对比类问题），标注页码依据。
- 词云：人物/机构/地名三类；每项含频次、页码、原文矩形位置；点击定位并高亮；数据来自预置抽取结果，标注“演示抽取”。
- 摘要：按章节提取关键信息；可折叠；引用页码。
- 概念关系：脑图（节点/边）与 Markdown 双视图切换，内容一致。
- 试题：按章节生成单选/多选/判断，可筛选；附答案与页码。
- 预览：PDF.js 渲染；目录跳转；全文检索命中列表 → 页码定位；英文文献支持逐段对照（§8.15）。
- 解析异常：PDF 解析失败提示“重试/转文本”；扫描件无文本层提示“当前演示环境 OCR 不可用，可重试或上传可检索版本”，不生成无依据问答；OCR 不在演示范围，须在验收说明中标注；页码以 PDF 物理页为准（N-06）。

### 8.15 F-15 知识星链与文献管理（AC-44～AC-46）

- 星链：4 条（2 团队/2 个人）；团队链可发布/订阅；订阅者可在链内对话；个人链仅本人。
- 资源加入 4 种：本地文件上传、网址解析（离线时提示仅支持本地样例 URL）、学术引擎检索（本地索引，标注“本地检索”）、文献管理工具导入（BibTeX/RIS）。
- 英文文献左右分栏逐段对照；翻译失败保留原文并可重试；译文为预置/缓存，标注来源。
- 结构摘要、单篇/多篇速览；勾选多篇生成知识图谱（节点=文献/概念，边=共现/引用），可追溯。
- 学术海报：模板 + 标题/作者/摘要/图表；导出 PNG/PDF；失败提示格式/权限，不生成空文件。
- 成果：报告/演示文稿/教案可修改、删除、下载；删除被引用成果需确认。
- 并行任务：至少 2 个任务同时运行，状态独立；任务列表显示进度、成功/失败、重试；互不覆盖结果。

### 8.16 F-16 虚拟展厅与导览（AC-18、AC-53、AC-66）

- 模板：预设三维空间；内容由课程简介（300 字）、3 张图片、1 段片花（60s）、展板驱动。
- 展板分两类（DQ-11）：
  - **导览路径展板 4 块**（`zone=path`，`path_order=1..4`）：沿门厅→4 展区样条路径布置，自动导览只经过这 4 块。
  - **自由展区展板 36 块**（`zone=free`）：分布在扩展展区/走廊，可手动漫游到达；不计入 90 秒导览，但计入总数 40。
- 自动导览：沿样条路径经过 4 展区；可暂停/继续/退出；进度指示。
- 靠近展板：距离阈值触发旁白（音频）+ 文字说明；旁白可重播/静音；音频被拦截显示“点击播放”。
- 嵌入：课程门户内 iframe/路由嵌入；门户显示“进入展厅”。
- 移动端：同一路由的响应式布局；隐藏侧栏；触控旋转/缩放；无横向滚动；音频控件常驻。
- 降级：WebGL 不可用 → 静态全景 + 展板列表 + 旁白；片花失败 → 封面 + 重试。
- 计数：`/exhibition/stats` 返回 `targetBoards=40`、`targetPathBoards=4` 与实测 `totalBoards/pathBoards/freeBoards`；页面与右面板分别显示“目标 40 / 实测 N”“目标路径 4 / 实测 M”。未生成时实测为 0，不得只显示 4，也不得把目标 40 写成已满足（REV-03）。

### 8.17 F-17 演示重置、离线与启动检查（AC-05、AC-55、AC-58）

**重置**

1. 维护入口（不在主导航）输入维护令牌（运行时环境变量，不写入仓库/文档）。
2. 二次确认，展示将清理的范围（学习记录、抓拍、上传、任务、通知）。
3. 服务端备份当前 DB 快照 → 删除运行时生成的抓拍/上传文件（预置基线资产保留）→ 事务内清空业务表 → 按 `seed_version` 重新种子 → 重置序列 → 写审计。
4. 返回各表计数；前端刷新到课程首页；重置幂等。
5. 重置失败：回滚到备份快照，返回错误；不得留下半重置状态。

**离线**

- 启动检查：资产清单 sha256、字体、模型、PDF、视频可读；失败拒绝启动并列出缺失项。
- 运行检查：外部适配器健康；外部不可用自动降级并显示顶部条；主线不依赖外网。
- 断网：`navigator.onLine=false` 显示“离线模式”，隐藏外部检索入口或标注本地结果；本地页面/媒体正常。

**计时埋点**

- 登录成功写 `demo.start`；科研最后一个验收动作写 `demo.end`；前端仅记录时间戳到本地审计（不作为验收证据本身）；现场计时以人工秒表/录屏为准。

### 8.18 F-18 微课、视频规格与字幕（AC-22、AC-66、AC-67）

**资产关系（DQ-12）**

| 资产 | 时长 | 用途 | 规格 |
|---|---|---|---|
| 富媒体章节视频 | 3:00 | FR-06 图文/视频/测验章节演示 | 1920×1080、25fps、H.264、AAC、字幕 ≤14 字/行 |
| 微课 | 8:00 | DATA-27 微课 5–15 分钟指标；富媒体列表独立条目 | 同上 |
| 视频任务点 | 10:00 | FR-07 片段与替换 | 同上 |

**流程**

1. 资产入包时 `verify-spec` 用 ffprobe 读取分辨率/帧率/编码/音频；解析字幕逐行字数；任一不满足即**阻断打包**并列出文件与字段。
2. 页面 `SpecBadge` 展示规格；微课条目额外显示“微课 / 08:00 / 5–15 分钟合规”。
3. 微课保存时校验 `300 ≤ duration_sec ≤ 900`；越界返回 `ASSET_SPEC_INVALID`，不写入。
4. 字幕可切换/关闭；播放器不因字幕缺失而阻断播放，但缺失记为规格不完整。
5. Q-15 确认前，微课作为**条件项资产**：可整体隐藏（`MICROCOURSE_ENABLED=false`），3 分钟视频与 10 分钟任务点不受影响。

**异常**：视频编码非 H.264/AAC、帧率非 25fps、分辨率不足、字幕超宽、微课时长越界——全部前置校验并给出可执行修复建议；不得把 3 分钟视频改标签冒充微课。

### 8.19 F-19 AI 生成标识与人工审核（CMP-05、AC-65）

**状态机（DQ-16）**

```text
生成（live/cached） → draft（ai_generated=true, review=pending）
  → 教师提交审核 → pending
  → 审核通过 → approved（publishable=true，记录 reviewer/time）
  → 审核驳回 → rejected（记录原因；可修改后重新提交，追加新版本）
```

- 覆盖对象：图谱（AI 生成）、知识库问答、文献摘要/概念图/试题、AI 实践评分反馈、AI 评语、学术海报/成果。预置但由 AI 生成的种子内容同样打标，不因“预置”而豁免。
- 页面：`AiGeneratedBadge`（固定“AI 生成”+ live/cached）+ `HumanReviewBadge`；导出件（海报、报告、成绩单）带同样标识与审核状态。
- 门禁：`pending/rejected` 时禁止发布到学生端、禁止进入成绩、禁止导出为正式成果；API 返回 `AI_REVIEW_REQUIRED`；前端禁用按钮并说明。
- 审核记录只追加不改写；驳回必须填原因；审核人与时间进审计日志。
- 不得把人工撰写内容标为 AI 生成，也不得把 AI 内容隐藏标识后发布；标识不可折叠、不可仅日志可见。

### 8.20 F-20 统一身份认证与教务同步（CMP-06、AC-65）

**统一认证（DQ-14）**

- `SSO_MODE=oidc`：标准 OIDC 授权码流程；回调校验 `state/nonce`；以 `issuer+subject` 映射本地用户；映射失败拒绝登录并提示“账号未开通”，不自动创建教师/学生。
- `SSO_MODE=mock`：本地 Mock IdP，用于联调与演示证据；页面标注“Mock 统一认证（联调）”。
- `SSO_MODE=disabled`：仅本地账号；页面不显示 SSO 入口，但接口文档与联调样例仍在证据包中。
- 不保存第三方口令/令牌到浏览器 localStorage；会话仍由本地 HttpOnly Cookie 管理；退出同时清理本地会话与 IdP 会话（可配置）。

**教务同步**

- 同步类型：课程、选课、成绩；字段映射表可配；支持手动与定时（频率待 Q-17）。
- 幂等键：`type + external_id + term`；重复执行更新而非重复插入；冲突返回 `ACADEMIC_SYNC_CONFLICT` 并列出差异。
- 失败回退：保留上次成功数据；任务状态 `failed` + 错误明细；不部分写入；可重试。
- 演示主线仍用本地账号登录，**不因演示而删除 SSO/同步能力**；现场是否联调由 Q-17 确认，未联调时证据状态为 `pending`。

### 8.21 F-21 合规证据包与招标响应（CMP-01～06、AC-60～AC-65）

**证据包内容（`compliance/`）**

| 证据 | 对应 | 形式 | 未取得时 |
|---|---|---|---|
| 部署架构与数据流向 | CMP-01 | 图 + 存储位置配置 + 外链清单（应为空） | pending |
| TLS 证书链/配置/扫描 | CMP-02 | 证书文件指纹、协议/套件配置、扫描输出 | pending |
| 第三方模型与训练开关 | CMP-03 | 模型/接口清单、训练关闭配置、审计 | pending |
| 等保设计/测评/承诺 | CMP-04 | 备案/测评报告或整改承诺+计划 | pending，不写“已通过” |
| AI 标识与审核记录 | CMP-05 | 页面/导出件截图、审核记录导出 | pending |
| SSO/教务接口与联调 | CMP-06 | 接口文档、Mock 联调记录、映射与回退说明 | pending |
| 视频规格/字幕/微课 | DATA-29/30/27 | ffprobe 输出、字幕校验、微课时长 | pending |
| ★/▲/一般/●响应表 | Q-13/D-014 | `TenderResponseItem` 表；条款未取得留空 | 标“待核对” |

**规则**

- 证据状态只能 `provided/pending/not_applicable`；页面与导出件不得把 pending 显示为“已通过/已满足”。
- **种子默认全部 `pending`、`evidence_path=null`**；`provided` 必须绑定真实存在且 sha256 匹配的证据文件，登记人与时间可追溯；不接受占位路径/虚构文件（REV-03）。
- 招标响应表在 Q-13 前只建框架与 14 项演示映射；**不得编造 ★12/▲19 条款号、条款名或分值**。
- 证据包可导出为目录 + JSON + PDF 清单，供投标/评审；导出不包含密钥、令牌、真实个人信息。

### 8.22 F-22 未纳入演示范围与计数边界（D-013/D-016、AC-59）

- 计数常量：`demoCapabilities=14`、`nonDemoCapabilities=1`、`modules=15`；由 `capabilityLabel` 统一渲染。页面、评分表、交付材料、开放接口读同一来源。
- 14 项演示项编号 `DEMO-01..14` 只用于交付清单/评分表，不进入业务导航；学情看板显示“非演示能力”标签，不计入 16 分。
- NIS-01～NIS-08 默认无路由、无菜单、无按钮、无种子数据；不以“灰色入口/敬请期待”伪装已具备。若后续确认纳入，须新开 FR/AC 并走变更评审。
- 禁止文案：“十四项业务能力”“十五项能力”“学情看板计入现场演示”“4 块展板即满足 ≥40”“3 分钟视频即满足微课 5–15 分钟”。

### 8.23 主链时序（简图）

```text
教师登录 → 课程上下文 → 图谱(节点) → 生成任务点 → 挂资源/规则
   → 学生登录 → 学习路径(闯关/分层) → 视频片段/记录/抓拍 → 完成
   → 成绩 → 看板(指标复算/预警) → 督学通知
   → 教师组卷/阅卷/查重 → 科研(文献/星链/成果) → 结束
```

---

## 9. 页面与状态清单

> 每页均需具备加载/空/错误/无权限四态；下表只列业务特有状态。所有页面显示当前课程、工作区、模块与右面板。

### 9.1 课程设计

| 页面 | 关键区域 | 业务状态 | 关键动作 | AC |
|---|---|---|---|---|
| 知识图谱列表 | 图谱卡片、来源、统计 | 无图谱/生成中/生成失败/已发布 | 新建（AI/导入/章节转化）、打开 | AC-08 |
| 图谱编辑 | 画布、8 形态切换、节点编辑、底部保存 | 已保存/未保存/保存冲突/循环关系/生成中 | 切形态、编辑、加边、美化、同步 | AC-06/07/10 |
| 问题图谱 | 核心问题、子问题树、答案对照 | 空/编辑/已保存 | 编辑、保存 | AC-11 |
| 岗位能力图谱 | 五层树、计数、类型分布 | 空/加载/缺 project_key | 展开、点击跳转 | AC-12/13/14/50 |
| 项目/任务/任务点详情 | 对象头、分区、右面板 | 教师编辑/学生学习/锁定/无权限 | 编辑、学习、查看链路 | AC-13/14/47/48 |
| 任务与闯关 | 3 组卡片、门禁、进度、选学列表 | 锁定/解锁/条件未达成/规则冲突 | 配置门禁、选学、预览 | AC-15/16 |
| 高阶分层 | 区间列表、集合、边界说明 | 重叠/空档/未覆盖 | 增删区间、绑定集合 | AC-17 |
| 课程门户 | 门户预览、展厅入口、发布 | 草稿/已发布/嵌入失败 | 编辑、发布、进入展厅 | AC-18 |
| 展板管理 | 展板列表、总数/路径数、排序、旁白 | 总数不足 40/路径不足 4/缺旁白/只读 | 新建、编辑、设路径、删除 | AC-66 |
| 建设参考/对标 | 5 门课程、四维说明、来源 | 空/只读/可下线 | 查看（不参与演示计时） | Q-16 |
| 虚拟展厅 | 3D 画布、导览控制、展板、音频 | 加载/导览中/暂停/降级/音频拦截 | 导览（4 路径展板）、自由展区、重播、移动端 | AC-18/53/66 |

### 9.2 内容资源

| 页面 | 关键区域 | 业务状态 | 关键动作 | AC |
|---|---|---|---|---|
| 知识库总览 | 同步状态、文档、切片统计 | 未同步/同步中/增量无变化/失败 | 全量/增量同步、上传 | AC-19 |
| 文档与切片 | 文档预览、切片列表、编辑抽屉 | 解析中/解析失败/无文本层/切片编辑 | 编辑、删除、重试 | AC-20 |
| 知识库问答 | 输入、答案、引用卡片 | 命中/无依据/缓存/超时 | 提问、跳转原文、复制 | AC-20 |
| 公共库 | 筛选、列表、订阅 | 空筛选/已订阅/加载失败 | 学科/专业筛选、订阅 | AC-21 |
| 富媒体列表 | 资源卡片、完整度 | 空/缺媒体/就绪 | 新建、打开 | AC-22 |
| 章节内容/幻灯片 | 页画布、缩略图、全屏、测验块 | 页码外置灰/全屏/录音中/测验未答 | 翻页、全屏、插入测验、录音 | AC-22 |
| 微课 | 播放器、规格徽标、字幕、时长校验 | 5–15 分钟合规/越界/规格不符/条件项隐藏 | 播放、切字幕、查看规格 | AC-22/66/67 |
| 视频任务点 | 播放器、时间轴、片段、版本、记录 | 编辑片段/越界/替换中/历史保留 | 拖动、输入、保存、替换 | AC-23/24 |
| 模型库 | 分类、检索、卡片 | 空/加载/降级 | 打开模型 | AC-25 |
| 模型详情 | 3D 画布、热点列表、识别结果 | 加载/热点编辑/识别中/自动轮播 | 旋转、缩放、复位、批量识别、嵌入 | AC-25 |

### 9.3 教学运行

| 页面 | 关键区域 | 业务状态 | 关键动作 | AC |
|---|---|---|---|---|
| 考勤总览 | 策略卡、抓拍列表、筛选 | 摄像头拒绝/识别失败/策略切换 | 配置节点/策略/失败策略、检索 | AC-26/27/28 |
| 抓拍详情 | 图像、时间、场景、结果、来源标识 | 真实/预置/异常 | 查看、下载（本地） | AC-26/28 |
| AI 实践列表 | 场景卡、评分状态 | 未开始/进行中/已完成/生成失败 | 新建、进入 | AC-29 |
| 实践场景 | 3D 漫游、对话、评分、布展 | 漫游/对话中/语音失败/评分中/降级 | 对话、结束评分、拖拽布展、加互动任务 | AC-29/30 |

### 9.4 考核评价

| 页面 | 关键区域 | 业务状态 | 关键动作 | AC |
|---|---|---|---|---|
| 题库 | 筛选、统计、表格 | 空/筛选无结果 | 筛选、排序、预览 | AC-31 |
| 组卷 | 参数、重复率、套数、生成结果 | 生成中/不可达/成功/差异 | 设置、生成、查看差异 | AC-32 |
| 试卷详情 | 题目、答案、差异标记 | 草稿/已发布 | 查看、发布 | AC-32 |
| 考试监控 | 事件时间线、抓拍、切屏、人脸 | 未开考/进行中/异常/结束 | 设置 IP/码、查看事件 | AC-33 |
| 阅卷列表 | 按人/按题切换、进度 | 待阅/已阅/无答卷 | 切换视图、进入阅卷 | AC-34 |
| 单份阅卷 | 答卷图、打分、评语、批注 | 未保存/已保存/图片失败 | 打分、批注、保存 | AC-34 |
| 互评 | 权重、参与率、结果 | 权重≠100/未参与 | 配置、查看计算 | AC-35 |
| 查重列表 | 作业、库、相似度 | 未检测/检测中/无命中 | 发起检测 | AC-36 |
| 查重报告 | 总体/分段、高亮、来源、库切换 | 命中/无命中/库降级 | 逐句查看、切换库重检 | AC-36 |

### 9.5 学习分析

| 页面 | 关键区域 | 业务状态 | 关键动作 | AC |
|---|---|---|---|---|
| 学情看板 | 筛选、KPI、图表、预警入口、**“非演示能力”标签** | 空/加载/时间范围无数据/非演示 | 筛选、查看预警、进档案 | AC-37/38 |
| 预警名单 | 学生、分数、薄弱项、通知 | 有预警/无预警/已通知 | 下发通知、查看状态 | AC-38 |
| 学生档案 | 任务、作答、成绩、趋势 | 无记录/正常/越权 | 查看、返回 | AC-39 |
| 通知中心 | 通知列表、已读状态、关联预警 | 空/未读/已读 | 查看、标记已读 | AC-38 |
| 自定义维度/导入 | 维度表单、模板、行错误 | 校验失败/导入中/成功/回滚 | 新增维度、下载模板、导入 | AC-40 |

### 9.6 AI 科研助手

| 页面 | 关键区域 | 业务状态 | 关键动作 | AC |
|---|---|---|---|---|
| 文献列表 | 语言、页数、状态 | 空/解析失败 | 打开 | AC-41 |
| 文献阅读 | 目录、正文、问答、词云、摘要、概念图、试题 | 默认问题生成中/无依据/翻译失败/缓存 | 提问、点词云、切视图、筛试题、检索 | AC-41/42/43 |
| 星链列表 | 团队/个人、订阅状态 | 空/已发布/已订阅 | 新建、发布、订阅 | AC-44 |
| 星链详情 | 资源、消息、成员 | 无权限/加载失败 | 加资源、对话、发布 | AC-44 |
| 成果与海报 | 海报预览、成果列表、任务 | 生成中/导出失败/并行 | 生成、导出、改/删/下载 | AC-46 |
| 并行任务 | 任务卡、进度、结果 | 排队/运行/成功/失败 | 查看、重试、取消 | AC-46 |

### 9.7 后台、合规与接入（不在左导航）

> 这些页面不占 14 项演示名额、不进入 25 分钟主线；由维护令牌/证据只读权限访问，用于现场抽查合规证据与招标响应，不得替代业务操作。

| 页面 | 关键区域 | 业务状态 | 关键动作 | AC |
|---|---|---|---|---|
| 合规证据包 | CMP-01～06 清单、状态、负责人、证据文件 | provided/pending/not_applicable/文件缺失 | 查看、登记、导出清单 | AC-65 |
| 招标响应表 | ★12/▲19/一般 9 分/●14 项 16 分 | 条款待核对/已响应/负偏离/未取得原件 | 查看、导出；不编造条款 | AC-60～64 |
| AI 生成与审核 | AI 内容列表、来源、审核状态、审核记录 | pending/approved/rejected | 审核通过/驳回、查看记录 | AC-65 |
| 统一认证配置 | SSO 模式、元数据、映射规则、最近登录 | oidc/mock/disabled/映射失败 | 查看、联调；不显示密钥 | AC-65 |
| 教务同步 | 同步类型、频率、最近任务、差异/错误 | 成功/失败/冲突/未配置 | 触发、查看统计、重试 | AC-65 |
| 资产规格 | 视频规格、字幕行宽、微课时长、展板计数 | 合规/不合规/缺失 | 查看、导出校验结果 | AC-66/67 |

---

## 10. 权限与角色设计

### 10.1 角色定义

| 角色 | 代码 | 数据范围 | 默认账号 |
|---|---|---|---|
| 教师 | `teacher` | 本人任教课程的全部建设、教学、考核、分析数据 | `T-01` |
| 学生 | `student` | 本人选修课程的学习内容、本人记录/成绩/预警 | `STU-01`（A）、`STU-02`（B） |
| 课程管理员 | `course_admin` | 本课程建设进度与资源完整度只读 | 默认不提供（Q-06） |
| 维护 | `maintenance` | 演示重置、健康检查；无业务页面 | 运行时令牌 |

> 演示讲解员不是平台角色，复用教师账号操作；采购人/评委为观察者，如需上手由讲解员退出后使用演示账号。不得设置“演示专用入口”替代业务操作。**合规证据与接入配置不新增业务角色**：由 `maintenance` 维护、评审时只读导出，避免越权接触教学过程数据或第三方密钥。

### 10.2 权限矩阵

| 能力 | 教师 | 学生 | 课程管理员 | 维护 |
|---|---|---|---|---|
| 查看课程/工作区/模块 | 是 | 是 | 是 | 否 |
| 图谱生成/编辑/同步 | 是 | 只读 | 只读 | 否 |
| 岗位图谱/任务点编辑 | 是 | 只读学习态 | 只读 | 否 |
| 任务分组/闯关/分层配置 | 是 | 查看本人路径 | 只读 | 否 |
| 知识库同步/上传/切片编辑 | 是 | 否 | 只读统计 | 否 |
| 富媒体/视频/3D 编辑 | 是 | 只读学习 | 只读 | 否 |
| 学习/作答/实践/考试 | 预览（不写记录） | 是 | 否 | 否 |
| 考勤抓拍记录 | 本课程全部 | 仅本人 | 否 | 否 |
| 组卷/考试设置/阅卷/互评配置 | 是 | 仅参加考试/互评 | 否 | 否 |
| 查重 | 是 | 否 | 否 | 否 |
| 学情看板 | 是 | 否 | 否 | 否 |
| 学生档案 | 本课程全部 | 仅本人 | 否 | 否 |
| 预警/督学通知 | 是 | 接收本人通知 | 否 | 否 |
| AI 科研助手 | 是 | 否 | 否 | 否 |
| AI 生成内容提交/查看 | 是 | 否 | 否 | 否 |
| AI 生成内容审核 | 是（本人课程） | 否 | 否 | 否 |
| 合规证据包/招标响应表 | 查看本人课程 AI 记录 | 否 | 否 | 是 |
| 统一认证/教务同步配置 | 否 | 否 | 否 | 是 |
| 资产规格查看 | 是 | 只读徽标 | 只读 | 是 |
| 演示重置 | 否 | 否 | 否 | 是 |

> 课程管理员范围按 D-003 收紧：仅课程首页、课程设计与内容资源的只读视图（建设进度、资源完整度）；教学运行、考核评价、学习分析、AI 科研不开放，避免越权接触教学过程数据。默认不提供账号（Q-06）。**合规证据与 SSO/教务配置只归 `maintenance`**，教师仅能提交/审核本人课程的 AI 内容，评审导出使用只读证据视图。

### 10.3 权限实现要求

1. **服务端强制**：每个路由声明 `courseId + allowedRoles`；学生数据额外校验 `studentId === session.user.studentId`。前端隐藏控件只是体验，不是安全边界。
2. **对象级校验**：任务点、答卷、抓拍图、学生档案均校验课程归属与本人归属；跨课程/跨学生返回 404（不泄露存在性）。
3. **锁定校验**：学生访问未解锁任务点返回 403 `TASKPOINT_LOCKED`，附条件与进度；不返回资源内容。
4. **教师预览**：教师可查看学生学习页，但不得写入学习记录/成绩/抓拍；预览模式页面显示“预览（不产生记录）”。
5. **课程管理员**：只读接口白名单；课程首页展示建设进度与资源完整度；不渲染任何编辑按钮；不开放教学运行/考核评价/学习分析/科研，无学生个人明细。
6. **会话隔离**：同一浏览器切换账号必须重新登录；学生 A/B 使用不同浏览器上下文/标签页，互不覆盖会话。
7. **维护入口**：不出现在左导航；需维护令牌；操作写审计；令牌不写入仓库、文档或前端包。
8. **合规与接入**：证据包、招标响应表、SSO/教务配置仅 `maintenance` 可写；评审只读通过导出件或一次性只读令牌，不开放教师/学生；接口元数据不含密钥；AI 审核只允许本人课程教师操作，且审核记录不可篡改。
9. **演示属性**：`demoAttribute` 由服务端返回，前端不得自行把学情看板标为“演示”或把其他模块标为“非演示”；导出评分表读取同一常量。

---

## 11. 关键异常与降级设计

> 对应 requirement §7.3，并补充设计处理与用户可见行为。

| 编号 | 异常 | 触发 | 服务端处理 | 用户可见 | 验收关联 |
|---|---|---|---|---|---|
| E-01 | 断网/弱网 | 全场景 | 静态资源本地；外部适配器快速失败并降级 | 顶部“离线模式/外部服务不可用”；主线继续 | AC-58 |
| E-02 | 摄像头拒绝 | 考勤、实践 | 使用预置抓拍/文字输入；记录 `source=preset` | “摄像头不可用，使用演示抓拍”标识 | AC-26/29 |
| E-03 | 人脸识别失败 | 考勤 | 按策略写异常或阻断；不写成功 | 异常记录/阻断提示；策略可切换 | AC-28 |
| E-04 | AI 超时 | 图谱、问答、科研、实践 | 超时 8s 回退缓存；无缓存返回可重试错误 | “已使用缓存结果”/“重试” | AC-08/20/29/41 |
| E-05 | 3D/WebGL 失败 | 展厅、模型、实践 | 返回静态资源与热点/展板列表 | 降级视图 + 重试；不阻断后续 | AC-18/25/29 |
| E-06 | 音频自动播放被拦截 | 展厅、3D 热点 | 前端检测 `play()` rejection | “点击播放”按钮；文字始终可见 | AC-18/25 |
| E-07 | 文件格式不支持/超大 | 知识库、富媒体、导入 | 前置 MIME/大小校验；行级/字段级错误 | 可接受格式与大小；不部分写入 | AC-20/22/40 |
| E-08 | 数据被误操作污染 | 全场景 | 软删除/二次确认/重置 | 影响说明；重置回基线 | AC-05/55 |
| E-09 | 演示超时 | 全场景 | 无服务端处理；脚本预留跳过点 | 讲解员按计时表；支线可跳过 | AC-03/55 |
| E-10 | 浏览器/分辨率不兼容 | 全场景 | 服务端不区分；前端特性检测 | 不支持提示；备用浏览器 | AC-57 |
| E-11 | 会话过期/并发 | 登录、切换 | 会话校验；单账号单会话 | 重新登录回原页；并发提示 | AC-01/04 |
| E-12 | 外部学术引擎不可用 | 星链 | 本地索引降级；标注“本地检索” | 不伪造外部结果 | AC-44 |
| E-13 | 导出失败 | 海报、成果、成绩 | 校验格式/权限；失败不生成空文件 | 原因 + 重试/替代格式 | AC-46 |
| E-14 | 重复率不可达 | 组卷 | 校验 `k=n×r` 是否为整数；非整数返回 `REPEAT_RATE_UNREACHABLE`，不取整 | 显示粒度、最近可达值、可选题量 | AC-32 |
| E-15 | 片段越界/倒置 | 视频剪辑 | 服务端校验；保留原值 | 时间轴标红 + 字段错误 | AC-23 |
| E-16 | 替换视频失败 | 视频任务点 | 事务回滚，保留原版本 | 错误提示；历史不受影响 | AC-24 |
| E-17 | 规则冲突/循环 | 闯关/分层 | 保存前校验；拒绝并指出冲突项 | 高亮冲突；不保存 | AC-15/17 |
| E-18 | 导入行错误 | 成绩导入 | 事务全量回滚；返回行号/原因 | 错误行下载；原数据不变 | AC-40 |
| E-19 | 并发编辑冲突 | 图谱/规则 | `If-Match` 校验；409 | 差异提示 + 刷新 | AC-06/15 |
| E-20 | 资产缺失/损坏 | 启动/加载 | 启动校验 sha256；拒绝启动 | 缺失清单 + 修复指引 | AC-05/58 |
| E-21 | 视频规格/字幕/微课不合规 | 资产打包/微课保存 | ffprobe 与行宽校验；`ASSET_SPEC_INVALID`；不写入 | 文件 + 字段 + 修复建议；不冒充合规 | AC-66/67 |
| E-22 | 展板总数不足 40 或路径展板不足 4 | 展厅配置/启动检查 | 统计并阻断“≥40”声明；路径不足阻断导览配置 | “总 36/40、路径 3/4”缺口；保留 4 块基线 | AC-66 |
| E-23 | AI 内容未审核即发布/计分 | AI 图谱/问答/摘要/试题/评语/海报 | 403 `AI_REVIEW_REQUIRED`；状态机拒绝 | “需人工审核”+ 跳转审核 | AC-65 |
| E-24 | 第三方训练开关开启/数据外发 | 模型适配器/启动检查 | 阻止启动或阻断调用；记录审计；提示配置 | “合规配置未通过”；不得继续演示 | CMP-03 |
| E-25 | TLS 证书/协议不合规 | 访问/启动检查 | 拒绝非 HTTPS；协议 <1.2 拒绝；证书错误提示 | 证书/协议修复说明；不降级明文 | CMP-02 |
| E-26 | SSO 不可用/映射失败 | 登录 | `SSO_UNAVAILABLE` 或拒绝映射；不自动建号 | 改用本地演示账号；记录降级 | AC-65 |
| E-27 | 教务同步失败/冲突 | 同步任务 | 事务回滚；保留上次成功数据；差异清单 | 任务失败 + 错误明细 + 重试 | AC-65 |
| E-28 | 合规证据缺失/过期 | 证据包/导出 | 状态保持 pending；`provided` 无真实文件/哈希不符时拒绝 | 缺口清单 + 负责人/计划 | AC-65 |
| E-29 | 门禁分母为空（组内全选学/空组） | 闯关 | `sourceTps.length=0` 时返回 `reason=EMPTY_SOURCE` 并默认解锁；不出现 NaN/500 | “该组无可统计任务点，已默认解锁” | AC-15/16 |
| E-30 | 题库容量不足 | 组卷 | 计算 `requiredDistinct`；超过题库返回 `PAPER_BANK_INSUFFICIENT` | 所需题量、题库量、最大可行题量 | AC-32 |

**降级原则**：能降级的不阻断；降级必须可见、可重试、可回退；不得把降级结果伪装成真实结果（尤其 AI、识别、检索）。

---

## 12. 非功能设计

### 12.1 性能预算

| 场景 | 目标 | 设计措施 | 测量方式（下游） |
|---|---|---|---|
| 页面切换 | ≤2s | 路由分包、关键数据预取、骨架屏 | Playwright `performance.now()` 多次取 P95 |
| 8 形态切换（82 节点） | ≤1.5s | 布局在 Worker；SVG 批量更新；复用节点 | 现场/自动化计时 |
| 3D 首载 | ≤5s | GLB ≤8MB、Draco、LOD、预加载 | 冷启动计时 |
| 组卷 200 题 | ≤5s | 索引 + 内存抽题；避免 N+1 | API 计时 |
| 看板加载（40 人/约 5000 记录） | ≤3s | 聚合 SQL + 30s 缓存 + 索引 | API 计时 |
| 文献检索 | ≤2s | 预建倒排索引；分页 | API 计时 |
| 幻灯片翻页 | ≤300ms | 预渲染图片 + 浏览器缓存 | 前端计时 |
| 视频起播 | ≤2s | 本地 MP4、faststart、预加载元数据 | 前端计时 |
| 微课起播（8:00） | ≤2s | 本地 MP4、faststart、字幕预加载 | 前端计时 |
| 展厅首屏（40 块展板） | ≤5s | 展板图集懒加载、路径展板预加载、自由展区分页加载 | 冷启动计时 |
| 展板计数/规格检查 | ≤1s | 聚合查询 + 启动缓存 | API/启动脚本计时 |
| 规则生效（SSE） | ≤2s（P95） | 事件推送 + 前端精确失效 | 双浏览器观测 |
| 重置 | ≤60s | 事务 + 批量插入 + 预构建种子 | 手工/脚本计时 |

> NFR-01 的数值为暂定口径（Q-08）；预算按建议值设计，测量在演示设备与本地网络进行。**本文不声称已达标。**

### 12.2 兼容性

| 端 | 基线 | 设计措施 |
|---|---|---|
| 桌面 | Chrome/Edge 最近 2 个大版本；1920×1080 基准，1366×768 可用 | 特性检测；CSS Grid/Flex；无 IE 兼容 |
| 移动 | iOS Safari / Android Chrome 近 2 年版本；仅展厅强制 | 响应式布局；触控手势；无横向滚动 |
| 分辨率 | 1024 宽以下右面板折叠；<768 仅展厅 | 断点规则 |
| 图形 | WebGL2 优先，WebGL1 降级；不支持则静态 | 能力检测 + 降级 |
| 音频 | 自动播放策略差异 | 始终提供点击播放控件 |

### 12.3 离线与现场稳定性

- 资产全部本地：视频、音频、图片、幻灯片、PDF、GLB、字体、预置抓拍。
- 启动自检：资产清单 sha256、数据库迁移版本、种子版本、端口、证书；任一失败拒绝启动并输出修复步骤。
- 外部依赖：AI/识别/学术检索均有本地适配器；`AI_MODE=hybrid` 为默认（先真实、8s 超时回退缓存），断外网自动转 `cached`，不触发阻塞式错误。
- 备用路径：静态展厅降级、预置抓拍、文字输入、缓存问答、本地检索。
- 现场备份：上一版本目录 + 数据库快照 + 资产包；备用浏览器/笔记本。

### 12.4 安全与隐私

| 项 | 要求 |
|---|---|
| 凭据 | 演示账号密码以 Argon2id 哈希存库；初始密码由部署时注入，不写入仓库/文档/前端包；`.env.example` 仅占位 |
| 会话 | HttpOnly + Secure + SameSite=Lax；会话 2h；退出即失效；单账号单会话 |
| CSRF | 写操作校验 `Origin`/`Referer` 同源；不使用 GET 修改数据 |
| 输入 | Zod 校验；SQL 参数化；上传 MIME + 扩展名 + 大小校验；路径规范化防穿越 |
| 输出 | React 默认转义；富文本白名单；禁止 `dangerouslySetInnerHTML` 渲染用户内容 |
| CSP | `default-src 'self'`；禁止外部脚本/连接；媒体/图片仅本地 |
| 日志 | 请求 ID、用户、课程、动作、结果；不记录密码、令牌、完整人脸图 |
| 隐私 | 学生数据全部虚构；默认抓拍为预置演示图，不采集真实生物特征；可选本地预览不落盘；页面标注；重置仅清理运行时生成文件；不对外上传 |
| 生物特征 | 默认不使用真实人脸算法；如未来切换，需另行合规审批（Q-05），不在本次范围 |
| 版权 | 素材来源登记；自制示例文献/题库；不现场下载外部内容（Q-04） |
| 传输安全 | 全站 HTTPS，TLS 1.2+；HSTS；禁用弱套件；HTTP 301；证书/协议纳入启动检查（CMP-02） |
| 数据本地化 | 演示数据、学习记录、抓拍、文献仅存本地/采购人指定环境；默认不上公有云、不出境；外链白名单为空（CMP-01） |
| 第三方模型 | 学习数据/作答/抓拍/文献不得用于第三方训练/微调；启用第三方模型须关闭训练并留存配置与审计；启动检查阻断违规配置（CMP-03） |
| 等保 | 按等保二级及以上做设计与配置（最小权限、审计、备份恢复、口令策略、边界防护）；测评/备案以生产环境证据响应，演示系统不替代测评（CMP-04） |
| AI 治理 | AI 内容统一“AI 生成”标识；发布/计分前人工审核；审核记录可追溯；导出件同样标识（CMP-05） |
| 统一认证 | 支持 OIDC/Mock；映射本地用户；不存第三方口令；映射失败拒绝登录；会话仍由本地 Cookie 管理（CMP-06） |
| 教务同步 | 课程/选课/成绩同步；幂等键；失败回滚；字段/频率待 Q-17；不以“演示”为由缺失能力（CMP-06） |
| 证据边界 | 未取得证书/测评/联调结果只能标 pending；页面与导出件不得写“已通过” |

### 12.5 日志与可观测

- 结构化日志：`ts, level, requestId, userId, courseId, action, entity, entityId, result, durationMs, degraded`。
- 审计事件：登录/登出、编辑保存、规则变更、替换视频、重置、导出、通知下发、权限拒绝。
- 前端错误上报到本地 API（不含个人信息）；控制台无未捕获异常（AC-57）。
- 健康检查返回：DB、资产、AI/识别适配器模式、种子版本；供现场开场前检查。

### 12.6 确定性与复现

| 随机源 | 种子 | 存储 | 复现方式 |
|---|---|---|---|
| 组卷抽题 | `seed` 请求参数/默认基线 | `Paper.seed` | 相同种子 + 参数重生成 |
| 考试码 | 种子 PRNG | `Exam.access_code` | 查看/重生成 |
| 随机抓拍 | 种子 PRNG | `AttendanceRecord` 时间点 | 按策略与种子复算 |
| AI 结果 | 缓存键（课程+对象+指令哈希） | 缓存表 | 命中缓存返回同一结果 |
| 查重 | 预置索引 + 确定性匹配 | 报告版本 | 同库同文本结果一致 |

- PRNG 使用 `mulberry32`，禁止 `Math.random()` 直接决定业务结果。
- 所有写操作记录 `created_at` 与操作者；重置后时间基线由种子固定（相对时间可配置）。

### 12.7 可访问性与可读性

- 键盘可达：Tab 顺序合理；焦点态可见；弹层焦点陷阱。
- 对比度：正文 ≥4.5:1；大字号 ≥3:1；状态不仅靠颜色（文字/图标辅助）。
- 图标按钮必须有文字或 `aria-label`；本设计优先文字按钮。
- 视频/旁白提供文字说明；音频可控；动效可关闭（`prefers-reduced-motion`）。

### 12.8 数据规模与容量

| 项 | 规模 | 说明 |
|---|---|---|
| 课程 | 1 主课 + 1 课程壳 | 课程壳仅章节 |
| 学生 | 40（2 个登录账号） | 班级数据集 |
| 任务点 | 27（12 闯关） | 4 类型 |
| 题库 | 200 | 5 KP × 3 题型 |
| 学习记录 | 约 5,000（含 12 条视频基线） | 单课程 |
| 文档/切片 | 3 份 / 56 切片 | 可扩展 |
| 公共库 | 520 | 元数据 |
| 模型 | 120 库 / 3 精模型 | GLB |
| 素材 | 520 库 / 60 场景 | 布展 |
| 文献 | 2 篇（≤20 页） | PDF 带文本层 |
| 展厅 | 40 块（4 路径 + 36 自由） | 3D + 旁白 |
| 视频 | 3:00 / 8:00 微课 / 10:00 任务点 | 1080p/25fps/H.264/AAC；字幕 ≤14 字/行 |
| 对标 | 5 门 × 四维 | 交付报告数据 |
| 合规证据 | 6 类 + 规格记录 | 状态与负责人 |
| 资产包 | 建议 ≤2.0GB | 视频 1080p、模型 ≤8MB、PDF ≤20MB |

---

## 13. 验证映射（AC-01～AC-68）

> **状态说明**：以下均为设计映射，当前全部“待实现、待验证”。本节点未执行任何构建、接口、E2E 或现场验证，不得引用为“已通过”。验证方法代号：U=单元测试，I=接口/集成测试，E=端到端（Playwright），M=人工现场/走查，P=性能计时，S=静态检查/代码走查。AC-59～AC-68 的映射见 §13.9，**不得**因为“新增”而写成已验证。

### 13.1 全局与主线

| AC | 设计落点 | 验证方法 | 证据类型 |
|---|---|---|---|
| AC-01 | 登录页、`AppShell` 标题、页脚、对外材料常量 | E + S | 截图、常量检索 |
| AC-02 | 三区布局、路由表、面包屑、右面板 | E + M | 9 场景截图、点击路径记录 |
| AC-03 | 25 分钟脚本（§14.7）、14 项现场演示能力 + 学情看板 1 项非演示、15 模块路由 | M + E + P | 计时表、录屏、逐项操作清单、计数常量核对 |
| AC-04 | RBAC 中间件、角色矩阵、学生归属校验 | I + E | 越权请求响应、双角色截图 |
| AC-05 | 重置服务、种子版本、快照 | I + M | 重置前后计数、DB 快照 |

### 13.2 课程设计

| AC | 设计落点 | 验证方法 | 证据类型 |
|---|---|---|---|
| AC-06 | 8 形态布局注册表、同一图数据 | U + E | 切换前后节点/边/名称集合断言、截图 |
| AC-07 | 节点/边编辑、层级、删除确认、保存 | U + I + E | 保存前后 API/DB、刷新截图 |
| AC-08 | 3 种生成来源、事务、字段级错误 | I + E | 生成结果、错误响应、资源关联 |
| AC-09 | 同步预览/应用、`nodeKey` 去重（条件项；Q-02 未确认前不计入通过率） | I + E | 目标课程节点、差异清单、冲突确认 |
| AC-10 | 美化意图解析、样式字段、≥3 套配色 | U + E | 样式前后对比、数据不变断言 |
| AC-11 | 问题图谱 1+5、答案对照、编辑保存 | I + E | 页面截图、API 数据 |
| AC-12 | 五层树、3/9/27、4 类型、计数 | I + E | 树展开截图、计数 API |
| AC-13 | 教师端点项目/任务/任务点路由与对象 ID | E + M | 三段落点截图、URL/ID 对照 |
| AC-14 | 学生端同路径学习页、无编辑控件、锁定提示 | E + M | 三段落点截图、控件断言 |
| AC-15 | `evaluateGate`、条件/进度展示、自动解锁 | U + I + E | 锁定/解锁截图、进度 API |
| AC-16 | 选学开关、排除分母、口径标注 | U + I + E | 统计前后数值、页面口径 |
| AC-17 | 分层区间、两套集合、边界归属、实时生效 | U + I + E | 两学生路径、SSE/轮询记录 |
| AC-18 | 展厅模板、4 块导览路径展板（总 40）、导览、旁白、嵌入、移动 | E + M | 桌面/手机截图、导览录屏、40/4 计数 |

### 13.3 内容资源

| AC | 设计落点 | 验证方法 | 证据类型 |
|---|---|---|---|
| AC-19 | 全量/增量同步、哈希去重、状态 | I + E | 同步前后条目、增量差异 |
| AC-20 | 上传/切片/编辑删除、问答引用、跳转 | I + E | 切片 API、问答引用、原文定位截图 |
| AC-21 | 公共库 520、学科/专业筛选、订阅 | I + E | 计数、筛选结果、订阅状态 |
| AC-22 | 富媒体块、预渲染幻灯片、页码置灰、测验关联 | E + M | 8 页逐页截图、置灰、作答关联 |
| AC-23 | 片段时间轴、校验、有效时长 | U + I + E | 片段 API、时长计算、校验错误 |
| AC-24 | 视频版本化、替换事务、历史不变 | U + I + E | 替换前后 12/8 计数与分值快照 |
| AC-25 | 模型库 120、3×8 热点、交互、批量识别、嵌入 | I + E + M | 模型/热点 API、交互录屏、嵌入截图 |

### 13.4 教学运行

| AC | 设计落点 | 验证方法 | 证据类型 |
|---|---|---|---|
| AC-26 | 双场景触发、四视频节点、12 条基线、检索 | I + E | 抓拍记录 API/列表、检索结果 |
| AC-27 | 定时/随机策略、种子、策略标注 | U + I + E | 触发时间点、策略字段 |
| AC-28 | 失败策略、异常记录、阻断、即时生效 | I + E | 两种策略截图、异常记录 |
| AC-29 | 场景生成、漫游、6 组对话、四维评分 | E + M | 对话记录、评分明细、反馈 |
| AC-30 | 60 项布展、素材库 520、两类互动任务 | I + E | 布展保存/还原、任务作答 |

### 13.5 考核评价

| AC | 设计落点 | 验证方法 | 证据类型 |
|---|---|---|---|
| AC-31 | 200 题、5 KP、3 题型、筛选统计 | I + E | 计数/筛选 API、截图 |
| AC-32 | §7.4.4 精确算法；0/1%/2%/3%/20%/80% 与题库不足矩阵；`same/diff/symmetricDiff` 唯一定义；3 套 | U + I + E | 九行请求/响应断言（§7.4.4）、错误码、pairwise 数值（按 `same+diff=n`、`symmetricDiff=2×diff` 复算）、页面公式与差异清单 |
| AC-33 | IP 白名单、考试码、抓拍/切屏/人脸事件 | I + E | 非允许 IP 403、事件时间线 |
| AC-34 | 3 份答卷、打分/评语/批注、双视图 | I + E | 批注坐标、两视图一致性 |
| AC-35 | 三项权重、100% 校验、参与率、总分复算 | U + I + E | 权重错误 422、复算结果 |
| AC-36 | 5 库、总体/分段、逐句高亮、来源 | U + I + E | 报告 API、命中片段、重检结果 |

### 13.6 学习分析

| AC | 设计落点 | 验证方法 | 证据类型 |
|---|---|---|---|
| AC-37 | 40 人聚合、筛选、口径、图表 | I + E | 指标 API、图表截图 |
| AC-38 | 阈值、2 人预警、一键通知、状态 | I + E | 名单、通知记录 |
| AC-39 | 学生档案、与看板一致、越权 | I + E | 档案 API、越权响应 |
| AC-40 | 自定义维度、模板导入、行错误、回滚 | U + I + E | 维度统计、错误行、事务回滚 |

### 13.7 AI 科研助手

| AC | 设计落点 | 验证方法 | 证据类型 |
|---|---|---|---|
| AC-41 | 2 篇文献、默认问题、问答表格、预览/检索 | I + E | 问答、目录、检索定位 |
| AC-42 | 三类词云、频次、页码、位置 | I + E | 词云 API、点击定位截图 |
| AC-43 | 章节摘要、脑图/Markdown、章节试题 | I + E | 摘要、双视图、试题筛选 |
| AC-44 | 4 条链、发布订阅、链内对话、4 种加资源 | I + E | 链状态、消息、资源类型 |
| AC-45 | 逐段翻译、结构摘要、多篇速览、多篇图谱 | I + E | 对照视图、图谱数据 |
| AC-46 | 海报导出、3 份成果、并行任务 | I + E | 导出文件、CRUD、任务状态 |

### 13.8 数据贯通与一致性

| AC | 设计落点 | 验证方法 | 证据类型 |
|---|---|---|---|
| AC-47 | 节点生成任务点、反向引用、删除提示 | U + I + E | 双向跳转、引用清单 |
| AC-48 | 资源/规则绑定、学生端呈现、即时生效 | I + E | 绑定 API、学生端截图 |
| AC-49 | 记录→成绩→看板链路、同 ID、复算 | U + I + E | 链路截图、复算脚本 |
| AC-50 | `project_key` 关联、跳转、跨课程隔离 | I + E | 变更前后查询、404 |
| AC-51 | 设计令牌、六类模板、统一交互 | S + M | 走查表、截图对照 |
| AC-52 | 列表/详情/图表/长文本/格式 | S + M | 走查表、图表口径截图 |
| AC-53 | 展厅响应式、PC 1366+ | E + M | 手机/平板/PC 截图 |
| AC-54 | 性能预算与计时 | P | 计时记录、trace |
| AC-55 | 连续 2 次 + 重置、无脏数据 | M + I | 两次计时、重置计数 |
| AC-56 | 账号/页面/日志/抓拍隐私 | S + I + M | 凭据检索、抓拍标识、权限响应 |
| AC-57 | 兼容矩阵、控制台异常 | E + M | 多浏览器截图、控制台日志 |
| AC-58 | 断网/弱网主线 | M + E | 离线录屏、降级提示 |

### 13.9 招标指标、合规与交付验收（AC-59～AC-68）

| AC | 设计落点 | 验证方法 | 证据类型 |
|---|---|---|---|
| AC-59 | 计数常量、导航“非演示”标签、requirement §8.3 矩阵对照、评分表模板；14 项模块入口 | E + S + M | 常量检索、14 项入口截图、计数一致性断言 |
| AC-60 | ●16 分评分表（模块完整 3/功能完整 6/操作与运行 7）、25 分钟计时、不合并计分 | M + P | 评分表（签字/时间）、计时记录、逐项证据、无缺项核查 |
| AC-61 | 本地部署、真实页面操作、无远程/录屏/假入口；设备清单；随机指定 1 项重复操作 | M + S | 现场见证、设备清单、随机抽查记录、重复操作一致性 |
| AC-62 | `TenderResponseItem`（star）、条款空列 + “待核对” | S + M | 响应表；Q-13 前不得填条款/判定 |
| AC-63 | `TenderResponseItem`（important）、负偏离与扣分 | S + M | 响应表、负偏离清单、扣分复核 |
| AC-64 | `TenderResponseItem`（general，9 分） | S + M | 评分细则对照表；不与 ★/▲/● 重复计分 |
| AC-65 | `ComplianceEvidence` + `/admin/compliance` + AI 审核状态机 + SSO/教务适配器 | I + E + S | 证据清单导出、TLS 扫描（未执行则 pending）、训练开关配置、审核记录、联调记录；不得用占位路径冒充 provided |
| AC-66 | 目标展板 40/路径 4（实测计数分离）、微课 8:00、对标 5 门、公共库 520、模型 120、素材 520、图谱 8 形态/≥3 层 | I + E + M | 计数 API（target 与 measured 分列）、页面截图、ffprobe、对标报告；未生成时如实显示 0/40 |
| AC-67 | `AssetSpec`/`verify-spec`、`SpecBadge`、字幕校验 | U + I + S | ffprobe 输出、字幕行宽校验、播放器截图 |
| AC-68 | 培训/售后/修改量证据模板、运行手册、审计导出 | S + M | 培训记录、SLA/承诺、变更统计口径与记录 |

> AC-62/AC-63/**AC-65**/AC-66/AC-68 在 Q-13～Q-18 确认前按**条件项**处理：可准备响应框架与证据模板，但不得写成“已满足/已通过”，也不得编造条款、计数或证据路径（N-01；requirement §12.1）。

### 13.10 验证执行顺序（建议）

1. **数据不变量**（I-01～I-30）先于页面验收：种子校验、计数、链路、替换不变性、40 展板/4 路径、微课时长、视频规格/字幕、AI 标识/审核、TLS/数据本地化、合规证据/规格默认值。
2. **规则算法**单元测试：闯关边界（含空分母）、分层边界、重复率九行矩阵与两个错误码、互评、查重、看板复算。
3. **接口契约**：Zod 响应校验、权限矩阵、错误码、幂等、SSO 映射、教务同步幂等。
4. **端到端 9 场景**：按 §14.7 顺序，先单场景后整链；学情看板按非演示能力单独验证，不混入 14 项计时。
5. **现场计时与两次运行**：演示设备、断网、移动端、重置后复跑；14 项计分演示合计 22:00。
6. **一致性走查**：AC-51/52/56/59 人工走查表；AI 标识/审核、合规证据状态、计数文案。
7. **规格与合规抽查**：ffprobe、字幕行宽、TLS 扫描、训练开关、SSO/教务联调样例、证据包导出。

> 通过判定严格按 requirement §12.1：现场可观察 + 可复查；不接受“代码有但页面不可达”“静态图替代操作”。

---

## 14. 交付、发布与恢复

### 14.1 构建与运行（设计目标，未执行）

```bash
# 依赖与构建（版本以实现时 lockfile 为准）
pnpm install --frozen-lockfile
pnpm build                 # web + api + contracts
pnpm seed --version 2026.12.1
pnpm verify:assets         # 校验 manifest sha256 / 媒体可读
pnpm verify:spec           # 1080p/25fps/H.264/AAC、字幕 ≤14 字/行、微课 5–15 分钟、展板 40/路径 4
pnpm start                 # 同源 API + 静态资源（HTTPS）
```

- 生产启动不执行 `dev` 依赖；Node 20 LTS；时区 `Asia/Shanghai`。
- 启动顺序：资产校验 → 规格校验（视频/字幕/微课/展板）→ DB 版本检查/迁移 → TLS 配置检查 → 种子检查 → 启动服务 → `/health` 自检通过。
- 演示模式默认：`AI_MODE=hybrid`、`RECOGNITION_MODE=simulated`、`ACADEMIC_SEARCH_MODE=local`、`SSO_MODE=mock`、`MICROCOURSE_ENABLED=true`、`EXHIBITION_TOTAL_BOARDS=40`。

### 14.2 环境变量（仅占位，不含真实值）

| 变量 | 用途 | 默认/要求 |
|---|---|---|
| `PORT` | 服务端口 | 8443 |
| `DB_PATH` | SQLite 文件 | `./data/demo.db` |
| `ASSET_DIR` | 资产目录 | `./assets` |
| `SESSION_SECRET` | 会话签名 | 部署时生成，≥32 字节，不入库/文档 |
| `DEMO_MAINTENANCE_TOKEN` | 重置令牌 | 部署时注入，不入库/文档 |
| `AI_MODE` | `hybrid` / `cached` / `live` | `hybrid`（超时/离线回退 cached） |
| `RECOGNITION_MODE` | `simulated` / `live` | `simulated` |
| `CAPTURE_SOURCE` | `preset` / `camera_preview` | `preset`（不采集真实生物特征） |
| `ACADEMIC_SEARCH_MODE` | `local` / `remote` | `local` |
| `SSO_MODE` | `oidc` / `mock` / `disabled` | `mock`（联调证据；主线仍可用本地账号） |
| `SSO_ISSUER` / `SSO_CLIENT_ID` | 统一认证元数据 | 部署注入；不写入文档/仓库 |
| `ACADEMIC_SYNC_ENABLED` | 是否启用教务同步 | `true`；`false` 时证据标 pending |
| `MICROCOURSE_ENABLED` | 微课条件项开关 | `true`（Q-15 未确认前可关） |
| `EXHIBITION_TOTAL_BOARDS` | 展厅展板总数目标 | `40`（4 路径 + 36 自由；Q-14 未确认前可降为 4） |
| `AI_TRAINING_DISABLED` | 第三方模型训练关闭证据 | `true`；启动检查为 false 时阻断 |
| `DEMO_SEED` | 业务随机种子 | `20261209` |
| `TZ` | 时区 | `Asia/Shanghai` |

> 仓库只提交 `.env.example`（占位）；真实密钥由部署环境注入，不写入文档、日志或前端包。

### 14.3 发布顺序（适用顺序）

1. 需求/设计/裁决冻结：确认 `decisions.md` 最新（D-001～D-020）、无未处理阻断；Q 项按 D-019 的 AI 建议口径执行并标注“待产品确认”。
2. 构建产物：web、api、contracts、种子、资产清单、**规格校验报告**。
3. 在演示设备执行种子与资产校验、`verify:spec`，跑冒烟（登录、图谱、任务点、看板）。
4. 执行 §13 的规则单测、接口契约、9 场景 E2E；**14 项演示与学情看板分开计时**。
5. 生成候选版本（目录 + 版本号 + 资产 manifest + 证据包快照）。
6. 部署到演示机：停止旧服务 → 备份 DB/资产 → 切换目录 → 执行 schema 迁移与 v1.2 字段回填（失败回滚）→ TLS 证书检查 → 启动 → `/health` → 重置基线。
7. 现场彩排：连续 2 次 25 分钟、断网、移动端展厅、40 展板/4 路径、8 分钟微课、字幕与 AI 标识抽查。
8. 合规与指标核对：CMP-01～06 证据状态、★/▲/一般/●响应表、TLS/训练开关/SSO/教务样例；未取得项标 pending。
9. 演示与证据归档：计时、录屏、截图、日志、评分表（不含敏感信息）。
10. 仓库侧：仅推送工作分支并按主分支合并队列规则提交 PR；默认分支由 PR 合并更新（由后续节点执行，本节点不推送）。

### 14.4 数据迁移与兼容

- **新建项目，无历史数据迁移**。`schema_migrations` 记录结构版本；`seed_version` 记录数据版本。
- v1.1 新增结构：`ExhibitionBoard`（40 块/路径标记）、`VideoAsset` 规格字段、`AiGenerationMeta`/`ReviewRecord`、`SsoIdentity`、`AcademicSyncJob`、`ComplianceEvidence`、`TenderResponseItem`、`BenchmarkCourse`。均为**新增表/可空列**，不改变既有主键与关系；空库直接建表，已有演示库通过迁移脚本补列并回填默认值。
- v1.2 新增/调整字段：`Paper.repeat_rate_requested/actual/basis/shared_count`、`PaperDiff.unique_base_ids/unique_target_ids/symmetric_diff_ids/diff_definition`、`AssetSpec.spec_valid/evidence_path`。均为**新增可空列/带默认值列**；旧试卷若无法从记录复算 `repeat_rate_actual`，迁移标记 `legacy_unverified=true` 并要求重新生成，不得用请求值冒充实际值；`ComplianceEvidence`/`AssetSpec` 旧数据回填 `pending`/`false`，不得回填 `provided`/`true`。
- 结构变更：按序执行迁移脚本；迁移前自动备份 `demo.db`；失败回滚。
- 数据变更：演示数据允许**破坏性重建**（重置），不承诺跨版本保留学习记录；发布说明必须写明。
- 资产变更：`assets/manifest.json` 带版本、sha256 与规格字段；版本不匹配或规格不合规拒绝启动，防止“页面有、文件无/规格不符”。
- 证据包变更：`compliance/evidence.json` 带版本与时间戳；证据状态变更只追加记录，不覆盖历史；导出件保留版本号。
- 兼容：演示基线只保证同版本 DB + 同版本资产；跨版本 DB 不保证可读，升级以“重建 + 重置”为准。

### 14.5 回滚与恢复路径

| 故障 | 恢复步骤 | 数据影响 |
|---|---|---|
| 新版本启动失败 | 停止服务 → 切回上一版本目录 → 恢复上一版 DB 快照 → 启动 → `/health` | 丢失新版本内产生的数据 |
| DB 损坏/迁移失败 | 停止 → 恢复最近快照；无快照则重建并 `seed` | 回到基线或最近快照 |
| 资产缺失/损坏 | 用上一版资产包覆盖 → `verify:assets` → 重启 | 无业务数据影响 |
| 外部 AI/识别/检索不可用 | 切 `cached`/`simulated`/`local` → 重启或热切换 | 结果标注降级，不伪造 |
| 演示中数据被污染 | 隐藏入口执行重置 → 刷新 | 回到基线；需重新登录 |
| 移动端证书问题 | 使用预置受信证书/备用设备；展厅可静态降级 | 不影响桌面主线 |
| 浏览器异常 | 切换备用浏览器/设备；保留同一后端 | 无 |
| 视频规格/字幕不合规 | 用合规资产替换 → `verify:spec` → 重启；不修改规格声明 | 无业务数据影响；不得带病演示 |
| 展板不足 40/路径不足 4 | 补展板或明确降级为 4 块基线并在证据标“不适用”（Q-14） | 计数变化；不伪造 |
| AI 审核未完成 | 阻断发布/计分；补审核或改用非 AI 内容 | 不产生正式成绩/成果 |
| TLS/训练开关配置错误 | 修正证书/配置 → 重启自检；禁止明文或带训练开关演示 | 无 |
| 旧试卷重复率不可复算 | 标记 `legacy_unverified` → 重新生成或重置基线 | 不改变历史成绩；不得用请求值冒充实际值 |
| 证据/规格状态被误标为 provided/true | 回滚为 `pending`/`false` → 删除或更正登记 → 重新核验 | 不计为已提供；保留审计记录 |
| SSO/教务同步不可用 | 切 `SSO_MODE=mock/disabled`；保留证据 pending；主线用本地账号 | 不伪造联调记录 |

**回滚原则**：先保演示连续性，再查原因；回滚后必须重新执行冒烟与重置；不得在回滚后用旧截图冒充新证据。

### 14.6 演示前检查清单（现场）

| # | 检查项 | 通过标准 |
|---|---|---|
| 1 | 电源/扩展屏/分辨率 | 1920×1080，投屏正常 |
| 2 | 浏览器版本 | Chrome/Edge 最近 2 版；无未捕获异常 |
| 3 | 证书/访问 | `https://localhost:8443` 无警告；移动端可访问 |
| 4 | 摄像头/麦克风（可选） | 默认抓拍为预置图；如需语音/预览再授权，拒绝时有预置兜底 |
| 5 | 音频 | 旁白/片花可点击播放；音量正常 |
| 6 | 账号 | 教师、学生 A、学生 B 可登录；单会话 |
| 7 | 基线计数 | 64 KP、82 节点、27 TP、200 题、40 学生、2 预警、520 公共库、120 模型；展板目标 40（路径 4），实测以计数页为准 |
| 8 | 8 形态 | 切换无丢失；≤1.5s |
| 9 | 3D/展厅 | 3 模型、展板目标 40/路径目标 4（实测计数一致方可演示）、导览、移动端 |
| 10 | 视频 | 10 分钟可播；片段 30–570s；12 记录/8 成绩；3 分钟/8 分钟微课可播 |
| 11 | 规则 | TG-02 初始锁定；选学可切换；两套分层 |
| 12 | 考核 | 3 套卷、差异、3 答卷、5 库查重 |
| 13 | 看板 | 2 预警；通知可下发；“非演示能力”标签可见 |
| 14 | 科研 | 2 文献、4 星链、海报导出、3 成果、AI 标识/审核状态 |
| 15 | 离线 | 断外网后主线可走；降级提示可见 |
| 16 | 重置 | 重置后计数回基线；入口不显眼 |
| 17 | 计时 | 秒表/录屏就绪；脚本与跳过点确认；14 项计分 22:00 |
| 18 | 备份 | 上一版本、DB 快照、备用设备就绪 |
| 19 | 视频规格/字幕 | 1920×1080、25fps、H.264、AAC；字幕每行 ≤14 字；`verify:spec` 通过 |
| 20 | 微课 | 8:00，落在 5–15 分钟；与 3 分钟视频为不同资产 |
| 21 | 合规证据 | CMP-01～06 状态可见；pending 未被写成“已通过”；TLS 无明文 |
| 22 | AI 治理 | 所有 AI 内容有“AI 生成”；发布/计分项审核 approved；训练开关关闭 |
| 23 | 统一认证/教务 | Mock/OIDC 入口可用；映射/失败回退样例；教务同步任务可触发/重试 |
| 24 | 计数一致性 | 页面/评分表/材料均为“14 项现场演示 + 学情看板 1 项非演示”，无“十五项能力” |

### 14.7 25 分钟演示脚本与设计落点

> 计时口径按 Q-12 暂定：点击登录开始，科研最后动作结束；不含开场/Q&A。总预算 25:00。**14 项计分演示（S-02～S-07、S-09）合计 22:00；S-01 全局 1:00；S-08 学情看板 2:00 为非演示补充，可整段跳过且不影响 14 项与 ●16 分。**

| 场景 | 时间 | 路由/操作 | 设计落点 | 超时/失败跳过 |
|---|---|---|---|---|
| S-01 登录与定位 | 1:00 | `/login` → `/c/:cid/overview` → 切工作区 | AppShell、面包屑、右面板 | 登录失败用备用账号/浏览器 |
| S-02 知识图谱 | 3:00 | `/design/graph/:gid` 切 8 形态、编辑、美化、问题图谱、章节转化 | 8 形态、编辑、问题图谱 | 跳过同步（条件项） |
| S-03 岗位与闯关 | 2:30 | `/design/competency` 三层跳转；`/design/tasks` 锁定→解锁、选学、分层 | 五层、双角色、规则；TP-005 切选学使分母 4→3 再恢复 | 分层用两学生快速切换 |
| S-04 展厅 | 1:30 | `/design/portal` → 展厅 → 移动端 | 导览 4 路径展板、总 40 块、旁白 | WebGL 失败用静态降级；40 块不塞进导览 |
| S-05 内容资源 | 5:00 | `/content/kb` → `/content/media` → 微课 → 视频 → 3D | 同步/问答、幻灯片、3 分钟/8 分钟微课、片段、替换、热点 | 3D 失败跳过交互保留热点列表 |
| S-06 教学运行 | 4:00 | `/teaching/attendance` → `/teaching/practice` | 抓拍、策略、对话、评分、布展 | 摄像头失败用预置抓拍；语音转文字 |
| S-07 考核评价 | 3:00 | `/assessment` 题库→组卷（20% 成功；可输入 1% 看不可达提示）→监控→阅卷→互评→查重 | 3 套、same/diff/symmetricDiff、批注、5 库；Q-10 公式标注 | 组卷不可达按提示改值，不静默成功；查重无命中展示 0.0% |
| S-08 学习分析（**非演示，不计分**） | 2:00 | `/analytics/dashboard` → 预警 → 档案 → 维度/导入 | 40 人、2 预警、通知 | 可整段跳过；导入失败展示行错误（不阻断） |
| S-09 AI 科研 | 3:00 | `/research/literature` → 星链 → 成果/海报 | 问答、词云、摘要、试题、星链、导出、AI 标识/审核 | 外部检索不可用用本地检索 |

**控制规则**：每场景超时 30s 即跳支线；主线动作必须真实页面完成；不播放录屏替代操作；超时记录为不通过（AC-03/55）。S-07 中若演示 1%/2%/3%，只展示 `REPEAT_RATE_UNREACHABLE` 的粒度与最近可达值，不得为了“好看”改成 5% 后仍宣称按 1% 生成；20% 成功用例须显示 `same=4/diff=16/symmetricDiff=32`。

#### 14.7.1 用户旅程（按角色）

| 角色 | 旅程（页面序列） | 关键决策/分支 | 失败与回退 | 验收落点 |
|---|---|---|---|---|
| 教师（主讲解） | 登录 → 课程首页 → 知识图谱（8 形态/问题图谱/章节转化）→ 岗位图谱（3/9/27）→ 任务与闯关（3 类规则）→ 门户/展厅（40 块/4 路径）→ 知识库（同步/切片/问答）→ 富媒体（幻灯片/录音/测验/微课）→ 视频（片段/替换）→ 3D（3×8 热点）→ 组卷/阅卷/查重 → 学情（非演示，可跳）→ AI 科研（文献/星链/海报） | 是否跨课程同步（Q-02）；是否展示 40 块自由展区；是否跳过学情；AI 结果用 live/cached | 同步/3D/AI/外部检索失败按 §11 降级；微课/规格不合规阻断并说明；不播放录屏 | AC-03、AC-59、AC-61 |
| 学生 A（高分） | 登录 → 课程首页 → 学习路径 → 项目/任务/任务点学习 → 视频（抓拍）→ 实践对话/评分 → 考试/作业 → 个人成绩/进度 | 高分区间进入 `TIER-HIGH`；组间门禁已解锁 | 摄像头拒绝用预置抓拍；语音失败转文字；锁定任务提示条件 | AC-14～AC-17、AC-26～AC-30 |
| 学生 B（低分/预警） | 登录 → 学习路径（低分区间）→ 任务点学习 → 考试/作业 → 个人成绩 → 接收督学通知 | 低分区间进入 `TIER-LOW`；为 2 名预警学生之一 | 同上；通知渠道默认站内信（Q-09） | AC-17、AC-26～AC-28、AC-38/39 |
| 课程管理员（可选） | 登录 → 课程首页（建设进度/资源完整度）→ 课程设计/内容资源只读 | 默认无账号（Q-06）；如启用仅只读 | 越权访问被拒；不接触教学过程数据 | AC-04 |
| 采购人/评委 | 观察；可指定抽查/重复操作 | 由讲解员退出后使用演示账号 | 抽查项失败如实记录，不切换到预置截图 | AC-60、AC-61 |

> 该旅程是**演示脚本视角**，不是实现完成证明；S-08 学情看板可整段跳过，不影响 14 项计分。

### 14.8 交付证据、培训与售后（Q-13/Q-16/Q-18）

| 交付物 | 内容 | 责任/证据 | 状态 |
|---|---|---|---|
| 招标响应表 | ★12/▲19/一般 9 分/●14 项 16 分；条款未取得时空列 + “待核对” | 投标负责人；导出 JSON/PDF | 待 Q-13 |
| 合规证据包 | CMP-01～06 + DATA-29/30；状态与负责人 | 运维/合规；`/admin/compliance` 导出 | 待提供/待测评/待联调 |
| 对标报告 | ≥5 门同类课程 × 内容/资源/教学/技术四维 | 产品/教研；`benchmark.json` + 报告 | 待 Q-16 |
| 培训 | ≥4 次 + 1 次工作坊；签到、日程、材料、满意度 | 交付团队 | 待 Q-18 |
| 售后 | 3 年 SLA/承诺；修改量 ≤15% 统计口径与记录 | 交付团队 | 待 Q-18 |
| 运行手册 | 启动/重置/降级/排障/证据导出；不含密钥 | 开发/运维 | 待实现后编写 |
| 现场证据 | 计时、评分表、截图/录屏、日志（脱敏） | 讲解/测试 | 待现场执行 |

> 上述均为**待执行/待提供**，本节点未产生任何培训、售后、测评或联调记录；不得写成已完成。

### 14.9 仓库与分支边界

- 本节点仅产出工作区 `design.md` 与 `decisions.md` 记录，**不修改仓库、不推送、不创建 PR**。
- 开发节点在 `class` 仓库工作分支实现；合并节点按“主分支合并队列规则”获取锁、提交 PR、核验默认分支合并提交。
- 文档归档目录由后续归档节点处理（上游约定 `docs/requirement-1`；设计目录由归档节点按同一规则确定）。

---

## 15. 风险与依赖

### 15.1 设计新增风险

| 编号 | 风险 | 影响 | 缓解 |
|---|---|---|---|
| DR-01 | 组卷重复率口径（DQ-01）与产品理解不一致 | AC-32 争议 | 页面显示公式与“Q-10 待确认”；`repeatRateBasis` 可切换；Q-10 确认后只改口径、公式与断言，不改题库结构 |
| DR-02 | 互评“参与”定义（DQ-02）被质疑 | AC-35 计算争议 | 展示三项分值/权重/公式；可配置 |
| DR-03 | PPTX 预渲染链路（字体/版式） | “原版式”不达标 | 构建期固定字体与渲染环境；逐页人工核对；失败回退 PDF 页图 |
| DR-04 | 3D 在演示机 GPU/驱动差异 | 卡顿/加载失败 | 模型 ≤8MB、Draco、LOD、静态降级、提前彩排 |
| DR-05 | 25 分钟容纳 15 模块 | 超时 | 固定脚本、预置状态、支线可跳过、彩排计时 |
| DR-06 | 空仓库从零实现工作量大 | 交付风险 | 分期实现（§16.1）；先主链后支线；复用组件与种子 |
| DR-07 | 预置数据被误认为真实成果 | 可信度/合规 | 四类标识；现场操作产生新记录；交付说明如实标注 |
| DR-08 | SSE/轮询在双标签页下的时效 | “实时生效”不达标 | SSE + 10s 轮询兜底；保存后前端主动失效 + 双页验证 |
| DR-09 | 移动端证书/局域网限制 | 展厅移动端无法访问 | 预置受信证书/备用设备；展厅静态降级 |
| DR-10 | 重置遗漏文件（抓拍/上传） | 隐私与基线不干净 | 重置清单化；事务 + 文件清理 + 计数校验 |
| DR-11 | 40 块展板全部进导览导致 1:30 超时 | S-04 超时/体验差 | 4 块路径 + 36 块自由展区；导览只走路径；总数分开展示 |
| DR-12 | 8 分钟微课与 3 分钟视频混淆 | AC-22/66 判定争议 | 独立资产、独立标签、独立时长校验；禁止改标签冒充 |
| DR-13 | 视频规格/字幕在打包后才发现不合规 | AC-66/67 失败 | `verify:spec` 前置阻断；页面规格徽标；彩排抽查 |
| DR-14 | AI 标识/审核流被绕过 | CMP-05 不合规 | 服务端状态机 + 门禁；未审核不可发布/计分；导出件同标识 |
| DR-15 | SSO/教务同步只有文档无联调 | CMP-06 证据不足 | Mock IdP + 同步 Job + 联调样例；未联调标 pending，不写“已通过” |
| DR-16 | 等保/数据本地化被口头承诺替代证据 | CMP-01/04 风险 | 证据包 + 启动检查；未取得只写 pending；不替代生产测评 |
| DR-17 | 14/15 计数在页面/评分表/材料不一致 | AC-59 争议 | 单一常量 + 导出模板；走查检索禁用文案 |
| DR-18 | 为“指标”造功能/造数据 | 可信度与范围失控 | 对标/培训/售后不新增业务模块；不伪造 40 块/微课/条款清单 |

### 15.2 继承需求风险（R-01～R-18）

`requirement.md` §15 的 R-01～R-18 全部继续有效；本设计通过 DD-01～DD-20、E-01～E-30、§14.5 恢复路径承接，不重复展开。重点：

- R-02（3D 性能）→ DR-04 + 静态降级。
- R-03（AI 时延）→ E-04 + `AI_MODE=hybrid` 超时回退缓存，必要时切 `cached`。
- R-05/R-06（版权/人脸）→ §12.4 + Q-04/Q-05 暂定口径。
- R-07（14/15 计数）→ **已由 D-013 落定**；DR-17 防回退，不改功能。
- R-10（预置被当真实）→ `DemoBadge` + 交付说明。
- R-13（★/▲清单缺失）→ Q-13 + §8.21 响应框架，不编造条款。
- R-14（展板≥40/微课 5–15 分钟）→ Q-14/Q-15 + DR-11/DR-12/DR-13，保留旧基线并登记部分覆盖。
- R-15（等保/统一认证/教务）→ Q-17 + DR-15/DR-16 + 证据包。
- R-16（演示真实性）→ 无演示专用入口；AC-61；DD-18/DD-19 不造假。
- R-17（未纳入 7+1 类）→ §2.3 NIS-01～08，默认不构建、不冒充。
- R-18（培训/售后边界）→ Q-18 + §14.8，仅承诺与模板，不写已完成。

### 15.3 关键依赖

| 依赖 | 需要方 | 状态 |
|---|---|---|
| 产品对 Q-02～Q-12、Q-13～Q-19 的书面确认（Q-01 已落定） | 设计/开发/验收 | 未提供；按 §14.1 暂定推进；优先 Q-13/Q-17/Q-19 |
| 招标文件原件/评分表与 comment 原文（★12/▲19/一般 9 分逐项） | 投标/设计/验收 | 未提供；只建响应框架，不编造 |
| 10 分钟/3 分钟/8 分钟微课视频、8 页 PPTX、3 文档、3 答卷、3 作业、2 文献、3 模型、40 块展板、520 实践素材、200 题 | 开发/演示 | 待准备；版权/来源需登记（Q-04） |
| 微课字幕、1080p/25fps/H.264/AAC 转码与校验 | 内容/开发 | 待准备；`verify:spec` 阻断不合规资产 |
| 统一认证 Mock IdP、教务同步字段映射与联调样例 | 开发/交付 | 待准备（Q-17）；未联调标 pending |
| 演示设备（WebGL、摄像头/麦克风、投屏、备用网络） | 现场 | 待确认（Q-07）；设备由供方自带（D-014） |
| 演示账号初始密码/维护令牌注入方式 | 部署 | 待部署时确定，不入库/文档 |
| 培训/售后团队与承诺 | 交付 | 待确认（Q-18） |

---

## 16. 下游交接

### 16.1 开发实现顺序（建议）

| 阶段 | 内容 | 退出条件 |
|---|---|---|
| P0 骨架 | Monorepo、AppShell、登录/RBAC、课程上下文、设计令牌、种子框架、计数常量 | 三区布局与 15 路由可达；种子可重置；14+1 计数一致 |
| P1 主链 | 图谱→任务点→资源/规则→学习记录→成绩→看板 | 主链单场景可走通；不变量 I-01～I-08 通过 |
| P2 课程设计 | 8 形态、问题图谱、岗位 3/9/27、闯关/选学/分层、展厅（40 块/4 路径） | AC-06～AC-18、AC-66 展板计数 |
| P3 内容资源 | 知识库、富媒体、微课/规格/字幕、视频片段/替换、3D | AC-19～AC-25、AC-66/67 |
| P4 教学运行 | 考勤/抓拍、AI 实践、评分、布展 | AC-26～AC-30 |
| P5 考核评价 | 题库、组卷、监控、阅卷、互评、查重 | AC-31～AC-36 |
| P6 分析与科研 | 看板/预警/档案/导入、文献、星链、成果、AI 审核 | AC-37～AC-46、AC-65 |
| P7 硬化 | 离线、性能、兼容、重置、隐私、一致性走查 | AC-51～AC-58；两次完整演示 |
| P8 合规与指标 | TLS、数据本地化、训练开关、SSO/教务适配、证据包、招标响应表、`verify:spec` | AC-59～AC-68；证据状态真实、无编造 |

### 16.2 对开发节点的约束

1. 先读 `decisions.md`、`requirement.md`（v1.2）与本文；实现不得削减 AC，不得把暂定口径写成已确认。
2. 所有随机/模拟/缓存结果必须带来源标识；不得伪造抓拍、成绩、检索来源。
3. 规则算法（闯关/分层/重复率/互评/查重/看板）必须有单元测试；接口必须有契约校验。
4. 只修改任务所需文件；仓库内实现，文档交付在工作区根目录。
5. 提交前检查 diff；未经授权不合并主分支；PR 由合并节点按队列规则执行。
6. **计数**：14 项现场演示 + 学情看板 1 项非演示 + 15 模块，只能读 `capabilityLabel`；不得新增“十五项能力”文案。
7. **合规**：AI 内容必须走“AI 生成”标识 + 审核门禁；TLS/数据本地化/训练开关不得为演示便利而关闭；SSO/教务同步不得删除。
8. **指标**：40 块展板（4 路径）、8 分钟微课、1080p/25fps/H.264/AAC、字幕 ≤14 字/行必须有校验；未达成时如实显示缺口，不造数据。
9. **未纳入项**：NIS-01～08 不建入口、不写种子；不得用 4 类任务点冒充 17 类、用三维智能体冒充数字人。

### 16.3 对测试节点的重点

- 不变量 I-01～I-30 逐条断言；替换视频前后快照对比；40 展板/4 路径、微课时长、视频规格/字幕、AI 审核状态、TLS/训练开关。
- 规则边界：完成率/分数等于阈值、60 分归属、区间重叠/空档、权重 100%、重复率 0/20%/不可达。
- 权限：跨课程、跨学生、锁定任务直访、教师预览不写记录；合规证据/SSO 配置仅维护可写。
- 离线/降级：断外网、摄像头拒绝、WebGL 关闭、音频拦截、AI 超时、SSO 不可用、教务同步冲突。
- 两次完整演示 + 中间重置；移动端展厅；控制台无未捕获异常；14 项计时与学情看板分开统计。
- 证据必须来自真实执行；报告注明环境、版本、时间、限制；不得把 pending 合规项写成“已通过”。

### 16.4 对评审节点的关注点

- 是否覆盖 15 模块/68 AC；是否有“页面有入口但不可操作”。
- 是否把 §14.1 暂定口径误写为“已确认”；是否把 D-013 的 14+1 又写回 15 项能力。
- 是否存在伪造的演示数据/识别/检索/测试证据；是否把 4 块展板写成 ≥40 已满足、3 分钟视频写成微课已满足。
- ★/▲/一般指标是否在 Q-13 前保持“待核对”，没有编造条款号/条款名/分值。
- CMP-01～06 是否只有 pending 却写“已通过”；AI 内容是否有标识与审核记录。
- 数据贯通链路是否可复算；替换视频是否真正不变；40 块/4 路径是否分开展示。
- 交互一致性（新建右上、保存底部、文字按钮、图表口径）与演示真实性（无远程/录屏/假入口）。
- 评审须先读 `decisions.md` 与上一轮 `review.md`，按裁决复核，不重复驳回已修复项；已生效裁决与需求原文冲突时以裁决为准，只在评审中列“裁决风险提示”。
- 本轮复评优先核对 §17.2 的 REV-01～REV-03、N-01～N-07 修改位置：重复率九行矩阵与两个错误码、`diff=n-k`/`symmetricDiff=2(n-k)` 唯一口径、CMP-02 `pending`/`specValid=false`/实测与目标分离；已修复项按证据放行，不因表述差异重复驳回。

---

## 17. 自检与真实性声明

### 17.1 本轮完成的检查（实际执行）

| 检查 | 结果 |
|---|---|
| 读取 `requirement.md` v1.2 全文 | 已读（1,230 行）；9 场景、15 模块、68 AC、27 假设、19 Q 项、§9.4 指标、§11.2～11.4、§14.1 均已纳入 |
| 读取 `decisions.md` | 已读（D-001～D-020 共 20 条）；D-019/D-020 为本轮执行依据；D-001～D-018 原文未改动；未把暂定口径写成产品已确认 |
| 读取 `review.md`（第 1 轮） | 已读；REV-01～REV-03 阻断、N-01～N-07 建议；本轮只修复上述问题，未扩大范围 |
| 核对上游 `clarify` 与工作区需求是否一致 | `sha256sum` 显示 `requirement.md` 与 `.agentflow/inputs/clarify/clarify.md` 均为 `ce7c6f57…87b3`，内容一致 |
| 读取 `clarify/loop-retro.md`、`product-docs-preflight/result.md` | 已读；Q-01 已由 D-013 落定，其余 Q 项仍待产品书面确认 |
| 检查仓库现状 | `4a95773 Initialize repository`；`git status --short` 为空；本节点未修改仓库、未推送 |
| 模块/AC 计数核对 | 15 个功能模块；§13 内 AC-01～AC-68 **68 项全部有映射，无缺号** |
| Q/DQ 计数 | Q-01～Q-19 均出现；Q-01 标已落定，其余标待确认/按 D-019 执行 AI 建议；DQ-01～DQ-17 标设计层待定 |
| 数据基线核对 | DATA-01～DATA-34 均出现；64 KP / 82 节点 / 27 TP / 12 闯关 / 200 题 / 40 学生 / 2 预警 / 520 公共库 / 120 模型 / 520 素材；40 展板（4 路径）/8 分钟微课/1080p 均标“目标值”，未标“已生成/已实测” |
| 不变量核对 | I-01～I-30 连续；I-09 改为精确整除断言，I-29 固定 diff 口径，I-30 固定证据/规格默认值 |
| 旧口径残留检索 | 检索 `round(n * r)`、`k = round`、`diff = 2(n-k)`、`"status":"provided"`、`specValid:true`、`"totalBoards":40`、`pathComplete:true`：无作为“当前结果”的有效命中（§17 自检/反例引用除外）；`2(n-k)` 仅作为 `symmetricDiff` 定义出现 |
| 公式复算（Python，非测试执行） | n=20,r=20% → k=4,same=4,diff=16,symmetricDiff=32,requiredDistinct=52；n=20,r=80% → k=16,same=16,diff=4,symmetricDiff=8；n=20,r=1%/2%/3% → 非整数，`REPEAT_RATE_UNREACHABLE`；n=100,r=1% → requiredDistinct=298>200，`PAPER_BANK_INSUFFICIENT`；n=100,r=20% → 260>200；n=50,r=2% → 148≤200 |
| 凭据检查 | 文档仅含占位变量名与环境变量说明；无真实账号、密码、令牌、密钥 |
| 未验证声明 | 全文保留“待实现/待验证”；无“已实现/已验证/测试通过/验收通过”结论；未执行构建、接口、ffprobe、TLS 扫描或现场演示 |

### 17.2 REV/N 返工处理记录：指令 → 修改位置 → 自检证据

**本轮受影响模块**：考核评价（组卷/差异题/AC-32）、合规证据与招标响应（CMP-02/AC-65）、内容资源与展厅（资产规格/展板计数/AC-66）、课程设计（任务闯关/选学/AC-15～17）。权限矩阵、导航与 14+1 计数未变；无新增页面或接口路径，仅调整既有契约字段与页面状态文案。

**本轮返工（`review.md` REV-01～REV-03、N-01～N-07）**

| 编号 | 问题摘要 | 修改位置 | 自检证据（文本/公式，非运行验证） |
|---|---|---|---|
| REV-01 | `k=round(n*r)` 使 1%/2% 变 0%、3%–6% 变 5%，且无“不可达”提示 | §6.4 I-09；§7.2 拆分 `REPEAT_RATE_UNREACHABLE`/`PAPER_BANK_INSUFFICIENT`；§7.4.4 算法、422 示例、AC-32 九行矩阵；§8.11；§11 E-14/E-30；§13.5 AC-32；§14.7 S-07 | 全文无 `k=round` 有效口径；公式复算 n=20,r=1% → 非整数 → 422；n=20,r=20% → k=4；n=100,r=1% → 298>200 → 题库不足；矩阵含 0/1/2/3/20/80% 与两类错误 |
| REV-02 | §8.11 `diff=2(n-k)` 与 §7.4.4 `diff=16` 矛盾 | §6.3 `PaperDiff` 字段；§7.4.4 响应与页面文案；§7.6 `PaperPairDiff`；§8.11；§13.5 AC-32；I-29 | 统一 `diff=n-k=16`、`symmetricDiff=2(n-k)=32`、`uniqueToBase=uniqueToTarget=16`；全文 `2(n-k)` 只用于 `symmetricDiff` 定义，不再单独称 `diff` |
| REV-03 | 未执行的 TLS/规格被写成 `provided`/`specValid:true`/`totalBoards:40`/`pathComplete:true` | §7.4.8（CMP-02 `pending`、`evidencePath:null`、删除不存在的扫描文件）；§7.4.9（`specValid:false`、`measured:null`、`targetBoards` 与实测分离）；§8.16；§8.21；§6.4 I-30；§6.5 DATA-26/29/33；§13.9 AC-65/66 | 除 §17 自检/反例外，全文无作为当前结果的 `"status":"provided"`、`specValid:true`、`"totalBoards":40`、`pathComplete:true`；种子默认 pending/false/null；`provided` 必须绑定真实存在且 sha256 匹配的文件 |
| N-01 | AC-65 未列入条件项 | §13.9 条件项说明 | 条件项清单已含 AC-62/AC-63/**AC-65**/AC-66/AC-68 |
| N-02 | 选学点不在任何门禁，AC-16 不可观察 | §6.6；§8.4；§14.7 S-03 | TP-005 为 TG-01 门禁点，可现场切选学：分母 4→3、已完成 2/3，再恢复；门禁点仍 12 |
| N-03 | `requiredAvgScore` 未定义，解锁依赖未定义分数 | §6.6 门禁表；§8.4 | TG-01/TG-02 `requiredAvgScore=0`，只按完成率；初始完成 TP-001/TP-002；若 >0 需先补分数基线 |
| N-04 | 空分母导致除零/NaN | §8.4；§11 E-29 | `sourceTps.length=0` → `EMPTY_SOURCE` 默认解锁并提示；不出现 NaN/500 |
| N-05 | `decisions.md` 行数证据不准确 | §17.1 | 删除精确行数，改为“D-001～D-020 共 20 条” |
| N-06 | OCR 口径与需求 §7.3 不一致 | §8.14 | 统一为“OCR 不可用，可重试/转文本；OCR 不在演示范围需标注” |
| N-07 | 跨套默认口径未标注待确认 | §0.4 Q-10；§0.5 DQ-01；§8.11；§14.7 S-07 | 页面/文档标注“Q-10 待确认、暂定跨套”；保留双口径与切换，不写成已确认 |

**上一轮承接（D-012～D-018；v1.1 已完成，本轮未重复修改）**

| 指令 | 设计修改位置 | 自检证据 |
|---|---|---|
| D-012 重做需求定型（非自动返工） | §0.1、§0.2、全文版本与依据 | 版本 v1.2；需求指向 v1.2；D-001～D-020 |
| D-013 Q-01 计数落定：14 项现场演示 + 学情看板 1 项非演示 | 方案要点、§1.1、§2.1、§4.1、§4.5、§8.22、§9.5、§13.1、§13.9、§14.7 | 15 模块表含“演示属性”；学情看板标“非演示”；禁止文案清单 |
| D-014 指标分层与演示真实性 | §0.4 Q-13、§1.2 P-13、§8.21、§13.9 AC-60～64、§14.8、§15.1 | 响应表结构；16 分拆分；无编造条款；AC-61 设备/真实性 |
| D-015 14 项 ↔ 15 模块覆盖矩阵 | §2.1“需求覆盖判定”列、§8.22、§13.9 AC-59 | 7 覆盖/7 部分覆盖/0 未覆盖；未写成“已实现” |
| D-016 未纳入演示范围清单（NIS-01～08） | §2.3、§8.22 | 8 行逐项处理；默认无路由/入口/种子 |
| D-017 合规硬约束与量化指标 | §0.4 Q-14～Q-18、§3.1、§3.2、§6.3、§6.4、§6.5、§7.3.11、§7.4.7～7.4.9、§8.18～8.21、§12.4、§13.9、§14.6、§14.8 | 目标值/实测值分离；未取得项 pending；证据状态规则 |
| D-018 保留 v1.1 场景/AC/裁决，不删不改，不声称已验证 | 全文；§13 保留 AC-01～AC-58 并新增 AC-59～68；§18 变更记录 | AC 68 项无缺号；9 场景保留；D-001～D-018 原文未动 |

### 17.3 未执行事项（不得视为已完成）

- 未安装依赖、未构建、未启动服务、未运行测试。
- 未执行 §7.4.4 的 AC-32 九行矩阵；表中均为**待执行断言**，不是测试结果。
- 未创建页面、未生成素材、未建立数据库、未执行种子。
- 未执行 ffprobe、字幕扫描、TLS 扫描、SSO/教务联调；未生成 40 块展板/8 分钟微课/对标报告实物。
- 未进行性能测量、兼容性测试、现场彩排或验收。
- 未推送代码、未创建 PR、未合并主分支。
- 未获得产品对 Q-02～Q-12、Q-13～Q-19 的逐项书面确认；D-019 只授权按 AI 建议执行，不等于产品确认。

### 17.4 设计完整性判断

本文已覆盖任务要求的：受影响模块（§2/§3.6）、主流程（§8.1～8.23）、关键异常（§11，E-01～E-30）、接口与数据契约（§6/§7）、验证映射（§13，AC-01～AC-68）、用户旅程（§8/§14.7）、页面状态（§9，含后台合规页）、权限（§10）、迁移/兼容/发布切换与恢复路径（§14）。本轮 REV-01～REV-03 已在文档范围内修复，N-01～N-07 已逐条回应，**待独立复评确认**；未发现新的设计阻断。遗留待确认：Q-02～Q-12、Q-13～Q-19（产品书面确认；按 D-019 先执行 AI 建议）、DQ-01～DQ-17（设计评审）。这些不阻断开发启动，但必须在对应功能实现前确认或按可回退口径执行；Q-13/Q-17/Q-19 属投标有效性高风险项，建议优先书面确认。

---

## 18. 变更记录

| 版本 | 日期 | 变更 | 来源 |
|---|---|---|---|
| v1.0 | 2026-12-09 | 设计首版：架构与选型、15 模块路由、设计系统、数据模型与种子、接口契约、17 条关键流程、页面状态、权限矩阵、异常降级、NFR、AC-01～AC-58 验证映射、发布/回滚与 25 分钟脚本 | 产品-方案设计节点 |
| v1.1 | 2026-12-09 | 按 requirement v1.2 与 D-012～D-018 修订：Q-01 落定为 14 项现场演示 + 学情看板 1 项非演示（15 模块）；新增 ★12/▲19/一般 9 分/●14 项 16 分与演示真实性承接；新增 14↔15 覆盖判定、NIS-01～08 未纳入清单、CMP-01～06 合规横切层、DATA-26～33 指标（40 展板/4 路径、8 分钟微课、5 门对标、1080p/25fps/H.264/AAC、字幕 ≤14 字/行、培训售后）；新增 F-18～F-22、E-21～E-28、I-19～I-28、AC-59～AC-68 验证映射、发布/迁移/恢复与 §14.8 交付证据；保留 v1.0 全部场景、AC-01～AC-58 与 D-001～D-011 口径，未声称已验证/已实现 | 产品-方案设计节点（依据 decisions.md D-012～D-018；本轮 feedback 为空） |
| v1.2 | 2026-12-09 | 按 `review.md` 第 1 轮 REV-01～REV-03、N-01～N-07 返工：重复率改为精确整数判定并新增 `REPEAT_RATE_UNREACHABLE`/`PAPER_BANK_INSUFFICIENT` 双错误码与 AC-32 九行矩阵；统一差异题 `diff=n-k`、`symmetricDiff=2(n-k)` 并同步实体/API/页面/断言；合规证据 CMP-02 改 pending/null、资产规格 `specValid=false`/实测与目标分离；补 AC-65 条件项、TP-005 选学可观察、`requiredAvgScore=0`、空分母 `EMPTY_SOURCE`、OCR 口径、Q-10 待确认标注；新增 I-29/I-30、E-29/E-30；D-019/D-020 原文照录；未执行构建/ffprobe/TLS/演示 | 产品-方案设计节点（依据 D-019/D-020） |

---

**文档结束。**
