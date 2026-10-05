; ============================================================================
; 安装 / 卸载向导里的文字（批次六 · 8d）
;
; 这个文件由 electron-builder 经 nsis.include 读进来，**插在整个脚本的最前面** ——
; app-builder-lib/out/targets/nsis/NsisTarget.js 里 computeCommonInstallerScriptHeader()
; 调 scriptGenerator.include(customInclude)，而生成的脚本是
; `sharedHeader + 模板原文`（executeMakensis 那一行）。模板 installer.nsi 自己的
; `!include "assistedInstaller.nsh"` 在里面靠后的位置，所以这里 `!macro` 定义的两个宏
; 到那时已经被认得了 —— assistedInstaller.nsh 正是用
; `!ifmacrodef customWelcomePage` / `!ifmacrodef customUnWelcomePage` 来接的。
;
; ⚠️ 改这个文件之前，先看下面四件事：
;
; ① **必须存成 UTF-8 with BOM**。NSIS 3 靠 BOM 判定源码编码，有 BOM 一定按 UTF-8 读。
;    没有 BOM 时它按系统 ANSI 代码页（本机是 GBK）读，只有**命令行上那个脚本**会被
;    它拦一道（实测：顶层脚本里出现 UTF-8 的中文字节 → 报 "Bad text encoding" 直接拒绝
;    编译；而 GBK 字节的同类文件它照收不误）。被 `!include` 进来的文件**不在**那道检查
;    的保护范围内 —— 本机这次是侥幸按 UTF-8 解对了，判据在编译器自己的嗅探上。
;    所以少一个 BOM，这里的中文是"编不出来"还是"编成乱码"取决于它躺在哪个文件里，
;    而后者不会让构建失败，只会在用户机器上显示成一片问号。三个字节，别省。
;
; ② **不要定义 customFinishPage**。assistedInstaller.nsh 里那是 if/else：
;    一旦检测到 customFinishPage，它自带的 StartApp + MUI_FINISHPAGE_RUN
;    （也就是两份 yml 里 runAfterFinish: true 那个「运行 教育工作台」勾选框）
;    就整段被跳过。在完成页上多写一句话的代价，是装完不再自动启动 ——
;    那条承诺写在两份 electron-builder*.yml 里，比这值钱。
;
; ③ 文案**不区分离线包 / 在线包**。两份配置共用这一个文件，是
;    「两包之间只有三处差异（output / extraResources / artifactName）」那条约定的一部分；
;    这里一旦分叉，那条约定的账就再也算不清了。（离线包 470MB 模型带来的
;    "装得慢、占地方"这类话，属于发布说明，不属于向导。）
;
; ④ **数据目录是 `edu-workbench`，不是「教育工作台」—— 别按 exe 名字去改。**
;    Electron 的 userData 是 `%APPDATA%\<app.getName()>`，而 `app.getName()` 读的是
;    **asar 里那份 package.json** 的 `productName || name`。打包出来那份实测是
;    `{"name":"edu-workbench"}`，**没有** productName —— 两份 yml 里的
;    `productName: 教育工作台` 只管安装包和 exe 起名，不参与 getName。
;    所以真实数据在 `%APPDATA%\edu-workbench\`。本机实测：backups/、reports/、
;    llm-verify.json、IndexedDB/ 全在那儿，而 `%APPDATA%\教育工作台\` **从来没被
;    创建过**。本文件下面两处早先写的都是后者 —— 向导于是指着一个不存在的文件夹
;    让用户去备份、去放心：他打开一看没有，轻则以为数据已经被卸载删了，重则
;    自己把别的东西当数据清了。两处已改成实际目录。
;    要把目录真改成中文名，得先给 package.json 加 productName，**再**把老用户
;    写在 edu-workbench 里的数据搬过去 —— 那是数据迁移，不是改一行字。
;
; 说的只有一件事：**数据不在安装目录里**。卸载时用户最大的顾虑就是丢数据，
; 而这句话由 7a 的 deleteAppDataOnUninstall: false 兜着（见两份 yml 里那条 ⚠️ 注释）。
; 安装首页说一遍、卸载首页再说一遍 —— 后者才是他真正按「卸载」的那一刻。
; ============================================================================

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "安装 教育工作台"
  !define MUI_WELCOMEPAGE_TEXT  "本向导会把「教育工作台」装到这台电脑上。安装位置可以自己选。$\r$\n$\r$\n你的数据（学生档案、谈话记录、设置）存在这个文件夹里：$\r$\n$\r$\n    $APPDATA\edu-workbench$\r$\n$\r$\n它不在安装目录里 —— 卸载、重装、换一个安装位置都不会动它。$\r$\n真要清空数据，请打开应用，在「设置 → 恢复出厂」里操作。"
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customUnWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "卸载 教育工作台"
  !define MUI_WELCOMEPAGE_TEXT  "卸载只会删掉程序本身。$\r$\n$\r$\n你的数据（学生档案、谈话记录、设置）留在：$\r$\n$\r$\n    $APPDATA\edu-workbench$\r$\n$\r$\n要清空它，请重新装回应用，在「设置 → 恢复出厂」里操作。"
  !insertmacro MUI_UNPAGE_WELCOME
!macroend
