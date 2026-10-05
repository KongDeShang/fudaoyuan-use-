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
; 安装首页说一遍、卸载确认页再说一遍 —— 后者才是他真正按「卸载」的那一刻。
;
; ⑤ **卸载确认页是手写的，不是 MUI 给的。**
;    electron-builder 的卸载向导里**根本没有确认页** —— 模板全文只有
;    MUI_UNPAGE_WELCOME → PAGE_INSTALL_MODE → MUI_UNPAGE_INSTFILES → MUI_UNPAGE_FINISH，
;    连 MUI2 自己也没有 `MUI_UNPAGE_CONFIRM` 这个宏（Pages.nsh 里 grep 不到）。
;    所以下面是 `UninstPage custom` 亲手写的一页：把"数据会留着"和"要不要连数据一起删"
;    放进同一页，让用户按下去的那一刻看的就是这两句。默认**不勾**。
;
;    ⚠️ 四件必须一起做对的事，错一件都不报错、只静默坏掉：
;      · 这一页前面要 `!insertmacro MUI_UNPAGE_INIT` —— MUI 靠它设 `un.` 前缀，
;        少了这一句标题文字与控件配色会不对（编译照过）。
;      · 变量**不能**叫 `isDeleteAppData`。那一个是 electron-builder 自己在
;        uninstaller.nsh 的卸载 section 里 `Var /GLOBAL` 声明的，和这里在同一个
;        uninstaller 编译单元里，重名是**编译错误**（好在是错误，不是静默）。
;      · 默认不勾这件事是承重的：`$eduPurgeUserData` 只有"用户勾了框、并且在
;        二次确认里点了「是」"之后才是 "1"。静默卸载（`/S`、升级时旧版被静默卸掉）
;        压根不经过这一页，变量是空的 —— 于是数据一定留。方向和 7a 的
;        deleteAppDataOnUninstall: false 一致，两条路都指向"不删"。
;      · 删完要**回头看一眼剩没剩**（`IfFileExists`），没删干净就弹框告诉用户。
;        「显示删过了、其实还在硬盘上」是这里最坏的结果：用户以为没了，可能把
;        机器转手、把备份也删了，而数据还在原地摊着。
; ============================================================================

; nsDialogs（手写页的控件）与 LogicLib（`${If}`）本来是被顺带引进来的：前者靠
; multiUserUi.nsh（只有 perMachine: false 才 include），后者靠 UAC.nsh。这里显式各引一次，
; 是为了别把"这一页能不能编译"挂在别人的开关上 —— 谁哪天把 perMachine 翻成 true，
; 缺的是 nsDialogs 而不是这一页。两个头文件都自带 include 守卫
; （NSDIALOGS_INCLUDED / LOGICLIB），重复引一遍不会冲突，也不会重复定义。
!include "nsDialogs.nsh"
!include "LogicLib.nsh"

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "安装 教育工作台"
  !define MUI_WELCOMEPAGE_TEXT  "本向导会把「教育工作台」装到这台电脑上。安装位置可以自己选。$\r$\n$\r$\n你的数据（学生档案、谈话记录、设置）存在这个文件夹里：$\r$\n$\r$\n    $APPDATA\edu-workbench$\r$\n$\r$\n它不在安装目录里 —— 卸载、重装、换一个安装位置都不会动它。$\r$\n真要清空数据，请打开应用，在「设置 → 恢复出厂」里操作。"
  !insertmacro MUI_PAGE_WELCOME
!macroend

; ---------------------------------------------------------------------------
; 卸载确认页（替代 MUI 那个只有一行问候语的卸载欢迎页）
;
; ⚠️ 两个页面函数、两个变量，全都写在**宏体里面**。这不是风格问题：这个文件是被
;    `!include` 在脚本最前面的，此时 MUI2.nsh 还没进来 —— 函数体若留在宏外面，
;    makensis 在读到那一行的当下就要展开 `!insertmacro MUI_HEADER_TEXT`，
;    报 `macro named "MUI_HEADER_TEXT" not found`（2026-10-05 实测）。
;    写在宏里，展开点就挪到了 assistedInstaller.nsh 里 `!ifmacrodef` 那一句，
;    那时 MUI2 早已就位。
; ---------------------------------------------------------------------------

!macro customUnWelcomePage
  Var /GLOBAL eduPurgeUserData   ; "1" = 用户勾了框、并在二次确认里点了「是」
  Var /GLOBAL eduPurgeCheck      ; 勾选框句柄：离开这一页时要读它的状态

  ; 少了这一句，这一页的中文标题与配色会不对，而且不报错
  !insertmacro MUI_UNPAGE_INIT
  UninstPage custom un.eduPurgePageCreate un.eduPurgePageLeave

  Function un.eduPurgePageCreate
    !insertmacro MUI_HEADER_TEXT "卸载 教育工作台" "只删程序，你的数据留着"

    ; 1018 是这套安装程序里其余自定义页（安装模式页）用的同一块画布，300×160 单位左右
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0u 0u 300u 80u "卸载只会删掉程序本身。$\r$\n$\r$\n你的数据（学生档案、谈话记录、设置）留在这个文件夹里，不会被删：$\r$\n$\r$\n    $APPDATA\edu-workbench$\r$\n$\r$\n要清空数据，请重新装回应用，在「设置 → 恢复出厂」里操作。"
    Pop $1

    ${NSD_CreateCheckbox} 0u 88u 300u 14u "同时删除所有用户数据（学生档案、谈话记录、设置），删后无法恢复"
    Pop $eduPurgeCheck
    ; 默认不勾 —— 这一行是承重的，别为了少一行代码去掉它
    ${NSD_SetState} $eduPurgeCheck ${BST_UNCHECKED}

    nsDialogs::Show
  FunctionEnd

  Function un.eduPurgePageLeave
    ; 每次离开这一页都从"不删"开始算：他把勾去掉再往下走，就不能还带着 "1"
    StrCpy $eduPurgeUserData "0"
    ${NSD_GetState} $eduPurgeCheck $0
    ${IfNot} $0 == ${BST_CHECKED}
      Return
    ${EndIf}

    ; 勾了才问第二遍。默认按钮是「否」（MB_DEFBUTTON2），回车误按不会删数据。
    MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "确定要同时删除所有用户数据吗？$\r$\n$\r$\n学生档案、谈话记录、设置都会被删掉，删完无法恢复。$\r$\n只是想重装的话，请点「否」。$\r$\n$\r$\n    $APPDATA\edu-workbench" IDNO un_eduPurgeKeep
    StrCpy $eduPurgeUserData "1"
    Return

    un_eduPurgeKeep:
      ; 他改主意了：把框里的勾去掉，并**停在这一页**。界面状态必须和他刚做的选择一致，
      ; 不能带着一个还勾着的框往下走 —— 那样他下一步看到的和刚说的就不是一回事。
      ${NSD_SetState} $eduPurgeCheck ${BST_UNCHECKED}
      Abort
  FunctionEnd
!macroend

; 真正动手删的地方：electron-builder 在卸载 section 里、程序文件被删之前
; `!ifmacrodef customUnInstall` 插进来（uninstaller.nsh:155）。只有上面那一页
; 把变量置成 "1" 才会进这里，其余一切路径（静默卸载、升级时的静默卸载）都不进。
!macro customUnInstall
  ${If} $eduPurgeUserData == "1"
    RMDir /r "$APPDATA\edu-workbench"
    RMDir "$APPDATA\edu-workbench"   ; 空壳也收掉（里面还有东西时这条会失败，正好留给下面查）

    ; 删干净了没有？没干净就**说出来**，别一声不吭地当删过了
    IfFileExists "$APPDATA\edu-workbench\*.*" un_eduPurgeStuck un_eduPurgeDone
    un_eduPurgeStuck:
      MessageBox MB_ICONEXCLAMATION "数据没有删干净。$\r$\n$\r$\n可能是「教育工作台」还在运行，或者里面的文件被别的程序占着。$\r$\n请关掉它，再手动删除这个文件夹：$\r$\n$\r$\n    $APPDATA\edu-workbench"
    un_eduPurgeDone:
  ${EndIf}
!macroend
