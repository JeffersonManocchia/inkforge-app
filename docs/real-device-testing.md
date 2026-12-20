# 移动端 M2（书架 / 时光机 / 灵感随笔）说明与真机测试准备

> 2026-12-20 · 分支 `feat/m2-mobile-writing`（基于 `feat/m1-mobile-mvp`）· 本文档同时说明本轮写完的功能、已完成的本地验证，以及**需要作者安装环境 / 连接手机后才能做的真机测试**。
>
> **作者已拍板（2026-12-20 晚）**：先走 **方案 A（Expo Go 扫码）**；真机通过后，下一轮**继续补离线功能**（不加云同步）。
> **Expo Go 兼容性准备（2026-12-20 晚已完成）**：`expo` 58.1.3 → `~58.1.4`（对齐 SDK 58 期望补丁版）、移除 `app.json` 中已不被 SDK 58 接受的 `newArchEnabled` 字段；`npx expo-doctor` **20/20 通过**；实测 `npx expo start` 正常启动 Metro，Android 开发包（Hermes，dev）HTTP 200 / 约 4.5 MB / 5.7s 可编译；`npx tsc --noEmit` 0 错误。

## 1. 本轮新增与修复

| 模块 | 内容 |
|---|---|
| 书架（多书管理） | 码字页点击书名「▾」打开书架：查看全部书籍（作者 / 卷章数 / 字数 / 目标进度）、切换书籍、新建书籍（书名 / 作者 / 可选目标字数）、编辑书籍、删除书籍（仅剩一本时禁止删除，删除会同时清理该书的人物、关系、大纲、时光机、灵感）。新书自动创建第一卷与第一章并切换过去；切回旧书优先恢复上次章节。 |
| 时光机（章节历史版本） | 码字页章节栏新增「历史」入口：可「保存当前版本」；**一键排版**、**全部替换**、**恢复历史版本**前自动保存快照（分别标为 排版前快照 / 替换前快照 / 恢复前快照）；列表显示标签、时间、字数、前 90 字预览；支持恢复（恢复前自动保存当前正文）与删除；每章最多保留 50 个版本，空章不生成快照，内容与最近快照相同不重复保存。 |
| 灵感随笔 | 新增底部「灵感」标签页：按当前书隔离；新建 / 编辑 / 删除灵感（标题可选、内容、标签）；标签筛选（全部 / #标签）；置顶（★）排在最前；列表显示内容摘要、标签与更新时间。 |
| 多书数据隔离修复 | 人物页、大纲页此前未按当前书过滤，新增多书后会串书；现已按 `bookId` 过滤，并在切换书籍时重置人物选中态 / 大纲详情。`全部展开 / 收起`只作用于当前书。 |
| 存储兼容 | `ProjectData` 持久化新增 `history`、`inspirations` 字段（均为可选，旧草稿读取时缺省为空数组）；同时同步了桌面端最新共享核心类型（`Book.lastChapterId`、`Book.targetWords`、`ChapterVersion`、`InspirationNote` 等）。 |
| Web 端调试兼容 | 新增 `src/confirm.ts`：原生走 `Alert.alert`，Web 端走 `window.confirm / alert`（react-native-web 的 Alert 是空实现，否则在 Web 预览里确认按钮不生效）。 |

涉及文件：`src/store.ts`、`src/screens/WritingScreen.tsx`、`src/screens/InspirationScreen.tsx`（新增）、`src/screens/OutlineScreen.tsx`、`src/screens/CharacterScreen.tsx`、`src/components/BookShelfSheet.tsx`（新增）、`src/confirm.ts`（新增）、`App.tsx`、`src/core/types.d.ts`。

## 2. 已在本地完成的验证（不需要手机）

| 验证 | 结果 |
|---|---|
| `npx tsc --noEmit` | 0 错误 |
| `npx expo export --platform web` | 成功（Metro web bundle 正常） |
| `npx expo export --platform android` | 成功（Android 业务 bundle 正常，仅验证 JS 打包，不生成 APK） |
| 无头 Chrome（430×900）Web 交互测试 | **35/35 通过**：新建/切换/编辑/删除书籍；目标字数进度显示；手动快照；一键排版自动生成「排版前快照」；全部替换自动生成「替换前快照」；恢复历史版本并自动生成「恢复前快照」；正文回滚正确；灵感新建/标签筛选/置顶/编辑；人物按书隔离；旧书与测试书互不串数据；刷新后（AsyncStorage Web = localStorage）恢复当前书、正文、目标进度、历史、灵感、人物；存储 JSON 字段数量校验；删除书籍后只剩一本。 |

**尚未验证（必须真机 / 模拟器）**：

1. Android 真机上的渲染、安全区（刘海 / 底部手势条）、状态栏、软键盘弹出时输入框与底部弹层的遮挡情况。
2. 原生 `Alert.alert` 的确认 / 删除交互（Web 端走的是另一套实现）。
3. 中文输入法（拼音组合输入、候选词、换行）在正文 `TextInput` 与弹层多行输入框里的表现。
4. AsyncStorage 在真机上的读写与**杀进程重启后**的数据保留（Web 端只能验证 localStorage）。
5. 真实触控滚动、长列表性能、430×900 之外的小屏 / 大屏布局。
6. Expo Go 或原生构建是否能在本机 / 手机上顺利跑通（本机没有 Android SDK，未构建 APK）。

## 3. 真机测试需要安装什么

> 本轮**没有新增任何原生依赖**（只用了已有的 React Native / AsyncStorage / react-native-svg / zustand），所以两条路线都可用。建议先走方案 A（最快），确认交互没问题后，需要 APK 时再走方案 B。

### 方案 A：Expo Go 扫码（最快，推荐先做）

**手机端**

- 在应用商店安装 **Expo Go**（Android 版；需支持 SDK 58，若商店版本不匹配再走方案 B）。
- 手机和电脑连接**同一个 Wi‑Fi**（或使用隧道模式，见下）。

**电脑端**

- 已安装 Node.js 20+ 与 npm（当前机器是 Node 22，无需再装）。
- 不需要 Android Studio / JDK / Android SDK。

**运行步骤**

```bash
cd E:/WorkBuddy/随问随答/inkforge-app
npm install            # 如尚未安装
npx expo start         # 终端出现二维码
```

- Android 手机打开 Expo Go → 扫码；iOS 用系统相机扫码（如需要）。
- 如果手机和电脑不在同一网段 / 公司 Wi‑Fi 禁止局域网互访：`npx expo start --tunnel`（首次会提示安装 `@expo/ngrok`，按提示同意即可）。
- 打开后按第 4 节清单逐项验证；开发模式下修改代码会自动热更新。

**国内手机实操提示**

- **Android 没有 Google Play / 应用商店搜不到 Expo Go**：到 `https://expo.dev/go` 下载 **SDK 58** 对应的 Android APK 直接安装（安装未知来源应用需允许一次）。
- **iPhone**：Expo Go 只在非中国区 App Store 提供（需海外 Apple ID）；国区 iPhone 无法直接装 Expo Go，只能走方案 B 或 EAS 云构建。
- **Windows 防火墙**：第一次 `npx expo start` 若弹出防火墙提示，勾选「专用网络」并允许 Node.js；否则手机同 Wi‑Fi 也连不上，表现为扫码后一直转圈 → 改用 `--tunnel`。
- **当前机器实测的局域网地址**：`192.168.1.9`，Expo Go 内对应的项目地址为 `exp://192.168.1.9:8081`（也可以在 Expo Go 里手动输入）。电脑换了网络 / 重启后 IP 可能变化，以终端里显示的 `exp://` 为准。

### 方案 B：本地 Android 构建（要 APK 或 Expo Go 不兼容时）

**需要安装的软件**

| 软件 | 说明 |
|---|---|
| Android Studio（最新稳定版） | 安装时勾选 Android SDK、Android SDK Platform-Tools、Android Emulator（可选） |
| Android SDK Platform | 建议安装 Android 16（API 36）平台与对应 Build-Tools；以 `npx expo prebuild --platform android` 生成配置为准，缺少时 Gradle 会提示具体版本 |
| JDK | Android Studio 自带 JBR（JDK 17/21 视版本而定）；命令行构建可设 `JAVA_HOME` 指向它，或另装 JDK 17 |
| 其他 | 数据线（支持数据传输）、手机开启开发者模式与 USB 调试 |

**Windows 环境变量与检查**

- `ANDROID_HOME` 指向 SDK 目录（默认通常是 `%LOCALAPPDATA%\Android\Sdk`）。
- 把 `%ANDROID_HOME%\platform-tools` 与 `%ANDROID_HOME%\emulator` 加入 `PATH`。
- 命令行验证：`adb version` 能输出版本；`adb devices` 能看到手机序列号（第一次会提示手机上允许 USB 调试）。
- 部分国产手机（小米 / 华为 / OPPO / vivo 等）还需在开发者选项里打开「USB 安装」「USB 调试（安全设置）」。

**构建并安装到手机**

```bash
cd E:/WorkBuddy/随问随答/inkforge-app
npx expo prebuild --platform android     # 生成 android/（已 gitignore，可重复生成）
npx expo run:android                     # 调试包，直接安装到 USB 连接的手机
# 或只生成 release APK：
npx expo run:android --variant release
# 等价的原生命令：cd android && ./gradlew assembleRelease（Windows 用 gradlew.bat）
```

**不想在本机装 SDK？** 可以用 EAS 云构建：`npm i -g eas-cli` → 注册 / 登录 Expo 账号 → `eas login` → 仓库目前没有 `eas.json`，需要先补一份 `eas.json`（可加 `preview` profile 产出 APK）→ `eas build -p android --profile preview`，构建完成后手机扫码下载安装。需要联网与 Expo 账号，且首次构建可能要排队几分钟。

### 如果 Expo CLI 提示依赖或配置问题

```bash
npx expo-doctor          # 检查依赖版本与配置（不会改代码）
npx expo install --fix   # 如提示 SDK 版本不匹配，再决定是否执行
```

## 4. 真机验收清单（约 10–15 分钟）

按顺序操作，任一项不符合预期时记录「手机型号 + Android 版本 + 第几步 + 截图」。

**0. 启动与旧数据**

- [ ] 用 Expo Go 或安装包打开应用，底部有 5 个标签：码字、大纲、人物、取名、灵感。
- [ ] 如果手机上已有旧版草稿（`inkforge.project.v1`）：打开后书名、章节、正文、人物、大纲仍在，没有闪退 / 白屏。

**1. 书架（码字页 → 点书名）**

- [ ] 点书名「▾」弹出书架，显示当前书的卷 / 章 / 字数；如设置了目标字数则显示进度条与百分比。
- [ ] 点「+ 新建书籍」→ 填书名「测试新书」、作者、目标字数「5000」→「创建并开始写作」→ 页面切到新书、章节为「第一章」、顶部显示「目标 5000 字」。
- [ ] 再点书名切回原书，正文仍是原书内容；再切回「测试新书」，正文仍为空（互不串书）。
- [ ] 点某本书的「编辑」→ 改书名 / 目标字数 → 保存，列表刷新。
- [ ] 编辑里点「删除这本书」→ 出现系统确认框；取消不删除；确认后书从列表消失，且仍至少保留一本书。

**2. 码字与时光机**

- [ ] 在「测试新书」正文输入一段中文（测试拼音输入法组合输入、换行正常）。
- [ ] 点章节栏「历史」→「+ 保存当前版本」→ 出现「手动快照」，时间、字数、预览正确。
- [ ] 关闭历史，再输入一段话，点「一键排版」→ 再开「历史」，出现「排版前快照」。
- [ ] 点「恢复此版本」（选较早的「手动快照」）→ 系统确认框 → 确认后正文回到旧内容；再开「历史」出现「恢复前快照」。
- [ ] 删除某个历史版本 → 确认后消失；重启应用后剩余版本仍在。
- [ ] 打开「查找」，查找一段已有文字、替换为新文字 →「全部替换」后正文更新，且历史里新增「替换前快照」。

**3. 灵感随笔（底部「灵感」标签）**

- [ ] 点「+ 新建」→ 填标题、内容、标签（如「伏笔 人物」）→ 保存：列表出现卡片，显示 `#伏笔` `#人物` 与时间。
- [ ] 点卡片 ☆ 置顶 → 变 ★ 并排到最前；再点取消置顶。
- [ ] 点标签 `#伏笔` 只显示带该标签的灵感；点「全部」恢复。
- [ ] 点卡片进入编辑 → 修改内容 / 标签 → 保存；再进入编辑删除 → 确认后卡片消失。
- [ ] 切到另一本书 → 灵感页只显示那本书的灵感（计数与卡片都不串书）；切回来数据仍在。

**4. 人物 / 大纲按书隔离**

- [ ] 在「测试新书」人物页添加一个人物 → 切回原书，人物卡片数不包含刚添加的那个人。
- [ ] 在「测试新书」大纲页加一个根节点并改名（如「新书专属节点」）→ 切回原书，大纲里看不到这个节点。
- [ ] 在「测试新书」切到思维导图、折叠 / 展开、双击改名仍正常。

**5. 重启持久化**

- [ ] 完全杀掉 Expo Go（或安装包）进程重新打开：当前书、当前章节、正文、历史版本、灵感、人物、大纲、目标字数都还在。
- [ ] 如果杀进程后数据丢失，请优先记录这一项（这是 Web 测试覆盖不到的部分）。

**6. 界面与输入法**

- [ ] 小屏 / 大屏上底部 5 个标签不挤、不遮挡；安全区正常（顶部状态栏、底部手势条）。
- [ ] 软键盘弹出时：正文编辑区不被完全遮住；灵感编辑弹层内多行输入框可以滚动看到。
- [ ] 中文输入法输入过程中不会突然丢字、重复上屏或光标跳回开头。

## 5. 已知限制（本轮未做）

- 云同步 / 登录（桌面端已有 WorkBuddy 云同步雏形，移动端尚未接入；这也意味着目前手机与电脑的数据不会自动互通）。
- AI 能力（BYOK 配置、润色、续写、取名、AI 灵感归纳）与 L0 本地词库补全（按作者决定：内联幽灵文字功能暂停，等本地词库扩充后再评估）。
- Word 导出、敏感词检测、人物纠错、强制锁定 / 番茄钟 / 稿费激励等桌面端功能。
- 关系图节点拖拽与手势平移。
- 书架 / 人物 / 大纲的删除确认在 Web 端走 `window.confirm`，在真机走系统 `Alert`；真机行为需要按第 4 节确认一次。

## 6. 作者决定与下一批离线功能规划（2026-12-20 晚）

**已决定**：① 真机测试走 **方案 A（Expo Go）**，暂不安装 Android Studio；② 真机通过后下一轮**继续补离线功能**，云同步 / 登录暂不启动。

**下一批离线功能候选（按改动小、纯本地、可本地验证排序；等真机通过后按此顺序实施）**

| 批次 | 功能 | 说明 | 复用核心包 |
|---|---|---|---|
| 离线 1 | 敏感词检测 | 正文命中词与上下文清单、内置词库 + 自定义敏感词管理 | `sensitive.ts`（`BUILTIN_SENSITIVE_WORDS` / `scanSensitive` / `parseSensitiveWordList`） |
| 离线 1 | 错字与人物纠错 | 「纠错 (N)」待确认清单：逐条显示上下文与建议改字，确认后才替换并写入时光机快照；不在正文里实时画波浪线 | `proofread.ts`（`proofreadText` / `applyProofFix`，人物卡姓名与别名） |
| 离线 1 | 稿费激励 / 目标进度卡片 | 按千字单价与全书字数显示当前稿费、日 / 月稿费、目标总稿费与进度；可设置单价、日更目标、目标字数 | `stats/forecast.ts`（`forecastFee`），`FeeSettings` |
| 离线 2 | 番茄钟与码字统计 | 专注计时、完成记录、今日番茄数；码字速度与有效时长统计 | `PomodoroSettings`、`WritingSession` |
| 离线 2 | 卷管理与章节编号风格 | 新建 / 重命名卷；新章按中文数字或阿拉伯数字编号 | `ChapterNumberStyle`、`chapterNumber.ts` |
| 离线 3 | 小说节点工作台 | 细纲、完成度手动勾选、关联章节、大纲与节点互转 | `outline/storyNodes.ts`、`nodeEval.ts` |

**说明与风险**

- 移动端 `TextInput` 不能像桌面端富文本那样在正文内直接画波浪线 / 高亮，因此纠错、敏感词均以「清单弹层 + 逐条确认」的方式实现，确认后替换并自动写时光机快照。
- 离线 2 / 3 的数据字段桌面端已存在（`ProjectData` 的 `pomodoro`、`feeSettings`、`sensitiveWords`、`storyNodes` 等），移动端补齐后与桌面端草稿格式保持兼容。
- 真机若发现交互问题（底部 5 个标签拥挤、书架入口不直观等），优先在本轮分支按反馈调整，再进入离线功能开发。

---

附：本轮改动验证命令（在 `inkforge-app/` 下）

```bash
npx tsc --noEmit
npx expo export --platform web
npx expo export --platform android
```
