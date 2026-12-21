# 墨铸码字 · 移动端（inkforge-app）

墨铸（inkforge）的 Android 移动端，基于 **React Native 新架构（Expo SDK 58 / RN 0.88）**。
与桌面端共享同一份 TypeScript 领域核心（文档分块、排版、大纲树与导图布局、人物关系图与重要性、取名器算法），数据模型与桌面端 `ProjectData` 兼容。

## 功能（第一版 MVP + M2 写作增强）

| 模块 | 已实现 |
|---|---|
| 码字 | 多卷多章目录、章节切换/新建/重命名/删除、正文编辑、字数统计（本章/本次/全书）、排版预设（起点标准 / 番茄小说 / 纵横中文网）实时应用字号行距、一键排版、查找替换、本地自动保存状态 |
| 书架（M2） | 码字页点书名打开：多书列表（作者 / 卷章 / 字数 / 目标字数进度）、切换书籍、新建 / 编辑 / 删除书籍；新书自动建卷建章并切换，切回旧书恢复上次章节 |
| 时光机（M2） | 章节历史版本：手动保存快照；一键排版 / 全部替换 / 恢复版本前自动快照；查看预览、恢复（恢复前自动备份当前正文）、删除；每章最多 50 个版本 |
| 灵感随笔（M2） | 底部「灵感」标签页：按书隔离，灵感增删改、标签筛选、置顶排序、时间与摘要展示 |
| 多书隔离 | 人物、关系、大纲、灵感、时光机均按当前书过滤；切换书籍自动重置页面选中态 |
| 大纲 / 思维导图 | 同一棵树双视图互切；大纲折叠展开；思维导图 SVG 渲染；**节点展开/收起（角标显示子节点数）**、**双击节点直接改名**、单击看详情、详情内编辑标题与细纲、增删节点、全部展开/收起 |
| 人物 | 人物卡片增删改（性别/年龄/身份/阵营/外貌/性格/背景/简介/别名）；**角色重要性（男一/女一/男二/女二/男三/女三/重要配角/配角/反派/龙套）**，列表按重要性排序，关系图节点半径随重要性变化；关系图（缩放、点击选中）与关系增删 |
| 取名器 | 9 大分类 / 39 子分类（人物、中国地名、异域地名、宇宙星球、东方势力、西方势力、招式秘籍、装备道具、天材地宝）；切换分类/子分类自动刷新；每个名字含逐段释义与整体寓意（点击卡片展开）；收藏持久化；单个 / 本批 / 收藏行复制 |
| 正文检查（离线 1） | 章节栏「检查 N」打开「正文检查」弹层：**错字 · 人物纠错**（人物卡姓名/别名误写 + 常见错别字表，逐条显示上下文与建议改字，确认后才替换并先存「纠错替换前快照」到时光机；可忽略 / 恢复）、**敏感词检测**（本章 / 当前书命中词、次数与上下文；内置 70 词 + 自定义敏感词增删）；只在非编辑态扫描，不卡打字 |
| 稿费激励（离线 1） | 书名栏「稿费」打开：当前稿费、日稿费、月稿费、本章字数、预计总稿费 / 千字单价、目标字数进度条与预计写完天数；可设置千字单价、预计日更字数、每月更新天数、目标字数，随草稿持久化（字段与桌面端 `feeSettings` 兼容） |
| 番茄钟与码字统计（离线 2） | 书名栏「统计」打开「番茄钟与码字统计」：专注 / 休息倒计时（开始 / 暂停 / 重置 / 跳过，运行中关闭弹层或切标签页仍继续走时；到点震动并记 1 个番茄、切休息），专注 1–120 分 / 休息 1–60 分可调；今日码字、有效时长、速度、番茄数 + 近 7 天累计与每日明细（按每次退出编辑记录的写作会话汇总，有效时长只计相邻输入间隔 ≤3 秒）；`PomodoroSettings` 与 `WritingSession` 随草稿持久化 |
| 卷管理与章节编号（离线 2） | 目录抽屉顶部「新章编号」可切中文（第一章）/ 阿拉伯（第1章），之后新建的卷与章按当前风格命名、已有章节不改名；卷支持新建、行内重命名、删除（二次确认并提示章节数，仅剩 1 卷时不可删；删含当前章的卷后自动回落到有效章节） |
| 小说节点工作台（离线 3） | 大纲页顶部新增「小说节点」：按卷分组卡片列表（状态筛选、完成度进度、关联章节 / 预计日期 / 预计字数 / 设定数）；节点详情管理标题、归属卷、细纲、预计日期与字数、重要内容清单（勾选 / 关键词 / 完成度派生状态 / 手动完成）、关联章节多选与本地关键词检测（命中 / 未见，采纳才勾选）、关联设定（伏笔 / 道具 / 人物 / 势力 / 其他，伏笔可标记回收）；大纲节点 ⇄ 小说节点一键互转（记录来源避免重复，节点转大纲自动整理细纲 / 重要内容 / 关联设定 / 节点信息） |

## 技术栈与目录

```
inkforge-app/
├─ App.tsx                 入口：安全区、底部标签栏、启动载入、后台落盘
├─ index.ts                Expo 注册入口
├─ src/
│  ├─ core/                共享领域核心（由桌面端 @inkforge/core 产物同步，勿手改）
│  ├─ store.ts             zustand 状态 + 不可变更新 + 650ms 防抖自动保存
│  ├─ storage.ts           AsyncStorage 读写（键 inkforge.project.v1）
│  ├─ theme.ts / ui.tsx    主题与通用控件
│  ├─ confirm.ts           跨平台确认 / 提示（原生 Alert，Web 用 window.confirm）
│  ├─ components/Sheet.tsx 通用底部抽屉弹层
│  ├─ components/SideDrawer.tsx 右侧滑出抽屉（目录）
│  ├─ components/BookShelfSheet.tsx 书架弹层（多书管理）
│  ├─ components/ChecksSheet.tsx / ProofreadSheet.tsx / SensitiveSheet.tsx 正文检查（纠错 / 敏感词）
│  ├─ components/FeeSheet.tsx 稿费激励 / 目标进度与设置
│  ├─ components/StatsSheet.tsx 番茄钟与码字统计（倒计时 + 近 7 天统计）
│  ├─ components/StoryNodesPanel.tsx 小说节点工作台（列表、详情、检测、互转）
│  ├─ components/CatalogPanel.tsx 目录抽屉内容（手风琴式卷折叠、按需统计字数、卷名行内编辑）
│  ├─ review.ts             纠错清单视图辅助（上下文、稳定 key、人物名收集）
│  ├─ pomodoro.ts           番茄钟运行时状态（内存计时器，跨弹层 / 标签页保持）
│  ├─ stats.ts              码字统计视图辅助（按天汇总会话与番茄记录、时长 / 速度格式）
│  └─ screens/             WritingScreen / OutlineScreen / CharacterScreen / NameScreen / InspirationScreen
├─ scripts/sync-core.mjs   把桌面端核心编译产物同步到 src/core
├─ docs/real-device-testing.md  M2 功能说明、真机测试所需环境与验收清单
└─ android/ ios/           由 expo prebuild 生成（已 gitignore）
```

- **状态**：zustand 5；**存储**：`@react-native-async-storage/async-storage`；**图形**：`react-native-svg`。
- **自动保存**：输入/编辑后 650ms 防抖写入 AsyncStorage，退到后台（AppState）立即 flush；重启后自动恢复当前书、当前章与预设。
- **共享核心**：`src/core` 是桌面端 `packages/core` 的编译产物（JS + `.d.ts`），移动端不重复实现业务规则。后续改核心后同步：

```bash
# 在桌面端仓库根目录
npm run build -w @inkforge/core
# 在本仓库
npm run sync:core
```

## 运行

要求 Node 20+；真机/模拟器需安装 Android Studio + Android SDK（设置 `ANDROID_HOME`），或使用 Expo Go 扫码。

```bash
npm install
npm start            # 开发服务，按提示 a 打开 Android / w 打开 Web 预览
npm run android      # 直接启动 Android
npm run typecheck    # TypeScript 检查
npm run export:android  # 仅导出 JS bundle 验证打包（不生成 APK）
```

生成 Android 原生工程并打 APK：

```bash
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
# 或使用云构建：npx eas build -p android
```

> 说明：本仓库开发环境未安装 Android SDK，因此已完成 `tsc --noEmit`、`expo export --platform android`、`expo export --platform web` 以及 Web 端无头浏览器交互验证，但未在本机产出 APK，需要在有 Android SDK 的机器或 EAS 上构建真机包。

## 已知限制与后续计划

- **云同步**：桌面端已接入 WorkBuddy 云服务；移动端第一版以本地自动保存为主，尚未接入登录与云端同步。接口已抽象在 `src/core/sync/adapter.ts`（`SyncAdapter`），下一步按适配器实现 HTTP 同步，并在「我的/设置」页接入登录（移动端无官方 SDK，需走 REST 接口）。
- **Word 导出**：移动端不包含 `format/exporter`（依赖 `docx` 的 Node 环境）；后续可在桌面端生成或引入纯 JS 导出方案。
- **关系图**：当前支持缩放与节点点击，节点拖拽与手势平移留待下一版。
- **已补齐（M2）**：多书书架、时光机历史版本、灵感随笔，并修复多书后人物 / 大纲串书的问题。
- **已补齐（离线 1）**：错字与人物纠错（含同音误写）、敏感词检测（含自定义词库）、稿费激励 / 目标进度卡片。
- **已补齐（离线 2）**：番茄钟与码字统计（专注计时 / 完成记录 / 近 7 天码字、有效时长、速度）、卷管理与章节编号风格（新建 / 重命名 / 删除卷，中文或阿拉伯数字编号）。
- **已补齐（离线 3）**：小说节点工作台（细纲、重要内容与完成度、关联章节与本地关键词检测、关联设定、大纲与节点互转；节点 AI 完成度核对与节点写作计时暂未接入）；目录抽屉卷可折叠（手风琴式同时只展开一卷，默认当前章所在卷；卷名点击编辑、字数延后分片统计并缓存，减少大量卷 / 章时的卡顿）。
- **尚未补齐**：强制锁定、章节排序与跨卷移动、节点 AI 完成度核对、AI 能力；内联幽灵文字功能已按作者决定暂停，等本地词库扩充后再评估。
- **真机测试**：本机没有 Android SDK，本轮完成了类型检查、Web / Android bundle 导出与无头 Chrome 交互测试（离线 1：36/36；人物同音纠错专项 13/13；离线 2：41/41；离线 3：30/30；目录性能优化专项 17/17），真机与 APK 构建所需环境、步骤与验收清单见 [`docs/real-device-testing.md`](docs/real-device-testing.md)。

## 仓库

- GitHub：`git@github.com:JeffersonManocchia/inkforge-app.git`
- Gitee：`git@gitee.com:joelee1/inkforge-app.git`
