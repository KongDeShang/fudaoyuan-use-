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
;    （也就是 electron-builder.yml 里 runAfterFinish: true 那个「运行当前产品」
;    勾选框）就整段被跳过。在完成页上多写一句话的代价，是装完不再自动启动 ——
;    那条承诺写在配置里，比这值钱。
;
; ③ 文案**只描述一种发行形态**。曾经有"离线包 / 在线包"两份，向导共用这一个文件
;    以免两份文案分叉；现在两个产品共用这一份，
;    所以这里更不该出现"带不带模型""装得慢、占地方"这类话 ——
;    那属于发布说明，不属于向导。
;
; ④ **产品名与数据目录都必须来自构建身份，不能在向导里写死。**
;    产品名用 `${PRODUCT_NAME}`；数据目录用 `${APP_FILENAME}`。后者由
;    electron-builder 从最终 package.json 的 name 生成，主进程实际使用的目录则
;    来自 product-editions.json 的 userDataName。打包配置的 extraMetadata.name、
;    productEdition 的 userDataName 和本文件里的 `${APP_FILENAME}` 必须一致。
;    早先这里写死过辅导员中文名，指向一个不存在的目录；现在由构建配置和
;    verify-package 的真实产物检查共同守住，不能靠复制一份文件来区分产品。
;
; 说的只有一件事：**数据不在安装目录里**。覆盖安装、自动更新与静默升级不能动数据；
; 用户主动走卸载向导时，确认页默认勾选“全部删除”，并由 customUnInstall 执行。
; 安装首页说一遍、卸载确认页再说一遍 —— 后者才是他真正按「卸载」的那一刻。
;
; ⑤ **卸载确认页是手写的，不是 MUI 给的。**
;    electron-builder 的卸载向导里**根本没有确认页** —— 模板全文只有
;    MUI_UNPAGE_WELCOME → PAGE_INSTALL_MODE → MUI_UNPAGE_INSTFILES → MUI_UNPAGE_FINISH，
;    连 MUI2 自己也没有 `MUI_UNPAGE_CONFIRM` 这个宏（Pages.nsh 里 grep 不到）。
;    所以下面是 `UninstPage custom` 亲手写的一页：把清理范围和选择放进同一页。
;    默认为**勾选清理**；二次确认的默认按钮仍是“否”，避免一路回车误删。
;
;    ⚠️ 四件必须一起做对的事，错一件都不报错、只静默坏掉：
;      · 这一页前面要 `!insertmacro MUI_UNPAGE_INIT` —— MUI 靠它设 `un.` 前缀，
;        少了这一句标题文字与控件配色会不对（编译照过）。
;      · 变量**不能**叫 `isDeleteAppData`。那一个是 electron-builder 自己在
;        uninstaller.nsh 的卸载 section 里 `Var /GLOBAL` 声明的，和这里在同一个
;        uninstaller 编译单元里，重名是**编译错误**（好在是错误，不是静默）。
;      · 默认勾选，但 `$eduPurgeUserData` 仍只有"用户保留勾选、并且在二次确认里
;        点了「是」"之后才是 "1"。静默卸载（`/S`、升级时旧版被静默卸掉）
;        不经过这一页，变量是空的 —— 自动更新不会丢数据。方向和 7a 的
;        deleteAppDataOnUninstall: false 一致；只有用户主动卸载才清数据。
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
!include "WordFunc.nsh"

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "安装 ${PRODUCT_NAME}"
  !define MUI_WELCOMEPAGE_TEXT  "本向导会把「${PRODUCT_NAME}」装到这台电脑上。安装位置可以自己选。$\r$\n$\r$\n你的数据（学生档案、谈话记录、设置、本地模型）存在这个文件夹里：$\r$\n$\r$\n    $APPDATA\${APP_FILENAME}$\r$\n$\r$\n它不在安装目录里；覆盖安装、自动更新与重装不会删除它。$\r$\n主动卸载时默认删除全部本机数据；需要保留请先做完整备份。"
  !insertmacro MUI_PAGE_WELCOME

  ; ADR-010：只有统一包（productName=教育工作台）才显示角色页。
  ; 独立辅导员/班委包不应出现角色页，也不写 edition.json。
  !if "${PRODUCT_NAME}" == "教育工作台"
  ; ADR-010：安装时选角色（辅导员 / 班干部）。选定后写入安装目录 edition.json，
  ; 主进程启动时按它取产品身份、userData 目录与更新源；装后不可在应用内切换。
  Var /GLOBAL eduEditionRole   ; "cadre" 或 "counselor"
  Var /GLOBAL eduRoleCadre
  Var /GLOBAL eduRoleCounselor

  Page custom eduRolePageCreate eduRolePageLeave

  Function eduRolePageCreate
    !insertmacro MUI_HEADER_TEXT "选择角色" "装成哪个产品，这一页定，装后不可在应用内切换"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0u 0u 300u 36u "本安装包包含两个产品。请选择这台电脑上要使用的角色：$\r$\n换角色需要卸载后重装（你的数据不会被删）。"
    Pop $1

    ${NSD_CreateRadioButton} 0u 44u 300u 14u "辅导员工作平台 —— 管理多个班级，汇总各班的评议与交接数据"
    Pop $eduRoleCounselor
    ${NSD_CreateRadioButton} 0u 66u 300u 14u "班干部工作平台 —— 只服务一个班，登记本班记录并交给辅导员"
    Pop $eduRoleCadre

    ; 默认选辅导员（与未选时的兜底一致）
    ${NSD_SetState} $eduRoleCounselor ${BST_CHECKED}
    StrCpy $eduEditionRole "counselor"

    nsDialogs::Show
  FunctionEnd

  Function eduRolePageLeave
    ${NSD_GetState} $eduRoleCadre $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $eduEditionRole "cadre"
    ${Else}
      StrCpy $eduEditionRole "counselor"
    ${EndIf}
  FunctionEnd
  !endif
!macroend

; 安装目录确定之后（customInstall 在安装 section 里、文件复制之前），统一包把角色
; 写进安装目录下的 edition.json，并按角色创建快捷方式。独立包不写、不建。
; 静默安装（/S）不经过角色页，变量为空 —— 一律落 counselor（与主进程兜底一致）。
!macro customInstall
  ; 5.3.1 防降级：已装版本比本包更新时拒绝覆盖。
  ClearErrors
  ReadRegStr $R9 SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
  ${IfNot} ${Errors}
    StrCpy $R8 "0"
    ${VersionCompare} "${VERSION}" "$R9" $R8
    ${If} $R8 == 1
      ; S1-3 / P1-6：回退旧版必须保留数据——主动卸载默认清数据，先备份再卸。
      MessageBox MB_OK|MB_ICONSTOP "本机已安装 $R9，比这个安装包（${VERSION}）更新。要回到旧版本：请先在本机做一次完整备份，再卸载当前版本（卸载时若提示清理数据，请先确认已备份），最后安装旧版安装包；业务数据存在 $APPDATA\${APP_FILENAME}，不在安装目录。" /SD IDOK
      Abort
    ${EndIf}
  ${EndIf}

  ; 5.3.1 独立包防跨产品覆盖：统一包装的机器（存在 edition.json）只能继续用统一包更新；
  ; 辅导员独立包也不能覆盖班委角色。
  !if "${PRODUCT_NAME}" == "班干部工作平台"
    ${If} ${FileExists} "$INSTDIR\edition.json"
      MessageBox MB_OK|MB_ICONSTOP "这台电脑是用统一安装包（教育工作台）安装的。更新请继续使用统一安装包；班干部独立包只用于独立安装的机器。" /SD IDOK
      Abort
    ${EndIf}
  !endif
  !if "${PRODUCT_NAME}" == "辅导员工作平台"
    ${If} ${FileExists} "$INSTDIR\edition.json"
      FileOpen $9 "$INSTDIR\edition.json" r
      FileRead $9 $8
      FileClose $9
      ${If} $8 == '{"edition":"cadre"}'
        MessageBox MB_OK|MB_ICONSTOP "这台电脑当前是班干部版，辅导员安装包不能覆盖它。请改用统一安装包并选择班干部。" /SD IDOK
        Abort
      ${EndIf}
    ${EndIf}
  !endif

  ; 独立包只保留自己角色的快捷方式，清掉另一种角色的残留入口。
  !if "${PRODUCT_NAME}" == "班干部工作平台"
    Delete "$DESKTOP\辅导员工作平台.lnk"
    Delete "$SMPROGRAMS\辅导员工作平台.lnk"
  !endif
  !if "${PRODUCT_NAME}" == "辅导员工作平台"
    Delete "$DESKTOP\班干部工作平台.lnk"
    Delete "$SMPROGRAMS\班干部工作平台.lnk"
  !endif

  !if "${PRODUCT_NAME}" == "教育工作台"
    ; 统一包：静默更新时保留已装角色（绝不默认翻成辅导员）；
    ; 交互安装由角色页决定 $eduEditionRole，这里只在静默且 marker 存在时回读。
    ${If} ${Silent}
      ${If} ${FileExists} "$INSTDIR\edition.json"
        FileOpen $9 "$INSTDIR\edition.json" r
        FileRead $9 $8
        FileClose $9
        ${If} $8 == '{"edition":"cadre"}'
          StrCpy $eduEditionRole "cadre"
        ${ElseIf} $8 == '{"edition":"counselor"}'
          StrCpy $eduEditionRole "counselor"
        ${EndIf}
      ${EndIf}
    ${EndIf}
    ${If} $eduEditionRole != "cadre"
    ${AndIf} $eduEditionRole != "counselor"
      StrCpy $eduEditionRole "counselor"   ; 全新/静默全新：默认辅导员（与主进程兜底一致）
    ${EndIf}
    FileOpen $0 "$INSTDIR\edition.json" w
    ${If} $eduEditionRole == "cadre"
      FileWrite $0 '{"edition":"cadre"}'
    ${Else}
      FileWrite $0 '{"edition":"counselor"}'
    ${EndIf}
    FileClose $0

    ; A-1：按角色创建快捷方式；先清理两种旧入口，避免升级后同时残留。
    ; 静默更新不动快捷方式：统一包更新后 exe 名与角色都不变，原有角色快捷方式仍然有效；
    ; 交互安装（角色页刚选完）才按角色重建，并清理另一种角色的残留入口。
    ${IfNot} ${Silent}
      Delete "$DESKTOP\班干部工作平台.lnk"
      Delete "$DESKTOP\辅导员工作平台.lnk"
      Delete "$SMPROGRAMS\班干部工作平台.lnk"
      Delete "$SMPROGRAMS\辅导员工作平台.lnk"
      ${If} $eduEditionRole == "cadre"
        CreateShortCut "$DESKTOP\班干部工作平台.lnk" "$appExe" "" "$appExe" 0 "" "" ""
        CreateShortCut "$SMPROGRAMS\班干部工作平台.lnk" "$appExe" "" "$appExe" 0 "" "" ""
      ${Else}
        CreateShortCut "$DESKTOP\辅导员工作平台.lnk" "$appExe" "" "$appExe" 0 "" "" ""
        CreateShortCut "$SMPROGRAMS\辅导员工作平台.lnk" "$appExe" "" "$appExe" 0 "" "" ""
      ${EndIf}
    ${EndIf}
  !endif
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
  Var /GLOBAL eduPurgeStuck      ; "1" = 清理后仍有残留

  ; 少了这一句，这一页的中文标题与配色会不对，而且不报错
  !insertmacro MUI_UNPAGE_INIT
  UninstPage custom un.eduPurgePageCreate un.eduPurgePageLeave

  Function un.eduPurgePageCreate
    !insertmacro MUI_HEADER_TEXT "卸载 ${PRODUCT_NAME}" "程序与本机应用数据会一起清理"

    ; 1018 是这套安装程序里其余自定义页（安装模式页）用的同一块画布，300×160 单位左右
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    ${NSD_CreateLabel} 0u 0u 300u 80u "本次卸载会删除程序，并默认清理本机应用数据。$\r$\n$\r$\n清理范围包括学生/班级数据、谈话与心理记录、附件、备份、日志、缓存、授权、试用记录和下载的本地模型。$\r$\n$\r$\n    $APPDATA\${APP_FILENAME}$\r$\n$\r$\n如要保留，请先取消勾选，或返回应用做完整备份。"
    Pop $1

    ${NSD_CreateCheckbox} 0u 88u 300u 14u "删除本机全部应用数据（含授权、缓存、备份与本地模型），删后无法恢复"
    Pop $eduPurgeCheck
    ; 默认勾选：用户主动卸载时不在本机留下模型、缓存或授权残留
    ${NSD_SetState} $eduPurgeCheck ${BST_CHECKED}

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
    MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "确定要删除本机全部应用数据吗？$\r$\n$\r$\n学生/班级数据、附件、备份、授权、缓存和本地模型都会删除，删完无法恢复。$\r$\n只是想重装且要保留数据的话，请点「否」。$\r$\n$\r$\n    $APPDATA\${APP_FILENAME}" IDNO un_eduPurgeKeep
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
  !if "${PRODUCT_NAME}" == "教育工作台"
    Delete "$DESKTOP\班干部工作平台.lnk"
    Delete "$DESKTOP\辅导员工作平台.lnk"
    Delete "$SMPROGRAMS\班干部工作平台.lnk"
    Delete "$SMPROGRAMS\辅导员工作平台.lnk"
  !endif
  ${If} $eduPurgeUserData == "1"
    RMDir /r "$APPDATA\${APP_FILENAME}"
    RMDir "$APPDATA\${APP_FILENAME}"   ; 空壳也收掉（里面还有东西时这条会失败，正好留给下面查）
    RMDir /r "$LOCALAPPDATA\${APP_FILENAME}-updater"

    ; 统一包安装时只会写 edition.json 选择角色，APP_FILENAME 固定是 edu-workbench；
    ; 班委端实际 userData 是 class-cadre-workbench，必须显式一起清理。
    !if "${PRODUCT_NAME}" == "教育工作台"
      RMDir /r "$APPDATA\class-cadre-workbench"
      RMDir /r "$APPDATA\辅导员工作平台"
      RMDir /r "$APPDATA\班干部工作平台"
      RMDir /r "$APPDATA\教育工作台"
      RMDir /r "$LOCALAPPDATA\class-cadre-workbench-updater"
      RMDir /r "$LOCALAPPDATA\edu-workbench-updater"
    !endif
    !if "${PRODUCT_NAME}" == "班干部工作平台"
      RMDir /r "$APPDATA\班干部工作平台"
      RMDir /r "$LOCALAPPDATA\class-cadre-workbench-updater"
    !endif
    !if "${PRODUCT_NAME}" == "辅导员工作平台"
      RMDir /r "$APPDATA\辅导员工作平台"
      RMDir /r "$LOCALAPPDATA\edu-workbench-updater"
    !endif

    ; 删干净了没有？没干净就**说出来**，别一声不吭地当删过了
    StrCpy $eduPurgeStuck "0"
    ${If} ${FileExists} "$APPDATA\${APP_FILENAME}\*.*"
      StrCpy $eduPurgeStuck "1"
    ${EndIf}
    ${If} ${FileExists} "$LOCALAPPDATA\${APP_FILENAME}-updater\*.*"
      StrCpy $eduPurgeStuck "1"
    ${EndIf}
    !if "${PRODUCT_NAME}" == "教育工作台"
      ${If} ${FileExists} "$APPDATA\class-cadre-workbench\*.*"
        StrCpy $eduPurgeStuck "1"
      ${EndIf}
      ${If} ${FileExists} "$LOCALAPPDATA\class-cadre-workbench-updater\*.*"
        StrCpy $eduPurgeStuck "1"
      ${EndIf}
    !endif
    ${If} $eduPurgeStuck == "1"
      MessageBox MB_ICONEXCLAMATION "数据没有删干净。$\r$\n$\r$\n可能是「${PRODUCT_NAME}」还在运行，或者缓存/模型文件被别的程序占着。$\r$\n请重启电脑后，再手动删除：$\r$\n$\r$\n    $APPDATA\${APP_FILENAME}$\r$\n    $LOCALAPPDATA\${APP_FILENAME}-updater"
    ${EndIf}
  ${EndIf}
!macroend
