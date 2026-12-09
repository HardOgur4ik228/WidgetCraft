; WidgetCraft Graphite wizard. electron-builder still owns payload, updates and uninstall.
!include LogicLib.nsh
!include FileFunc.nsh
!include nsDialogs.nsh

LangString WcCloseInstalledApp 1033 "Close WidgetCraft running from the installation folder, then select Retry."
LangString WcCloseInstalledApp 1049 "Закройте WidgetCraft, запущенный из папки установки, и нажмите «Повтор»."

!macro customCheckAppRunning
  ; A running executable is write-locked by Windows. Check this installation only.
  StrCpy $1 0
  ${Do}
    System::Call 'kernel32::CreateFileW(w "$INSTDIR\${APP_EXECUTABLE_FILENAME}", i 0x40000000, i 7, p 0, i 3, i 0, p 0) p .r0 ?e'
    Pop $2
    ${If} $0 != -1
      System::Call 'kernel32::CloseHandle(p r0)'
      ${Break}
    ${EndIf}
    ${If} $2 != 32 ; ERROR_SHARING_VIOLATION
    ${AndIf} $2 != 33 ; ERROR_LOCK_VIOLATION
    ${AndIf} $2 != 1224 ; ERROR_USER_MAPPED_FILE
      ${Break}
    ${EndIf}
    ${If} $1 == 0
      StrCpy $1 1
      Sleep 1000
    ${ElseIf} ${Silent}
      SetErrorLevel 32
      Quit
    ${Else}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(WcCloseInstalledApp)" IDRETRY +3
      SetErrorLevel 32
      Quit
    ${EndIf}
  ${Loop}
!macroend

!ifndef BUILD_UNINSTALLER
  !define MUI_BGCOLOR "1B2029"
  !define MUI_TEXTCOLOR "EDF2FB"
  !define MUI_INSTFILESPAGE_COLORS "EDF2FB 1B2029"
  !define MUI_CUSTOMFUNCTION_GUIINIT GraphiteGui

  !define WC_BG "1B2029"
  !define WC_RAIL "151A22"
  !define WC_INK "EDF2FB"
  !define WC_MUTED "AAB8CD"
  !define WC_ACCENT "BBCEFF"
  !define WC_FIELD "242C39"
  !define WC_LINE "343C4A"
  !define WC_RAIL_FILE "${__FILEDIR__}\graphite-rail.bmp"

  LangString WcCaption 1033 "WidgetCraft Setup"
  LangString WcCaption 1049 "Установка WidgetCraft"
  LangString WcWelcome 1033 "Install WidgetCraft"
  LangString WcWelcome 1049 "Установите WidgetCraft"
  LangString WcDescription 1033 "Build and test Scriptable widgets on Windows. The editor and preview run locally."
  LangString WcDescription 1049 "Пишите и проверяйте виджеты Scriptable на Windows. Редактор и предпросмотр работают локально."
  LangString WcForUser 1033 "Installs for your Windows account"
  LangString WcForUser 1049 "Для текущей учётной записи"
  LangString WcIncluded 1033 "Everything you need is included"
  LangString WcIncluded 1049 "Всё необходимое уже в установщике"
  LangString WcStepStart 1033 "Start"
  LangString WcStepStart 1049 "Старт"
  LangString WcStepOptions 1033 "Options"
  LangString WcStepOptions 1049 "Параметры"
  LangString WcStepDone 1033 "Done"
  LangString WcStepDone 1049 "Готово"
  LangString WcOptions 1033 "Installation options"
  LangString WcOptions 1049 "Параметры установки"
  LangString WcDirectory 1033 "Application folder"
  LangString WcDirectory 1049 "Папка приложения"
  LangString WcBrowse 1033 "Browse…"
  LangString WcBrowse 1049 "Обзор…"
  LangString WcBrowsePrompt 1033 "Choose a location for WidgetCraft"
  LangString WcBrowsePrompt 1049 "Выберите папку для WidgetCraft"
  LangString WcDesktop 1033 "Create a desktop shortcut"
  LangString WcDesktop 1049 "Ярлык на рабочем столе"
  LangString WcNext 1033 "&Next"
  LangString WcNext 1049 "&Далее"
  LangString WcBack 1033 "&Back"
  LangString WcBack 1049 "&Назад"
  LangString WcCancel 1033 "Cancel"
  LangString WcCancel 1049 "Отмена"
  LangString WcInstall 1033 "&Install"
  LangString WcInstall 1049 "&Установить"
  LangString WcFinish 1033 "&Finish"
  LangString WcFinish 1049 "&Готово"
  LangString WcReady 1033 "WidgetCraft is ready"
  LangString WcReady 1049 "WidgetCraft готов к запуску"
  LangString WcReadyDetails 1033 "Open WidgetCraft now or launch it later from Start."
  LangString WcReadyDetails 1049 "Откройте WidgetCraft сейчас или запустите его позже из меню «Пуск»."
  LangString WcLaunch 1033 "Launch WidgetCraft"
  LangString WcLaunch 1049 "Запустить WidgetCraft"
  LangString WcInvalidPath 1033 "Enter a full folder path on a local disk, or choose Browse."
  LangString WcInvalidPath 1049 "Введите полный путь к папке на локальном диске или нажмите «Обзор»."
  LangString WcNonemptyPath 1033 "Choose a new or empty folder. Existing WidgetCraft installations can be updated in place."
  LangString WcNonemptyPath 1049 "Выберите новую или пустую папку. Уже установленный WidgetCraft можно обновить в его папке."

  Var wcDialog
  Var wcHeadingFont
  Var wcStep
  Var wcBitmap
  Var wcDirectoryField
  Var wcPendingDirectory
  Var wcDesktopCheckbox
  Var wcDesktopChoice
  Var wcLaunchCheckbox

  !macro customWelcomePage
    Caption "$(WcCaption)"
    BrandingText " "
    Page custom GraphiteWelcome
  !macroend

  !macro customInstallMode
    ; New interactive installs use the approved per-user flow. Leave the builder's
    ; explicit /allusers choice and previously installed machine mode intact.
    ${If} $installMode != "all"
    ${AndIf} $hasPerMachineInstallation != "1"
      StrCpy $isForceCurrentInstall "1"
    ${EndIf}
  !macroend

  !macro customPageAfterChangeDir
    Page custom GraphiteOptions GraphiteOptionsLeave
  !macroend

  !macro customFinishPage
    Page custom GraphiteFinish GraphiteFinishLeave
  !macroend

  !macro customInstall
    ${If} $wcDesktopChoice == "${BST_UNCHECKED}"
    ${OrIf} ${isNoDesktopShortcut}
      Delete "$newDesktopLink"
    ${EndIf}
  !macroend

  !macro WcHeading TEXT
    ${NSD_CreateLabel} 125u 18u 184u 39u "${TEXT}"
    Pop $0
    SetCtlColors $0 ${WC_INK} ${WC_BG}
    SendMessage $0 ${WM_SETFONT} $wcHeadingFont 1
  !macroend

  !macro WcStep INDEX Y TEXT
    ${NSD_CreateLabel} 13u ${Y} 11u 13u " ${INDEX}"
    Pop $0
    ${If} $wcStep == "${INDEX}"
      SetCtlColors $0 122347 ${WC_ACCENT}
    ${Else}
      SetCtlColors $0 ${WC_MUTED} ${WC_BG}
    ${EndIf}
    ${NSD_CreateLabel} 30u ${Y} 72u 13u "${TEXT}"
    Pop $0
    ${If} $wcStep == "${INDEX}"
      SetCtlColors $0 ${WC_ACCENT} ${WC_BG}
    ${Else}
      SetCtlColors $0 ${WC_MUTED} ${WC_BG}
    ${EndIf}
  !macroend

  !macro customHeader
  Function GraphiteGui
    SetAutoClose true
    StrCpy $wcDesktopChoice "${BST_CHECKED}"
    CreateFont $wcHeadingFont "Segoe UI" 16 650
    SetCtlColors $HWNDPARENT ${WC_INK} ${WC_RAIL}
    SetCtlColors $mui.Branding.Background /BRANDING ${WC_MUTED} ${WC_RAIL}
    ShowWindow $mui.Branding.Text ${SW_HIDE}
    ShowWindow $mui.Line.Standard ${SW_HIDE}
    ShowWindow $mui.Line.FullWindow ${SW_HIDE}
    System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4) i .r0'
    ${If} $0 != 0
      System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 19, *i 1, i 4) i'
    ${EndIf}
    System::Call 'uxtheme::SetWindowTheme(p $mui.Button.Next, w "DarkMode_Explorer", p 0) i'
    System::Call 'uxtheme::SetWindowTheme(p $mui.Button.Back, w "DarkMode_Explorer", p 0) i'
    System::Call 'uxtheme::SetWindowTheme(p $mui.Button.Cancel, w "DarkMode_Explorer", p 0) i'
    InitPluginsDir
    File /oname=$PLUGINSDIR\graphite-rail.bmp "${WC_RAIL_FILE}"
  FunctionEnd

  Function GraphiteFrame
    nsDialogs::Create 1044
    Pop $wcDialog
    ${If} $wcDialog == "error"
      Abort
    ${EndIf}
    SetCtlColors $wcDialog ${WC_INK} ${WC_BG}
    SetCtlColors $HWNDPARENT ${WC_INK} ${WC_RAIL}
    ShowWindow $mui.Line.FullWindow ${SW_HIDE}

    ${NSD_CreateLabel} 109u 0u 1u 100% ""
    Pop $0
    SetCtlColors $0 ${WC_LINE} ${WC_LINE}

    ${NSD_CreateBitmap} 9u 12u 91u 88u ""
    Pop $1
    ${NSD_SetStretchedImage} $1 "$PLUGINSDIR\graphite-rail.bmp" $wcBitmap

    !insertmacro WcStep "1" 115u "$(WcStepStart)"
    !insertmacro WcStep "2" 136u "$(WcStepOptions)"
    !insertmacro WcStep "3" 157u "$(WcStepDone)"
    ${NSD_CreateLabel} 13u 178u 88u 11u "Windows x64"
    Pop $0
    SetCtlColors $0 ${WC_MUTED} ${WC_BG}
    SendMessage $mui.Button.Back ${WM_SETTEXT} 0 "STR:$(WcBack)"
    SendMessage $mui.Button.Cancel ${WM_SETTEXT} 0 "STR:$(WcCancel)"
  FunctionEnd

  Function GraphiteShow
    nsDialogs::Show
    ${If} $wcBitmap != 0
      System::Call 'gdi32::DeleteObject(p $wcBitmap) i'
      StrCpy $wcBitmap 0
    ${EndIf}
  FunctionEnd

  Function GraphiteWelcome
    StrCpy $wcStep "1"
    Call GraphiteFrame
    !insertmacro WcHeading "$(WcWelcome)"
    ${NSD_CreateLabel} 125u 52u 171u 40u "$(WcDescription)"
    Pop $0
    SetCtlColors $0 ${WC_MUTED} ${WC_BG}

    ${NSD_CreateLabel} 125u 105u 171u 36u "$(WcForUser)$\r$\n$\r$\n$(WcIncluded)"
    Pop $0
    SetCtlColors $0 ${WC_INK} ${WC_BG}

    SendMessage $mui.Button.Next ${WM_SETTEXT} 0 "STR:$(WcNext)"
    Call GraphiteShow
  FunctionEnd

  Function GraphiteOptions
    ${If} ${isUpdated}
      Abort
    ${EndIf}
    StrCpy $wcStep "2"
    Call GraphiteFrame
    !insertmacro WcHeading "$(WcOptions)"
    ${NSD_CreateLabel} 125u 62u 171u 13u "$(WcDirectory)"
    Pop $0
    SetCtlColors $0 ${WC_MUTED} ${WC_BG}
    ${If} $wcPendingDirectory == ""
      StrCpy $wcPendingDirectory "$INSTDIR"
    ${EndIf}
    ${NSD_CreateDirRequest} 125u 78u 130u 14u "$wcPendingDirectory"
    Pop $wcDirectoryField
    SetCtlColors $wcDirectoryField ${WC_INK} ${WC_FIELD}
    ${NSD_CreateButton} 259u 77u 47u 16u "$(WcBrowse)"
    Pop $0
    System::Call 'uxtheme::SetWindowTheme(p r0, w "DarkMode_Explorer", p 0) i'
    ${NSD_OnClick} $0 GraphiteBrowse

    ${NSD_CreateCheckbox} 125u 111u 170u 14u "$(WcDesktop)"
    Pop $wcDesktopCheckbox
    SetCtlColors $wcDesktopCheckbox ${WC_INK} ${WC_BG}
    System::Call 'uxtheme::SetWindowTheme(p $wcDesktopCheckbox, w "", w "") i'
    ${NSD_SetState} $wcDesktopCheckbox $wcDesktopChoice
    GetFunctionAddress $0 GraphiteRemember
    nsDialogs::OnBack $0
    SendMessage $mui.Button.Next ${WM_SETTEXT} 0 "STR:$(WcInstall)"
    Call GraphiteShow
  FunctionEnd

  Function GraphiteBrowse
    Pop $0
    ${NSD_GetText} $wcDirectoryField $0
    nsDialogs::SelectFolderDialog "$(WcBrowsePrompt)" "$0"
    Pop $0
    ${If} $0 != "error"
    ${AndIf} $0 != ""
      ${GetFileName} "$0" $1
      ${If} $1 != "${APP_FILENAME}"
        StrCpy $0 "$0\${APP_FILENAME}"
      ${EndIf}
      ${NSD_SetText} $wcDirectoryField "$0"
    ${EndIf}
  FunctionEnd

  Function GraphiteRemember
    ${NSD_GetText} $wcDirectoryField $wcPendingDirectory
    ${NSD_GetState} $wcDesktopCheckbox $wcDesktopChoice
  FunctionEnd

  Function GraphiteOptionsLeave
    Call GraphiteRemember
    ; Only absolute local paths. Never replace arbitrary files or populated folders.
    StrCpy $0 "$wcPendingDirectory"
    StrCpy $1 "$0" 2 1
    ${If} $1 != ":\"
      Goto invalid
    ${EndIf}
    System::Call 'kernel32::GetFullPathNameW(w r0, i ${NSIS_MAX_STRLEN}, w .r1, p 0) i .r2'
    ${If} $2 <= 0
    ${OrIf} $2 >= ${NSIS_MAX_STRLEN}
      Goto invalid
    ${EndIf}
    System::Call 'shlwapi::PathIsRootW(w r1) i .r2'
    ${If} $2 != 0
      Goto invalid
    ${EndIf}
    StrCpy $2 "$1" 3
    System::Call 'kernel32::GetDriveTypeW(w r2) i .r3'
    ${If} $3 != 2
    ${AndIf} $3 != 3
      Goto invalid
    ${EndIf}
    ${If} $1 == $perUserInstallationFolder
    ${OrIf} $1 == $perMachineInstallationFolder
      Goto accepted
    ${EndIf}
    System::Call 'kernel32::GetFileAttributesW(w r1) i .r2 ?e'
    Pop $3
    ${If} $2 == -1
      ${If} $3 == 2
      ${OrIf} $3 == 3
        Goto accepted
      ${EndIf}
      Goto invalid
    ${EndIf}
    IntOp $3 $2 & 0x10
    ${If} $3 == 0
      Goto nonempty
    ${EndIf}
    IntOp $3 $2 & 0x400
    ${If} $3 != 0
      Goto nonempty
    ${EndIf}
    FindFirst $2 $3 "$1\*.*"
    ${DoWhile} $3 != ""
      ${If} $3 != "."
      ${AndIf} $3 != ".."
        FindClose $2
        Goto nonempty
      ${EndIf}
      ClearErrors
      FindNext $2 $3
      ${If} ${Errors}
        ${Break}
      ${EndIf}
    ${Loop}
    FindClose $2
  accepted:
    StrCpy $INSTDIR "$1"
    Return
  invalid:
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(WcInvalidPath)"
    Abort
  nonempty:
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(WcNonemptyPath)"
    Abort
  FunctionEnd

  Function GraphiteFinish
    StrCpy $wcStep "3"
    Call GraphiteFrame
    !insertmacro WcHeading "$(WcReady)"
    ${NSD_CreateLabel} 125u 63u 171u 37u "$(WcReadyDetails)"
    Pop $0
    SetCtlColors $0 ${WC_MUTED} ${WC_BG}
    ${NSD_CreateCheckbox} 125u 111u 171u 14u "$(WcLaunch)"
    Pop $wcLaunchCheckbox
    SetCtlColors $wcLaunchCheckbox ${WC_INK} ${WC_BG}
    System::Call 'uxtheme::SetWindowTheme(p $wcLaunchCheckbox, w "", w "") i'
    ${NSD_SetState} $wcLaunchCheckbox ${BST_CHECKED}
    SendMessage $mui.Button.Next ${WM_SETTEXT} 0 "STR:$(WcFinish)"
    ShowWindow $mui.Button.Back ${SW_HIDE}
    ShowWindow $mui.Button.Cancel ${SW_HIDE}
    Call GraphiteShow
  FunctionEnd

  Function GraphiteFinishLeave
    ${NSD_GetState} $wcLaunchCheckbox $0
    ${If} $0 == "${BST_CHECKED}"
      StrCpy $1 ""
      ${If} ${isUpdated}
        StrCpy $1 "--updated"
      ${EndIf}
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
    ${EndIf}
  FunctionEnd
  !macroend
!endif
