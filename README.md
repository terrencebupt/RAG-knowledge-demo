# AIS 知识管理网站 · 本地 Demo

参考 TorchV AIS 页面开发的全站知识管理本地演示项目，覆盖知识库、文档版本、加工流程、智能体、知识治理、运营分析和管理中心。采用 Vue 3、TypeScript、Vite 和 IndexedDB，支持跨页操作、角色切换与离线演示。

## 从 GitHub 开始

需要 Node.js 24.x 和 npm 11。首次安装依赖需要网络。

```sh
git clone https://github.com/terrencebupt/ais-knowledge-demo.git
cd ais-knowledge-demo
npm ci
npm run dev
```

打开终端显示的本机地址，通常为 http://127.0.0.1:5173/home 。开发服务默认绑定本机回环地址。构建并预览生产版本可执行以下命令。

```sh
npm run build
npm run preview
```

生产预览默认使用 http://127.0.0.1:4173/home 。需要换端口时执行 `AIS_PREVIEW_PORT=4175 npm run preview`。

## 使用与演示范围

- 默认以「甲 · 维护者」体验，右上角可切换演示身份。业务数据保存在当前浏览器的 IndexedDB 中，刷新和重启服务会保留数据，不同端口独立保存。
- 从知识库体验文档导入、版本、审批与检索，从知识加工体验流程配置和样例调试，再查看智能体、治理、运营分析和管理中心。[完整演示路线](docs/05-演示说明.md)提供步骤。
- 在演示工作区确认「复位」会清除当前浏览器中本项目各演示身份的修改。
- 解析、模型回答、HTTP、SQL、对象存储、通知及调度使用本地样例。项目无需填写 API Key，不依赖原参考站在线服务。部分新增动作参数为演示设计，详细差异见[知识加工对照](docs/04Z-知识加工对照与补足.md)。

## 下载离线包

[GitHub Releases](https://github.com/terrencebupt/ais-knowledge-demo/releases)提供 Apple Silicon Mac 离线包及 SHA-256 校验文件。解压后双击「启动.command」，使用已安装的 Chrome 打开本机地址。包自带 Node，无需安装依赖。其他平台可从源码运行，尚未提供对应的独立运行时包。

`release/` 不纳入源码版本控制。克隆仓库后不会包含历史 ZIP、运行时缓存、`dist/` 和 `node_modules/`。自行制包的方法见下文「测试与制包」，需要先准备指定版本的 Node 运行时。

## 工程与文档

| 路径 | 内容 |
| --- | --- |
| `src/` | 页面、业务服务、本地存储与领域规则 |
| `public/` | 离线静态资源和虚构 PDF 样例 |
| `tests/` | 单元测试、浏览器流程和跨模块回归 |
| `docs/` | 页面调研、PRD、技术方案、验收和演示手册 |
| `scripts/` | 预览、离线制包、交付检查与可选 Obsidian 同步 |

先读[演示手册](docs/05-演示说明.md)、[技术方案](docs/03-技术方案文档.md)和[全站验收记录](docs/04-验收记录.md)。Obsidian 同步为可选操作，目标目录通过 `python3 scripts/sync_obsidian.py --target /你的知识库目录` 指定。

```sh
npm run typecheck
npm run lint
npm run test:unit
npm run build
# 本机安装 Chrome 后，验证流程设计
npm run test:flow
```

FLOW-R1 基线通过 185 项单元测试、286 项全站浏览器测试和 8 项独立包验证。随后 FLOW-R1.1 更新通知产品图标，流程设计专项 23 项通过。历史报告对应各自源码版本，后续修改应重新运行相关检查。

本项目用于参考界面的本地演示，与 TorchV、AIS 及通知产品厂商没有官方关联。产品名称、标识及相关第三方素材归各自权利人所有。当前未授予开源许可，公开分发或商用前需另行确认源码和素材的授权。

以下保留各阶段的实施记录，历史包名对应当时的交付版本。

## 当前阶段 · FLOW-R1 知识加工配置补足

[对照与验收](docs/04Z-知识加工对照与补足.md) · [动作目录](docs/reference/flow-r1/catalog.png) · [审核配置](docs/reference/flow-r1/clean.png) · [演示手册](docs/05-演示说明.md)

解压 `release/AIS-FLOW-R1-macOS-arm64.zip`，双击「启动.command」，从[知识加工](http://127.0.0.1:4173/flow)打开「资料入库」。选第 3–7 个节点查看配置，点连线加号浏览五类动作。附带此前的知识库补足。检查压缩包可在仓库根目录执行 `shasum -a 256 -c release/FLOW-R1-SHA256.txt`。

旧包运行中可在新包目录执行 `AIS_PREVIEW_PORT=4175 ./启动.command`，打开[新版画布](http://127.0.0.1:4175/flow/add/P)。新版使用独立浏览器存储。外部服务使用离线样例。

## KB-R1 知识库细节与功能补足

[原站对照和验收结果](docs/04Y-知识库对照与补足.md) · [接口文档预览](docs/reference/kb-r1/api.png) · [调试预览](docs/reference/kb-r1/debug.png) · [演示手册](docs/05-演示说明.md)

新版源码 `fb489c6`。在 Apple Silicon Mac 解压 `release/AIS-KB-R1-macOS-arm64.zip` 并双击「启动.command」。使用甲进入[知识库列表](http://127.0.0.1:4173/knowledge)，打开差旅制度库的 [API 接口](http://127.0.0.1:4173/knowledge/A/open-api)或[知识调试](http://127.0.0.1:4173/knowledge/A/debug)。接口说明使用虚构地址，调试仅查询本地已生效的授权资料。

保留旧版同时演示时，在新版解压目录执行 `AIS_PREVIEW_PORT=4174 ./启动.command`，访问[新版知识库](http://127.0.0.1:4174/knowledge)。浏览器按端口隔离存储。历史 DEV22 包与断网记录保持独立。

## M8 / DEV22 本地演示包交付验收

[演示手册](docs/05-演示说明.md) · [交付验收报告](docs/04X-DEV22最终交付验收.md) · [全站回归](docs/reference/dev22/report.json) · [物理断网复测](docs/reference/dev22/offline.json)

在 Apple Silicon Mac 上解压 `release/AIS-DEV22-macOS-arm64.zip`，双击「启动.command」，用独立 Chrome 配置访问[首页](http://127.0.0.1:4173/home)。按 Ctrl+C 停止。已安装 Chrome 即可运行，使用随包 Node。需要复现断网流程时先断开外网，再运行「断网检查.command」。[演示工作区](http://127.0.0.1:4173/demo/workspace)的复位会清除当前配置下本项目所有身份的修改。

打开 `release/DEV22-演示与验收.html` 可离线阅读十分钟演示路线、六条业务链路及 21 项断网清单。可在仓库根目录执行 `shasum -a 256 -c release/DEV22-SHA256.txt` 核对压缩包。

源码 `9f78baf`，全站自动化 462 项通过。本机物理断网完成三次启动、21 项重点复测，联网已恢复。X16 缺指定部署非空首页样例，保留默认空态。当前交付范围为本地演示，未进入全站 v1.0 签收。

## M8 / DEV21 四视口视觉比对

[验收报告与修复对照](docs/04W-DEV21四视口视觉比对.md) · [首页八组实测](docs/reference/dev21/home.json) · [跨页几何数据](docs/reference/dev21/geometry.json) · [全站回归](docs/reference/dev21/report.json)

在 Apple Silicon Mac 上解压 `release/AIS-DEV21-macOS-arm64.zip`，先停止占用 4173 的旧包，再双击新目录中的 `启动.command`。用独立 Chrome 配置以 100% 缩放打开[首页](http://127.0.0.1:4173/home)。复位会清除当前浏览器中本项目各身份的修改。

建议先在 1280 × 720 展开侧栏，打开[费用凭证清单](http://127.0.0.1:4173/knowledge/A/D02/preview)切到「对比」，再看[术语管理](http://127.0.0.1:4173/setting/termBase)的分类栏。解压 `release/AIS-DEV21-compare.zip` 后打开 `index.html`，可拖动滑块比较 DEV20 与 DEV21 本地截图。

DEV21 保留本地双版本截图，交付包及断网验收见上方 DEV22。

## M8 / DEV20 全站本地复测与问题修复

[验收报告与 DEV21 交接](docs/04U-DEV20全站验收与问题修复.md) · [逐项复测台账](docs/04V-DEV20逐项复测台账.md) · [运行明细](docs/reference/dev20/report.json)

在 Apple Silicon Mac 上解压 `release/AIS-DEV20-macOS-arm64.zip`，双击 `启动.command`，用 Chrome 打开[首页](http://127.0.0.1:4173/home)。先停止占用 4173 的旧包。建议用独立浏览器配置；[演示工作区](http://127.0.0.1:4173/demo/workspace)的复位会清除当前浏览器中本项目各身份的修改。

本版修复加工后准入、分版本审核记录、复位残留、广播与旧导出、表单保护及跨页勾选问题。复验时可打开[规则实验室](http://127.0.0.1:4173/setting/admission/rule-lab)检查缺失端点定位，或在[出差样例甲](http://127.0.0.1:4173/knowledge/A/X/preview)改名后按 Esc 检查草稿保护。六条主链路和修复前后对照见验收报告。

本轮 X16 缺指定部署的首页非空样本。后续视觉复测见上方 DEV21。

## M7 / DEV19 后台 27 项与全入口本地回归

[演示、验收与 DEV20 交接](docs/04T-DEV19管理后台与全入口回归.md) · [全站回归明细](docs/reference/dev19/report.json) · [通知管理](docs/reference/dev19/notice.png) · [跨日账单](docs/reference/dev19/bills.png)

在 Apple Silicon Mac 上解压 `release/AIS-DEV19-macOS-arm64.zip`，双击 `启动.command`，用 Chrome 打开[首页](http://127.0.0.1:4173/home)。若 4173 已占用，先在旧服务终端按 Ctrl+C。建议用独立浏览器配置，以甲从「头像 → 管理中心」进入。

1. 在[通知管理](http://127.0.0.1:4173/setting/notice)新增公告，勾选甲、业务团队和模拟末人投递失败。保存草稿、发布、重投失败人员。成功数从 1 变 2，置顶不重复投递。打开[站内信](http://127.0.0.1:4173/inbox)核对。
2. 在[元数据管理](http://127.0.0.1:4173/setting/metadata)创建「项目阶段」枚举，值填「立项，验收」。在[差旅制度库基础配置](http://127.0.0.1:4173/knowledge/A/setting)添加该字段，回目录批量设置，或在流程写入节点映射。
3. 在[财务总览](http://127.0.0.1:4173/setting/overview)核对初始 400 Token、0.15 元。[费用明细](http://127.0.0.1:4173/setting/fee)搜索「生成丙」可见跨日入账的 C3。资源包订单不计入模型消费。

设备、身份策略、三方平台、密钥和账单仅用于本地模拟，不要输入真实凭据或业务资料。M8 接续逐项验收、视觉比对和目标机断网复测。

## M7 / DEV18 系统管理九页

[演示、验收与 DEV19 交接](docs/04S-DEV18系统管理与知识准入.md) · [全站回归明细](docs/reference/dev18/report.json) · [审批中途换版](docs/reference/dev18/snapshot.png)

在 Apple Silicon Mac 上解压 `release/AIS-DEV18-macOS-arm64.zip`，双击 `启动.command`，用 Chrome 打开[首页](http://127.0.0.1:4173/home)。如端口被占用，先在旧包终端按 Ctrl+C。建议用独立浏览器配置，以甲从「头像 → 管理中心 → 系统管理」进入。

1. 在[规则实验室](http://127.0.0.1:4173/setting/admission/rule-lab)编辑「文件大小检查」，将条件改为「介于」100–200 字节。预览后向下滚动，只有 100 与 200 命中。取消后原规则不变。
2. 在[解析策略](http://127.0.0.1:4173/setting/strategy)打开首条详情，编辑后筛选「未配置」，为图片配置模拟实例。返回保存，核对新版本覆盖 9/11，原版仍为 8/11。
3. 在[知识配置](http://127.0.0.1:4173/setting/kl-space)模拟个人库占用 512 MB，将该库上限改为 0.5 GB。[工作台](http://127.0.0.1:4173/workbench)显示 100%，不能再增加占用。修改默认上限只影响新库。

模型、引擎及检索样例均在本地模拟，请勿填入真实凭据或业务资料。DEV19 接续安全审计、内容与工具、开放平台及财务中心。

## M7 / DEV17-R1 个人中心修复

[修复记录与 DEV18 交接](docs/04R-DEV17-R1专项修复报告.md) · [四项新增回归](tests/personal/repair.spec.ts)

[演示与验收](docs/04Q-DEV17个人中心与个人协作.md) · [修复后回归明细](docs/reference/dev17-r1/report.json) · [站内信](docs/reference/dev17/inbox.png) · [任务队列](docs/reference/dev17/queue.png) · [下载中心](docs/reference/dev17/downloads.png)

在 Apple Silicon Mac 上解压 `release/AIS-DEV17-R1-macOS-arm64.zip`，双击 `启动.command`，用 Chrome 打开[首页](http://127.0.0.1:4173/home)。如 4173 已被旧包使用，请先保存工作并在原终端按 Ctrl+C。建议用独立浏览器配置演示撤权和退出。

1. 点铃铛或「头像 → 通知」，打开文档归档提醒，点击报销附件清单。返回并重复阅读，未读只扣一次。要看关联待办，先用甲在[演示工具](http://127.0.0.1:4173/demo/tools)载入待办样例。
2. 从[模型消费分析](http://127.0.0.1:4173/operation/model-monitor)生成调用明细，关闭后到下载中心领取。用乙申请财务附件，丙收窄再恢复财务权限，原文件保持作废，办公附件仍可领取。
3. 在差旅制度库上传 TXT，再到头像的任务队列看批次。助手、设备、使用反馈、语言与退出登录也在头像菜单。助手、设备和改密为本地模拟，不要输入真实密码或业务资料。

业务报表生成失败后可从下载中心重试，批量下载展开「文件明细与领取」查看每项结果。升级前生成的智能体历史文件缺少引用版本，需重新导出。

## M7 / DEV16 管理后台框架与组织权限

[演示与验收](docs/04P-DEV16管理后台与组织权限.md) · [回归明细](docs/reference/dev16/report.json) · [角色编辑](docs/reference/dev16/policy.png) · [人员高级搜索](docs/reference/dev16/members.png) · [交接历史](docs/reference/dev16/transfer.png)

在 Apple Silicon Mac 上解压 `release/AIS-DEV16-macOS-arm64.zip`，双击 `启动.command`，用 Chrome 打开首页。若 4173 端口仍有旧版运行，先保存工作，在原终端按 Ctrl+C。建议用独立 Chrome 配置演示交接，避免更改日常样例的所有者。滚动后台侧栏可找到「账号权限」。

1. 在[角色管理](http://127.0.0.1:4173/setting/role)点击「乙 · 阅读者」。另开一个标签，从[演示工具](http://127.0.0.1:4173/demo/tools)选择乙，在该标签搜索“报销”。回管理页取消「财务指南」并确认保存，乙的搜索结果从 2 条降至 0。恢复范围后可重新搜索，旧下载仍作废。
2. 到[组织管理](http://127.0.0.1:4173/setting/institution)点「导入」，查看缺父级提示，再载入两级组织并确认。进入[团队管理](http://127.0.0.1:4173/setting/team)，用批量创建清单把初始团队补至 13 个，核对两页分别 12 和 1 个团队。
3. 在乙的角色页勾选知识库和智能体两行的「接收交接」，再到[人员管理](http://127.0.0.1:4173/setting/member)点「员工交接」。选择差旅制度库 A 和材料核对 T，模拟 A 失败。首轮只交接 T，重试后可查三条历史。

本批实现六组后台导航和账号权限四页。系统管理九页见 DEV18，其余 14 个一级入口的业务功能归 DEV19。新增人员参与组织和协作配置，登录仍使用七个预置身份。导入只使用本地虚构清单。

## M6 / DEV15 知识资产与模型消费分析

[演示与验收](docs/04O-DEV15知识资产与模型消费分析.md) · [回归明细](docs/reference/dev15/report.json) · [资产页](docs/reference/dev15/assets.png) · [消费页](docs/reference/dev15/monitor.png) · [调用明细](docs/reference/dev15/calls.png)

在 Apple Silicon Mac 上解压 `release/AIS-DEV15-macOS-arm64.zip`，双击 `启动.command`，用 Chrome 以甲体验。若 4173 端口仍有旧版运行，先保存工作，在原终端按 Ctrl+C 停止旧版。相同地址和浏览器会保留旧数据，用全新 Chrome 配置可从初始样例开始。

1. 打开[知识资产分析](http://127.0.0.1:4173/operation/knowledge-assets)查看本地记录。切到[统计样例](http://127.0.0.1:4173/operation/knowledge-assets?group=统计样例)，核对 4 个库、4 篇文档、2 篇活跃、引用率 50%。先选「查看人数」「本周」，看甲 3 次、乙 1 次，再点「出差样例甲」，正文加载后返回，甲增加一次查看。
2. 打开[模型消费分析](http://127.0.0.1:4173/operation/model-monitor)。初始样例共 400 Token、4 次调用，平均 300 ms，失败 1 次。点应用排行查看明细，或从[问答明细](http://127.0.0.1:4173/operation/history?sample=统计样例)打开 Q1，展开模型调用并点「核对模型调用明细」，只看 M1 的 3 条记录。
3. 依照[联测步骤](docs/04O-DEV15知识资产与模型消费分析.md)发布 X 的第二版、复检并重算。文档总数保持 4，调用增加到 5。切换「分页样例」可以导出全部 26 条明细。

模型用量和金额来自独立演示样例。当前本地问答没有外部模型调用，「本地记录」中的消费明细为空。

## M6 / DEV14 反馈分析与问答明细

[验收报告](docs/04N-DEV14反馈分析与问答明细.md) · [测试明细](docs/reference/dev14/report.json) · [反馈分析](docs/reference/dev14/analysis.png) · [处理轨迹](docs/reference/dev14/detail.png) · [问答追溯](docs/reference/dev14/live.png)

在 Apple Silicon Mac 上解压 `release/AIS-DEV14-macOS-arm64.zip`，双击 `启动.command`，用 Chrome 进入下列页面。若旧版占用 4173 端口，请先保存操作并在原终端按 Ctrl+C。使用原浏览器和地址可以继续查看已保存的对话。

1. 用甲打开[反馈分析样例](http://127.0.0.1:4173/operation/feedback-analysis?sample=统计样例)。核对 4 次正式问答、3 条反馈、满意度 33.33%。选「知识缺失」和「缺失或不完整」，两类共同关联 1 条反馈。点击住宿问题，核对反馈 F2。
2. 在反馈详情点「查看原问答」，检查 S1 第 2 轮，后退回到 F2。领取后再打开详情，选择原因、填写说明并确认完成。回到分析页，未解决占比从 50% 降至 0%，满意度保持 33.33%。
3. 从[反馈明细](http://127.0.0.1:4173/operation/feedback)或[问答明细](http://127.0.0.1:4173/operation/history)进入时默认查看本地记录。可在右上角切换样例，或在[差旅助手](http://127.0.0.1:4173/agent/G/chat)自行提问和评价，再看三页联动。选择「分页样例」可验证跨页导出。

优化建议采用本地模板。处理样例单独保存，不写入正式问答或单库统计。资产和模型消费页见上方 DEV15。

## M6 / DEV13 知识治理与单库分析

[交付与验收](docs/04M-DEV13知识治理与单库分析.md) · [测试明细](docs/reference/dev13/report.json) · [全局看板](docs/reference/dev13/health.png) · [两级审批](docs/reference/dev13/admission.png) · [质检历史](docs/reference/dev13/inspection.png)

解压 `release/AIS-DEV13-macOS-arm64.zip`，在 Apple Silicon Mac 双击 `启动.command`，用 Chrome 打开下面的页面。若旧包仍在运行，请先保存手稿并在原终端按 Ctrl+C。使用同一浏览器和地址可保留本地数据。

1. 以甲打开[知识健康分析](http://127.0.0.1:4173/knowledge-health/analytics)。默认显示可见库。切换「评分组」，初始应见 4 个库、53.3 分、健康库占比 33.33% 和 2 个待处理问题。A、B 随本地操作更新。C、D 为展示零分与未评分的独立样例。
2. 从[差旅制度库的问题列表](http://127.0.0.1:4173/knowledge/A/health/issues)打开「检索可用性」，填说明后提交处理，复检并验收通过。回到[健康总览](http://127.0.0.1:4173/knowledge/A/health)，按原权重重算，核对 72.0 → 82.0。到[质检计划](http://127.0.0.1:4173/knowledge/A/health/inspection)可新建手动或周期抽检。
3. 在[知识准入](http://127.0.0.1:4173/knowledge/A/health/admission)启用「标准复核」，依次添加甲和丙，保存后到[库目录](http://127.0.0.1:4173/knowledge/A/0/folder)上传新文件。甲通过首节点，再从[演示工具](http://127.0.0.1:4173/demo/tools)切换丙，选择「待我审批」完成第二节点。可在版本描述中写「禁止入库」验证自动驳回。
4. 切回甲，在[知识分析](http://127.0.0.1:4173/knowledge/A/analysis/visits)核对[正式问答](http://127.0.0.1:4173/agent/G/chat)命中。没有记录时可选「分析样例」并查询。选择「21 条命中样例」可核对跨页导出。生成后点击「领取文件」下载 Excel。

版本准入、质检和健康评分使用本地规则及虚构数据。全站问答与反馈对账见上方 DEV14。

## M5 / DEV12-R1 本地复验通过

[修复与复验](docs/04L-DEV12-R1专项修复报告.md) · [原交付报告](docs/04K-DEV12专项交付报告.md) · [DEV12-R1 测试明细](docs/reference/dev12-r1/report.json) · [补料结果](docs/reference/dev12/result.png) · [改写对照](docs/reference/dev12/diff.png) · [工作台入口](docs/reference/dev12/board.png)

解压 `release/AIS-DEV12-R1-macOS-arm64.zip`，在 Apple Silicon Mac 双击 `启动.command`，用 Chrome 打开下列地址。开发服务器对应端口为 5173。使用同一浏览器与地址保存本地数据。

1. 用甲进入[任务编辑](http://127.0.0.1:4173/demo/apps/T/edit)和[写作编辑](http://127.0.0.1:4173/demo/apps/W/edit)。初始两项均为草稿。分别填写说明并保存，检查专属配置，在知识配置勾选差旅制度库并保存，成员管理添加乙为使用者并保存，在发布渠道确认发布。也可从[应用列表](http://127.0.0.1:4173/agent)新建。
2. 在[演示工具](http://127.0.0.1:4173/demo/tools)切换乙。进入[材料核对](http://127.0.0.1:4173/demo/apps/T/use)，选「出差样例甲」并提交。提示缺清单时点「使用附件样例 M」，勾选模拟第二步失败，确认修改后原样重试。核对引用后把清单改为「费用凭证、行程单」，对照前后结果。
3. 进入[内部提醒](http://127.0.0.1:4173/demo/apps/W/use)，选相同素材，确认大纲并生成初稿。手改首段并保存，默认压缩末段，先拒绝再生成采纳。核对原文，定稿后再次编辑，可从历史修订恢复。
4. 在[差旅助手](http://127.0.0.1:4173/agent/G/chat)先说「我只交了行程单，归档要交什么？」，再说「更正，我已经提交了行程单和费用凭证。」，最后问「那缺哪一项？」。两项顺序互换结果相同。到[工作台](http://127.0.0.1:4173/workbench)配置并发布「热门应用」可从同一组件进入三类应用。

切换到 R1 前先保存手稿、停止旧服务，再从新包启动并刷新页面。同一浏览器与地址保留已保存的任务和稿件。修改材料时先提交或放弃修改，再转换结果格式。另一标签更新同一任务时，可对照清单后重新提交。定稿或恢复期间稿件有更新，原确认框会关闭，请审阅新稿再操作。

专用流程为本地方案，以虚构样例进行规则核对和文稿改写。任务和稿件不会外发、审批或自动入库。

## DEV11-R1 智能体专项修复与复核

[专项报告](docs/04J-DEV11-R1专项修复报告.md) · [回归结果](docs/reference/dev11-r1/report.json) · [失败重试](docs/reference/dev11-r1/failure.png) · [一轮窗口](docs/reference/dev11-r1/window.png)

本次源码 `38c44e9`，Apple Silicon 包为 `release/AIS-DEV11-R1-macOS-arm64.zip`。单轮资料读取失败不会回滚同批任务。问「只交行程单就够了吗？」仍会得到规则和引用，接着问「那缺哪一项？」会要求补充已提交材料。若把多轮轮次改为 1 并发布，正常未命中也占这一轮。以上为 R1 当时的验证范围。

打开[智能体](http://127.0.0.1:5173/agent)，点击「差旅助手」。使用 Apple Silicon 独立包时解压后双击 `启动.command`，打开 [4173 端口的智能体](http://127.0.0.1:4173/agent)。

1. 输入「我只交了行程单，归档要交什么？」并发送。打开引用核对 v1 第 12 页，后退再问「那缺哪一项？」。接着问「火星分部的住宿上限是多少？」检查未命中时没有金额或引用。开场问题只填入输入框。
2. 给一条正式回答点赞或点踩。用甲从应用卡片右上角进入编辑，在「反馈历史」查看原回答、领取和处理。可从「聊天历史」按问题、用户名或日期查询本应用的正式问答。
3. 用「知识配置」绑定新库，保存后在「对话调试」试问。「发布配置」可选择纳入的修改，确认保存后再确认发布。站内发布和 SDK 开关独立。要复现 J02，可先按下方 DEV10 步骤发布一份三片的 PDF，然后仅绑定这个新库并提问。
4. 在[演示身份](http://127.0.0.1:5173/demo/tools)中切换乙和丁。乙可读原文，丁只能看到归档材料摘要。应用使用权和资料权限分别校验。

问答使用随包样例、已生效的文档与本地匹配规则。SDK 仅提供站内模拟链接。任务和写作操作见上方 DEV12。全站运营对账、下载中心和最终断网验收按后续阶段执行。

[列表](docs/reference/dev11/list.png) · [编辑](docs/reference/dev11/editor.png) · [调试](docs/reference/dev11/debug.png) · [加工稿引用](docs/reference/dev11/handoff.png) · [反馈](docs/reference/dev11/feedback.png) · [阶段验收](docs/04E-智能体验收.md)

## DEV10 知识加工执行与运行管理

从[知识加工](http://127.0.0.1:5173/flow)的「资料入库」卡片点「触发样例」。**默认自动执行，确认接收后会按发布版向本地演示库写入。** 只想查看结果时可用下方画布调试。

### 验证一次失败和恢复

1. 新建一个[通用知识库](http://127.0.0.1:5173/knowledge/create)，上传「12 页 PDF」。取一个唯一的文档名称，选择「知识加工流程 → 资料入库 · p3」和「处理场景 → 首次解析失败」，确认导入。
2. 等到「处理失败」，点「加工记录」。原件已保存，搜索还找不到文档。在右侧抽屉点「重试 → 确认重试」，检查新旧运行的关联、原发布版和 v1 回执。处理完成后点「查看文档」，核对第 12 页和全局搜索。重复点击不会多建版本。
3. 另从流程卡片选择样例 X，运行场景选「回执超时 · 已接收」。在[运行日志](http://127.0.0.1:5173/knowledge-production/processing/runs)打开最新一条详情。第一次「核对回执」仍未知，第二次补回执。测试其他新建场景时请使用空目标或重新发布不同标题，已存在的同名资料会挡住新建。
4. 头像下「任务队列」可以回查运行。画布右上角「流程成员」按个人或团队分配能力。执行还要核对算子与目标库权限。

[日志筛选](docs/reference/dev10/logs.png) · [失败定位](docs/reference/dev10/failure.png) · [关联重试](docs/reference/dev10/retry.png) · [回执核对](docs/reference/dev10/verify.png) · [流程成员](docs/reference/dev10/members.png) · [本批验收与限制](docs/04D-知识加工验收.md) · [回归记录](docs/reference/dev10/report.json)

浏览器在前台时推进本地队列，关闭所有标签后暂停，再打开同一浏览器和端口继续。开发端口 5173 与离线端口 4173 分开保存数据。加工成功表示流程完成，文档准入、发布和可检索状态单独核对。未启用库内策略时仍可模拟单节点复核。启用标准复核后按库内配置逐级审批。

## DEV09 知识加工流程设计

从[知识加工](http://127.0.0.1:5173/flow)开始，默认身份甲可管理和发布。建议先试调试，再决定是否向本地知识库交付。

### 三分钟体验

1. 打开[资料入库画布](http://127.0.0.1:5173/flow/add/P)。预置流程 P 正在使用 p3，画布上是另存的长草稿。点「检查单」可定位三个待修复项。第 7 项选「通用文本模型」，第 8、13 项都选「继续处理」。小地图可以直接跳到末端。
2. 点「调试 → 开始调试」。选择第 5 项核对三片范围，再查看第 12 项的目标和末片。调试仅预览。修改切片长度后，旧结果会提示配置已变化。点「保存」仍保留 p3 的使用状态。
3. 点击「发布」核对差异和目标。确认后返回列表，后续触发使用 p4，已接收的任务保留 p3。历史版本可恢复到编辑区，需要重新发布才能替换启用版本。也可从[创建流程](http://127.0.0.1:5173/flow/add/new)开始，首次发布后手动启用。
4. 在列表点「触发样例 → 手动确认 → 选择样例 X → 确认接收」。到[运行日志](http://127.0.0.1:5173/knowledge-production/processing/runs)点「交付样例」。**确认交付会写入当前浏览器里的演示库。** 初始目标是差旅制度库根目录的「出差样例甲 · 加工稿」。同名时会停止，可另改标题或指定文档和基准版本。
5. 打开[算子配置](http://127.0.0.1:5173/flow/operator)，查看使用权限及影响范围。停用算子后已有节点保留参数，检查单会提示不可用。乙可从[只读入口](http://127.0.0.1:5173/flow/view/P)查看发布版，丙可以编辑 P 和调试。

[流程列表](docs/reference/dev09/list.png) · [编排画布](docs/reference/dev09/canvas.png) · [条件分支](docs/reference/dev09/branch.png) · [调试结果](docs/reference/dev09/debug.png) · [阶段验收](docs/04D-知识加工验收.md) · [回归证据](docs/reference/dev09/report.json)

文件入口只接收随包的 PDF 样例 X，附 1,100 个预编号演示 Token。模型、事件、定时和通知使用本地模拟。定时由用户选择模拟时刻，未创建系统定时任务。手动确认模式用于复测历史交付用例。原技术验证画布保留在 [M2 验证台](http://127.0.0.1:5173/demo/flow)。

### DEV08 知识库高级功能

默认使用甲的本地演示身份。下列操作均使用虚构数据，数据保存在当前浏览器。若某组数据已演示过，可用新的浏览器配置体验初始场景。

1. 从[差旅制度库主页](http://127.0.0.1:5173/knowledge/A/home)点「新建 → 模板创建文档」，搜索「项目周报」，使用模板、改标题、保存草稿并刷新。补充正文后提交处理。在线 Excel 只编辑文本单元格，成功发布后可以下载工作簿。
2. 打开[月度经营指标](http://127.0.0.1:5173/knowledge/S/T1/preview)，点「导入数据」，选择本地样例，预览并导入两行。把第三行的「待核对」改成 4333，重试并完成。此时工作稿有 45 行，发布版有 42 行。发布后在[结构表调试](http://127.0.0.1:5173/knowledge/S/debug)查 DR-45，点击命中项可定位到第 5 页。
3. 在[库列表](http://127.0.0.1:5173/knowledge)选择「已归档知识库」，恢复「业务数据直连」，进入[数据模型](http://127.0.0.1:5173/knowledge/R/db-home)。选择「财务样例库」，测试并保存，建模时只选单据编号。调试查 BX-001，确认结果中没有部门和金额。
4. 在[全部文档](http://127.0.0.1:5173/knowledge/A/0/folder)勾选「出差样例甲」「费用凭证清单」「如何申请出差？」，点「批量操作 → 下载原文件」，模拟一项失败后仅重试失败项。浏览器可能询问是否允许多文件下载。
5. 从左下角「知识库设置」进入[解析配置](http://127.0.0.1:5173/knowledge/A/analyze)或[地图索引](http://127.0.0.1:5173/knowledge/A/map-index)。选择「失败或缺失」，可跨页处理三项异常。索引进度与文档处理彼此独立。

[新建菜单](docs/reference/dev08/create.png) · [模板库](docs/reference/dev08/templates.png) · [映射与修复](docs/reference/dev08/mapping.png) · [验收与限制](docs/04C-知识库管理验收.md) · [回归报告](docs/reference/dev08/report.json)

网页只匹配界面给出的本地快照。直连、模型和 [API 接口](http://127.0.0.1:5173/knowledge/A/open-api)使用隔离样例，未连接外部服务。正式下载中心和治理联动留在后续阶段。

### DEV07 工作台

打开[工作台](http://127.0.0.1:5173/workbench)。默认身份甲有个人知识库，初始关注「财务指南」，可见 6 篇最近访问的资料和 49 条动态。演示数据保存在当前浏览器，仅使用虚构资料。

1. 在[配置工作台](http://127.0.0.1:5173/workbench/edit)添加「我的收藏」，点「发布」核对影响范围，再确认。刷新后可继续使用新布局。仅修改组件标题时，最近访问与动态各保留 5 条的主屏上限。
2. 从最近访问打开[报销附件清单](http://127.0.0.1:5173/knowledge/finance/D02/preview)，分别点铃铛和星标，返回查看文档关注与收藏。关注区点「全部」默认进入知识库列表，文档项在专属侧栏。取消一项不会改变另一项。
3. 打开[演示工具](http://127.0.0.1:5173/demo/tools)，用甲载入待办样例后点「查看工作台」。四个任务中有两项待甲处理。任务详情只读，查看关联文档不会完成任务。另可模拟容量或动态加载失败，验证单独重试。
4. 在动态全部页翻至第 2 页打开首条 PDF，后退回第 1 页。再选 2026 年 12 月整月，点击搜索并重复操作，后退应保留第 2 页。快捷日期按当前北京时间计算，样例事件固定在 2026 年 11 月底至 12 月中旬。
5. 从个人库上传一份文件，回工作台核对容量。另开一个标签页同时编辑同一身份的布局，先后发布两份更改可验证冲突保护。

[主屏](docs/reference/dev07/workbench.png) · [配置画布](docs/reference/dev07/editor.png) · [待办详情](docs/reference/dev07/task.png) · [工作台验收](docs/04B-工作台验收.md)

热门应用使用已有本地助手样例，正式应用、任务处理和消息联动在后续阶段接入。

### DEV06 文档导入与版本管理

在[差旅制度库目录](http://127.0.0.1:5173/knowledge/A/0/folder)或新建通用库试用。仅使用虚构资料。

1. 选择「上传文件」和「12 页 PDF」。在预览里选择第 10 页，检查不能再往后翻。将处理场景设为「首次解析失败」，确认导入。首次失败时原件已保存，搜索没有命中。
2. 在目录或左下角头像的「任务队列」点击「重试」。处理完成后打开文档，选择第 12 页，再点「对比」。新库此时仅占用 2 MB。
3. 打开「历史版本」→「更新文件」，选择「修订版 PDF」并填写版本描述。可开启模拟复核或首次发布失败。另一个有阅读权的标签在发布前仍显示旧版。
4. 打开[知识切片](http://127.0.0.1:5173/knowledge/A/X/chunk)试选连续两片合并，在修订稿中核对后发布。打开[知识调试](http://127.0.0.1:5173/knowledge/A/debug)点击样例问题，检索后按证据定位。可从目录「新建 QA 对」验证相似问题检索。

[导入预览](docs/reference/dev06/import.png) · [原件与 Markdown](docs/reference/dev06/published.png) · [版本抽屉](docs/reference/dev06/versions.png) · [知识切片](docs/reference/dev06/chunks.png) · [专项验收](docs/04C-知识库管理验收.md)

**DEV05**　从[知识库列表](http://127.0.0.1:5173/knowledge)进入，默认身份甲可建库。全局搜索可查有权阅读的知识库样例，首页四篇文章保留原地址。原始文章所在的“财务指南”和“办公支持”从左侧“首页样例”进入，不计入库组的三张在用卡片。

[库列表](docs/reference/dev05/list-1512-729.png) · [创建页](docs/reference/dev05/create.png) · [库主页](docs/reference/dev05/home.png) · [根目录](docs/reference/dev05/folder.png) · [协作者选择](docs/reference/dev05/permission.png) · [阶段验收](docs/04C-知识库管理验收.md)

**DEV04 接通的四篇首页文章已在 DEV07 复用文档页。** 在首页按 ⌘K 或 Ctrl+K，搜索“报销”，按 ↓ 选择第二条。回车在当前标签打开，⌘ + 回车或 Ctrl + 回车在新标签打开。普通打开后，后退再唤起搜索会重查并定位。按 Esc 主动关闭后，再打开可以使用最近五个成功查阅的搜索词。刷新清空临时历史。

[搜索引导](docs/reference/dev04/guide.png) · [结果与选择](docs/reference/dev04/results-masked.png) · [文章预览](docs/reference/dev04/preview.png) · [首页验收](docs/04-验收记录.md)

**DEV03 已完成公共框架。** 从 `/home` 进入四组 11 项主导航，左下角头像可打开管理中心。工作台全部页、库内双栏、后台六组 27 项入口已接入。未进入开发批次的业务页使用样例列表或空态，完整业务验收跟随各工作包进行。请勿导入真实业务数据。

[首页收起截图](docs/reference/dev03/collapsed.png) · [展开截图](docs/reference/dev03/expanded.png) · [公共框架验收](docs/04A-公共框架验收.md)

### 启动

在安装 Node.js 24 和 npm 的开发机上，于仓库根目录运行以下命令。首次准备依赖需要网络或完整的 npm 缓存。

```sh
npm ci
npm run dev
```

开发地址为 [本地开发页](http://127.0.0.1:5173/home)。生产构建使用 `npm run build` 和 `npm run preview`，访问 [本地首页](http://127.0.0.1:4173/home)。开发与生产端口的浏览器数据独立。停止时在服务终端按 Ctrl+C。

已有 Apple Silicon 独立包时，双击解压目录的 `启动.command`，或在该目录执行 `./启动.command`，再打开上面的 4173 地址。运行时与静态资源均随包提供。测试运行期间不要再开启第二个 4173 实例。

### 体验知识库管理

1. 在[创建知识库](http://127.0.0.1:5173/knowledge/create)输入名称，保留默认成员可见和语义分块，提交后刷新。可在“基础配置”编辑名称、分类、简介和标签。
2. 打开[差旅制度库](http://127.0.0.1:5173/knowledge/A/home)，点“去配置”修改主页。进入[全部](http://127.0.0.1:5173/knowledge/A/0/folder)，展开“出行资料”查看子项。通过行尾更多菜单归档或删除，分别从高级筛选的“已归档”和“回收区”恢复。
3. 用第二个标签页打开[演示身份工具](http://127.0.0.1:5173/demo/tools)，选乙，打开[住宿标准](http://127.0.0.1:5173/knowledge/A/K1/preview)。甲打开同一文档的“权限”，添加乙并改为仅问答。父窗确认保存后，乙的正文撤下，搜索也不再命中。移除直接角色后恢复团队继承。
4. 在库主页确认本地样例同步，再尝试归档。回到主页结束模拟任务后可归档。整库恢复入口分别为“已归档知识库”和“回收站”。个人空库从工作台进入。

**演示边界**　库和目录数据保存在当前浏览器的 IndexedDB。同步、摘要和问答使用预设样例。预置文档采用样例容量，新上传文件按最新原件的字节数计量。带文本的 PDF 和 UTF-8 TXT 由浏览器读取，DOCX、XLSX 仅匹配配套的本地快照。任务推进、复核、切片精调和检索评分为本地模拟。关闭所有标签后暂停处理，再次打开会继续。结构表和批量 QA 导入从本地样例开始，可映射字段与修正行值。权限仅用于虚构身份演示，不适合真实资料。

### 体验公共框架

1. 打开首页，点侧栏右侧中间的竖线切换宽度。按 ⌘K 或 Ctrl+K 输入“报销”，按 ↓ 和回车打开《报销附件清单》。后退并重新打开搜索可恢复上次选中项。
2. 点击铃铛，打开一条消息，再勾选未读消息并标为已读。刷新验证红点与列表同步。
3. 点头像进入管理中心，选择“角色管理”里的“甲 · 维护者”，可以检索、翻页查看演示菜单范围。返回首页后，在用户菜单中选择“修改密码”体验未保存提示。此表单只校验虚构输入。
4. 从[身份工具](http://127.0.0.1:5173/demo/tools)切换到乙或丙，点左上角标识返回首页。乙能阅读授权文章，丙可管理授权。头像中的帮助与支持也可进入演示工具。

### DEV02 验证台

[验证台](http://127.0.0.1:5173/demo/workspace)保留以下四条技术验证路径。使用独立包时将地址端口改为 4173。

1. **入库**　用甲先试中止写入与配额不足，再接收原件。首次解析固定失败。领取重试任务后 15 秒内点“交付并丢失响应”，再查询回执。可看到 2 次运行、3 个切片、1 份回执。租约超时可重新领取。
2. **阅读**　切换导入预览与完整阅读，点击引用定位第 12 页，再切换 v2 比对修订内容。
3. **编排**　缩放、拖动画布，点击小地图，删除第 4 项后检查第 9 项引用，撤销后再试循环与跨分支引用。画布是临时草稿。
4. **权限**　乙搜索“报销”，按方向键选择，组合回车打开新标签。另开标签选丙撤销财务权限再恢复。乙的财务文件保持作废，办公文件仍可领取。切回甲可用右上角复位本项目。

### 测试与制包

**全站回归**：在 Apple Silicon Mac 上按下文准备运行时，先执行 `npm run package:offline`。释放 4173 端口后执行 `npm run test:site && npm run test:e2e && npm run evidence`。首条命令默认使用 `release/latest.txt` 指向的包，4 个 worker 共用一个服务，结果写入 `artifacts/site/results.json`。可用 `AIS_HOME_BUNDLE` 指定解压后包含启动脚本的目录。工程验证单独复制最新包并会重启服务，不能和全站回归并行。

以下为单组复测命令：

```sh
npm run typecheck
npm run lint
npm run test:unit
npm run build
npm run test:shell
npm run test:home
npm run test:knowledge
npm run test:documents
npm run test:workbench
npm run test:advanced
npm run test:flow
npm run test:execution
npm run test:agent
npm run test:governance
npm run test:operations
npm run test:insights
npm run test:admin
npm run test:personal
npm run test:integration
```

浏览器测试使用本机 Chrome 和临时用户配置，默认单进程串行。公共框架回归和集成测试使用已构建的 dist 和宿主 Node。公共框架结果写入 `artifacts/dev03`，首页与全局搜索专项结果写入 `artifacts/dev04`，知识库截图、测量与浏览器结果写入 `artifacts/dev05`，文档专项结果写入 `artifacts/dev06`，工作台专项写入 `artifacts/dev07`，知识库高级功能专项写入 `artifacts/dev08`，流程设计专项写入 `artifacts/dev09`，执行管理专项写入 `artifacts/dev10`，智能体截图写入 `artifacts/dev11`，R1 恢复证据与四视口截图写入 `artifacts/dev11-r1`，智能体测试结果与新增截图写入 `artifacts/dev12`，治理专项写入 `artifacts/dev13`。完整离线验证还需在 Apple Silicon Mac 上执行以下命令。若已备好运行时压缩包可跳过下载。

```sh
mkdir -p tmp
curl -fL -C - https://nodejs.org/dist/v24.21.0/node-v24.21.0-darwin-arm64.tar.xz -o tmp/node-v24.21.0-darwin-arm64.tar.xz
npm run package:offline
npm run test:e2e
npm run evidence
```

脚本核对预置的运行时 SHA-256。`release/latest.txt` 指向最新独立包。完整测试先将包复制到临时目录并核对文件清单，测试结果在 `artifacts/dev02`。如仅需本机 Node 回归可运行 `AIS_HOST_NODE=1 npm run test:e2e`，该模式不作为独立包验收证据。测试会操作临时副本中的 Worker 文件，不触碰原包。当前锁定的 ESLint 9 和 lucide-vue-next 有弃用提示，升级检查工具和图标包时需重跑构建与界面回归。

要用独立包复测首页、知识库、工作台、知识加工、智能体与知识治理，在项目根目录执行以下命令。也可将 `AIS_HOME_BUNDLE` 指向已解压、含启动脚本的目录。其中首页专项会多执行一项 A10 双轮复位测试。测试前请关闭已有的 4173 实例。

```sh
AIS_HOME_BUNDLE="$(cat release/latest.txt)" npm run test:home
AIS_HOME_BUNDLE="$(cat release/latest.txt)" npm run test:knowledge
AIS_HOME_BUNDLE="$(cat release/latest.txt)" npm run test:documents
AIS_HOME_BUNDLE="$(cat release/latest.txt)" npm run test:workbench
AIS_HOME_BUNDLE="$(cat release/latest.txt)" npm run test:advanced
AIS_HOME_BUNDLE="$(cat release/latest.txt)" npm run test:flow
AIS_HOME_BUNDLE="$(cat release/latest.txt)" npm run test:execution
AIS_HOME_BUNDLE="$(cat release/latest.txt)" npm run test:agent
AIS_HOME_BUNDLE="$(cat release/latest.txt)" npm run test:governance
AIS_HOME_BUNDLE="$(cat release/latest.txt)" npm run test:operations
AIS_HOME_BUNDLE="$(cat release/latest.txt)" npm run test:insights
AIS_HOME_BUNDLE="$(cat release/latest.txt)" npm run test:admin
AIS_HOME_BUNDLE="$(cat release/latest.txt)" npm run test:personal
```

正文与 PDF 样本均为本地虚构文件。演示身份只模拟应用内可见范围，不能用于保护真实资料。只有重新制作样本才需要 Python、ReportLab 和支持中文的本地字体，见 [生成脚本](scripts/fixture.py)。

- [03 技术方案文档](docs/03-技术方案文档.md)定义 Vue 3 单页应用、路由与布局、本地数据服务、权限、模拟任务和离线交付。
- [04I M2 技术验证记录](docs/04I-M2技术验证记录.md)记录 8 项验证通过结果和 X01–X16 的业务回归方法。完整证据见[独立包记录](docs/reference/dev02/report.json)。

## 需求基线与估算

**2026-12-16 · v0.10 需求基线候选。** 技术设计以此为依据。M2–M8 原估 72–115 人日。DEV21–22 原估合计 3–5 人日，另留 2–4 人日补查原站证据；未签收分支和新增返工另计。

- [02H 审查结论](docs/02H-全站审查与需求基线.md)按 15 个入口核对范围，记录规则修订和 8 组待核事项。
- [02I 数据与状态](docs/02I-全站数据与状态约定.md)统一六条演示链路的对象、标识、统计和恢复规则。
- [04H 跨模块补测](docs/04H-跨模块收口验收.md)包含 15 项必测边界和 1 项有待非空首页样本的条件检查。
- [00A 实施估算](docs/00A-开发优先级与工期重估.md)按 22 项任务列出优先级、前置依赖、退出检查和人日。

## 当前评审材料

| 详细需求 | 工作包 | 对照材料 | 待执行验收 |
| --- | --- | --- | --- |
| [02A 公共框架与交互规范](docs/02A-公共框架与交互规范.md) | W01 | [第四轮跨页复核](docs/01G-跨页导航与搜索复核.md) | [32 项](docs/04A-公共框架验收.md) |
| [02B 工作台](docs/02B-工作台.md) | W02 | [第五轮工作台复核](docs/01H-工作台筛选与配置复核.md) | [32 项](docs/04B-工作台验收.md) |
| [02C 知识库管理](docs/02C-知识库管理.md) | W03 | [第六轮库类型与设置](docs/01I-库类型与库内设置复核.md) | [60 项](docs/04C-知识库管理验收.md) |
| [02D 知识加工](docs/02D-知识加工.md) | W04 | [第七轮加工证据](docs/01J-知识加工证据与待核项.md) | [48 项](docs/04D-知识加工验收.md) |
| [02E 智能体](docs/02E-智能体.md) | W05 | [第八轮智能体证据](docs/01K-智能体证据与待核项.md) | [54 项](docs/04E-智能体验收.md) |
| [02F 知识治理与运营分析](docs/02F-知识治理与运营分析.md) | W06–W08 | [第九轮指标对照](docs/01L-治理与运营指标证据对照.md) | [60 项](docs/04F-知识治理与运营分析验收.md) |
| [02G 个人中心与管理中心](docs/02G-个人中心与管理中心.md) | W09、W10 | [第十轮个人与后台对照](docs/01M-个人与后台证据对照.md) | [80 项](docs/04G-个人中心与管理中心验收.md) |

七册 134 组需求合计 366 项场景，首页 A01–A10、跨模块 J01–J06 和补测 X01–X16 单列。运行 `python3 docs/reference/verify_baseline.py` [检查需求、技术路由、验收映射和估算](docs/reference/verify_baseline.py)。可在仓库根目录运行 `python3 docs/reference/verify_02f.py` [复算运营指标](docs/reference/verify_02f.py)，运行 `python3 docs/reference/verify_02g.py` [核对菜单、权限与计费样例](docs/reference/verify_02g.py)。以上检查均使用本地文档和[虚构样本](docs/reference/02f-samples.json)，不执行页面操作。

## 项目状态

已建立本地 Git 仓库，主分支 main。M1 已完成本轮文档审查，M0 证据补查仍在进行。已走查 11 个主入口和 27 个后台入口。

- [全站落地计划](docs/00-项目落地计划.md) 定义工作包、演示链路、里程碑和估算。
- [页面清单与首页实测](docs/01-参考页拆解.md) 区分已验证页面和待走查入口。
- [产品需求文档](docs/02-产品需求文档.md) 收录全站需求框架和首页详细需求。
- [验收记录](docs/04-验收记录.md) 分开跟踪全站、跨模块及首页用例。

- [工作台与知识库](docs/01A-工作台与知识库.md) 记录共享预览、建库、单库分析与健康页面。
- [其他主入口和管理中心](docs/01B-全站入口与管理中心.md) 记录其余主页面及 27 项后台导航。
- [智能体与知识加工](docs/01C-智能体与知识加工.md) 记录对话应用配置、流程节点与数据引用。
- [管理中心详表](docs/01D-管理中心.md) 覆盖 27 个后台页面和角色权限。
- [文档、治理与表单下钻](docs/01E-文档操作与治理下钻.md) 对照目录操作、预览子页、运行日志及治理配置。
- [公共组件与状态](docs/01F-公共组件与状态.md) 梳理复用边界和本地测试样例。

待补样本与处理时点见 02H 第 4 节。原站智能体创建卡可直接生成记录，流程画布可能自动保存，优先使用只读记录。

## 本地开发约定

按功能提交并关联工作包及用例。只使用虚构数据，未脱敏资料放在已忽略的 docs/private/。本地环境变量使用 .env.local，共享配置示例不得含真实凭据。

## Obsidian 文档管理

用 [同步脚本](scripts/sync_obsidian.py) 将项目说明、分册、图片、验证资料和示例 PDF 单向复制到 `~/Documents/Obsidian/知识库demo`。在 Obsidian 打开“知识库demo”文件夹下的同名首页，可按模块查阅调研、需求和验收记录。

- 在仓库根目录执行 `python3 scripts/sync_obsidian.py` 更新，添加 `--check` 可只检查差异。脚本使用标准库，默认读取 Git 已跟踪文件的工作区内容。
- 修改正式文档后再同步。个人笔记可直接写在目标目录。脚本不删除旧文件，遇到已手动编辑的副本会停止并列出冲突。请保留目录中的隐藏同步记录 `.ais-docs-sync.json`。
