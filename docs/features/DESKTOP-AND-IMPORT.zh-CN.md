# Windows 桌面版与 Markdown 文件夹导入

[English](DESKTOP-AND-IMPORT.md) · **简体中文**

## 导入 Notability 手稿

在桌面版或本地网页版选择 **导入 → 导入 Notability 笔记**，选中 `.note` 文件或备份目录，再点 **导入副本**。目录会成为一个顶层页面，其下保留原文件夹树。每份笔记生成一个子页面，正文含一个笔迹块。内容相同的原件共用一个附件。重复导入相同选择会保留已编辑的页面；同路径的源文件有变化时生成新副本。单次可选 2000 份，单文件最大 80 MiB。文件逐个上传。如遇失败，先前上传的原件可在附件库中找到，修正后可重新导入。

把传统格式的 `.note` 拖入编辑区，或在 `/` 菜单选择 **笔迹（Handwriting）**。各页默认展开，页与页紧贴，仅用一条细线标出分页位置，可在块内连续滚动。阅读器读取原稿纸张设置，绘制已识别的浅绿纸、白纸、横线或方格，再叠加矢量笔迹。有 PDF 底图的页面按原稿记录的页码显示内嵌 PDF。纸色、格线、普通纸的分页和笔宽为近似还原。未识别的模板及部分排版对象可通过预览下方的文件名下载原稿查看。提取的文字和内嵌附件显示在笔迹下方，录音可独立播放。

已有的本地 `.note` 文件块也会直接显示笔迹。Markdown 沿用原附件引用，无需迁移旧页面。在不支持媒体块的方言中，拖入笔记会插入普通 Markdown 链接。

当前范围为本地使用：Windows x64 Electron 安装包、知识库选择和文件夹复制导入。编辑器继续使用单一 ProseMirror 文档及自有 Markdown codec；Electron 复用现有 Node 服务与 `createVault`，没有引入另一套正文存储。

## 使用流程

正常退出后再启动，Notdown 会打开最后使用的知识库，恢复退出时的当前页面。多个知识库窗口同时打开时，以最后获得焦点的知识库为准。首次启动或上次的知识库不可用时，会显示欢迎页。若原页面已删除，会打开其他可用页面或知识库概览。

桌面原生控件沿用应用的浅色主题，确保 Windows 深色系统主题下最小化、最大化和还原按钮的悬停背景清晰可见。

网页标签、应用窗口和知识库欢迎页的产品标题统一为 **Notdown**，不附加 slogan。欢迎页仅保留新建、打开知识库所需的操作提示。

桌面启动后在系统托盘显示 Notdown 图标。点击窗口 **×** 会先保存页面与数据库待处理输入，再隐藏窗口，保留当前知识库、标签和本地服务；保存失败、组字未结束或发生冲突时保持窗口打开。点击托盘图标或 **Open Notdown** 恢复已有窗口，已最小化的窗口会还原。

正常启动只使用同一用户配置的一个应用实例；再次启动会显示已有窗口，不新建欢迎窗口或重复启动知识库服务。同一实例仍可打开多个知识库窗口。要真正退出，使用托盘菜单或应用菜单中的 **Quit Notdown**：全部知识库保存成功后才退出，有一处失败则保留所有窗口及草稿。退出检查期间暂停所有知识库输入，避免先保存的窗口又产生新编辑。欢迎页也可隐藏到托盘；选定知识库后自动移除已完成任务的欢迎页。

托盘驻留不增加后台云同步能力；云同步仍受[当前功能范围](CLOUD-SYNC.zh-CN.md)约束。

在源码目录运行 `npm run desktop:update`，会构建 Windows 安装包，请求已安装的应用保存后退出，静默安装新版并重新启动 Notdown。保存冲突或退出超时会停止安装并保留窗口。从 0.1.16 起，已安装的 `Notdown.exe --quit-for-update` 会执行与 **Quit Notdown** 相同的全部窗口保存检查；没有运行实例时直接退出，不打开窗口。更早版本在首次使用脚本前仍需手动执行一次 **Quit Notdown**。关闭窗口本身只会隐藏到托盘。

桌面版的 **Web bookmark** 自动读取系统对目标网址生效的 HTTP／HTTPS 代理、PAC 和绕过规则，无需在 Notdown 重复填写端口。Windows 上浏览器版的本地服务也读取 Windows 系统代理；其他系统的独立 Node 服务仍使用直连。调整系统代理后，可点击书签的 **Refresh bookmark** 重试。请求仍校验并固定目标公网地址，每次跳转重新校验；不共享浏览器登录态，代理也不能保证通过网站验证。仅配置 SOCKS 的代理目前不支持，应使用代理软件提供的 HTTP／混合端口。

书签图片依次选择网页声明的 Open Graph 图片、Twitter 图片、`image_src`、JSON-LD 主图及 `itemprop="image"`；无效候选会跳过。Bangumi 的作品详情页另识别作品信息区内的封面，不从普通正文中任取第一张图，避免误用头像或广告。封面按卡片区域裁剪，竖版海报不撑高卡片。已有书签可点击 **Refresh bookmark** 补取封面；图片无法加载时保留可用的文字卡片。自动预览不改写页面，手动刷新仍遵循当前方言的书签保存规则。

浏览器版可点击侧栏顶部的知识库名称，或 **Workspace settings → Manage knowledge bases**，新建、打开和切换知识库。新库默认按名称创建在数据目录中，也可填写新的或已有空文件夹的绝对路径；打开已有库需填写包含 `pages/` 的根目录。路径属于运行本地服务的电脑，浏览器不弹出系统目录选择器。已知知识库会显示在列表中；不可用目录不会自动重建。

切换前保存当前页面和数据库的待处理编辑；保存失败或冲突时停止切换。勾选 **Open in a new tab** 可保留当前标签页。每库使用独立 URL（`/v/<标识>/`），正文请求、附件、历史及同步配置绑定该 URL，其他标签页继续使用各自的库；服务重启后可重新打开已记录的 URL。根地址继续使用启动时配置的知识库。最近目录记录在数据目录的 `.browser-vaults.json`，不改写 `.env`，也不改变下次启动的默认库。各库仍仅允许一个服务进程写入。

1. 安装并启动 Notdown。首次欢迎页选择 **Create new vault**，在系统目录选择器中选择或新建空文件夹。
2. 已有 Notdown 知识库使用 **Open existing vault**；目录必须包含 `pages/`。欢迎页记录最近十个目录，失效目录会报错，不会自动新建替代库。
3. 点击 **Private pages** 旁的 **+** 或 Vault 页面的 **New page** 开始写作。正文写入 `pages/*.md`，通用页面属性写入 `metadata.json`；数据库各自保存在 `databases/*.json`，Wiki Home 保留真实 Markdown。文档内 YAML／Pandoc title block 可覆盖页面默认属性，详见[知识库元数据](VAULT-METADATA.zh-CN.md)。新建桌面知识库不自动填充演示内容；旧数据库不会因安装升级而自动迁移。
4. 要带入已有笔记，点击侧栏 **Import → Import Markdown folder**，选择 GFM、Obsidian 或 Notdown 作为缺省方言，再选择源目录。同一 **Import** 入口也提供 **Import from Notion API**。
5. 预览页面、附件、无效文件及链接提示。存在无效文件时必须明确选择跳过，才能提交可读文件。点击 **Import copies** 前会保存当前页，冲突会阻止导入。

欢迎页的 **Your Notdown vaults** 显示统一数据目录及其已有知识库。填写 **New vault name** 后点击 **Create vault here**，会新建“数据目录／库名”，不复用已有同名目录。库名不能包含路径分隔符或 Windows 保留名称；各库的正文、附件、配置、同步身份和历史互相独立。数据目录与环境变量见[选择知识库](../architecture/DEVELOPMENT.zh-CN.md#选择知识库)。

需要长期文本历史时，可在 **Settings - History** 启用本机 Git；安装版仍需要另外安装 Git 才能启用此可选功能。正常保存不依赖 Git。页面菜单的 **Page history** 支持预览与恢复，范围和限制见[历史与恢复](VAULT-METADATA.zh-CN.md#自动历史与版本恢复)。

导入功能也可在浏览器模式使用。桌面点击左上角知识库名称或 **Workspace settings → Manage knowledge bases**，先保存当前页，再打开欢迎窗口；现有库保持独立窗口，不在原编辑器内替换库及 revision。主窗口使用与系统窗口按钮合并的标签栏，不显示 File / Edit 菜单；知识库操作仍从侧栏进入。同一知识库的页面与数据库可在应用内标签页中打开，操作见[标签页与窗口](WRITING-AND-NAVIGATION.zh-CN.md#标签页与窗口)。每库独立本地服务、会话分区及访问令牌；未携带令牌的本地 HTTP 请求被拒绝。窗口关闭通过受限 preload 请求编辑器收取并保存输入，失败或冲突时保持窗口打开。

## 导入和恢复边界

- 每批最多 500 个文件、总计 20 MiB；单个 Markdown 最多 10 MiB。支持 UTF-8 `.md` / `.markdown`，其他文件作为附件复制；界面排除隐藏文件及隐藏目录。
- 原目录只读。导入根目录及子目录转换为父子页面；每页获得新的稳定导入 ID，不沿用源文件中的页面身份。有效的已有 `syntax` 设置优先于所选缺省方言。
- 保留未知 YAML 字段和注释；规范化副本中的 `id`、`title`、`parent`、`icon`、`properties`、`bodyFormat`、`syntax`，清除旧的收藏、删除、排序、更新时间状态。所有原始字段与文件字节均保存在原件归档中。
- 只修改解析得到的 Markdown 链接、图片及引用定义的目标范围；不全局替换正文、代码围栏或未知语法。标准相对页面链接改为 `#page/<id>`，新附件改为 `assets/<带连字符的 UUID>.<扩展名>`，与上传、Notion 下载使用相同的内容确定 UUIDv5 命名；附件查询及锚点保留。旧附件和原链接继续兼容，不批量迁移。页面锚点及查询参数暂不支持，会在预览提示并从副本链接中省略。
- Wiki 链接和原始 HTML 保留原写法，需要手动检查；不会自动完成 Obsidian 工作区或 Notion 导出包迁移。未解析的目标保留原文并给出提示。附件原文件名登记到附件库；规范化常见扩展名，其他简单字母数字扩展名保留，无法识别时使用 `.bin`。相同内容及规范扩展名复用同一文件，已有附件不自动迁移。
- 完整预览只在内存中保留，不再按时间过期。每个服务保留最近准备的三份快照；再准备一份会替换最早的一份，重启服务会丢失快照。提交时使用已检查的快照，不重新读取源目录。快照丢失时禁用“导入副本”，需要重新选择文件夹并检查。
- 同一导入格式版本下，相同名称、方言、相对路径和内容产生相同导入批次。已完成批次再次提交不会重复创建或覆盖导入后编辑的页面；源内容改变则形成新的导入副本，不作为同步更新。
- 写入通过 `createVault.importBatch` 串行执行。导入只新建文件，不更新已有页面，因此不接受覆盖 revision；之后的编辑仍使用 `baseRevision` 与冲突分支。
- `.history/imports/<批次 SHA-256>/manifest.json` 记录源路径与 `<编号>.source` 原件的对应、页面 ID、提示及完成状态。恢复原件时按 manifest 路径复制这些字节即可；目前没有专用恢复界面。
- 提交先归档原件，再写附件及页面，最后标记完成。它不是整批原子事务；中断可能留下已导入的部分。重新选择相同内容可继续；已存在且不同的内容会阻止继续，不强行覆盖。单文件以临时文件同步落盘、硬链接发布，要求目标文件系统支持硬链接（Windows 推荐 NTFS）；不支持时明确失败并保留恢复材料。

## 开发与验证

```sh
npm ci
npm run desktop
npm run desktop:pack
npm run desktop:dist
npm run desktop:update
npm run test:desktop
```

`desktop:build` 先通过 `desktop:runtime` 检查或下载 Electron 二进制，再将前端构建至 `desktop-dist/frontend/`，主进程、本地服务与 preload 构建至 `desktop-dist/`。桌面前端产物独立于浏览器的 `dist/`，避免开发时互相覆盖。首次源码启动需要网络；已有匹配版本时不会重复下载。需要代理的环境可为 Node 配置 `HTTPS_PROXY` 与 `NODE_USE_ENV_PROXY=1`。`desktop:pack` 输出解包应用，`desktop:dist` 输出 NSIS 安装包，均位于 `.run/desktop-release/`。安装包不携带仓库的用户 `vault/`；卸载不删除知识库目录。

Desktop packaging excludes `node_modules/@capacitor/**`. Mobile-only native packages and generated Android build trees are not desktop runtime dependencies; including them can introduce paths that the Windows updater cannot rename while replacing an older installation.

安装已构建的包可运行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/update-desktop.ps1`。脚本使用当前包版本和已注册的当前用户安装目录；`-InstallerPath`、`-AppPath` 可指定其他路径，`-WhatIf` 预览操作，`-NoRestart` 在更新后保持应用关闭。脚本不会强制结束 Notdown，并保留应用配置和知识库目录。这是本地更新命令，不会自动检查或下载远程版本。

可在 Windows 开始菜单中将 **Notdown** 固定到任务栏。通过本地更新命令原地更新已注册的安装时，会保留现有快捷方式。如果之前重装时固定项已经消失，重新固定一次即可。

`tests/unit/markdown-import.test.ts` 覆盖原文、YAML、链接、重复导入、部分恢复和 HTTP 预览提交。`tests/e2e/import-folder.spec.ts` 使用独立 Chrome 与临时知识库。`tests/e2e/desktop.test.ts` 使用隔离的 Electron 用户配置与临时目录，验证首次建库、关闭保存、冲突阻止关闭、最近目录和多库隔离；可设置 `NOTDOWN_PACKAGED_EXE` 为解包后的 exe 以验证实际打包产物。

当前安装包未签名，没有自动更新；macOS/Linux 安装包尚未提供。多设备同步仍为需配置的[实验性功能](CLOUD-SYNC.zh-CN.md)。Electron 单实例约束不能替代跨进程文件锁：同一库仍只允许一个服务进程，不要同时用开发服务、MCP 独立进程或另一桌面配置写入同一库。桌面关闭保存不能保证断电、强制终止时尚未提交的输入不丢失。
