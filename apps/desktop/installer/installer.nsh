; Cafe ERP installer hooks (Slice 1.3, CR-002). Included by electron-builder's NSIS template.
; ADR-019: MongoDB is never bundled, downloaded or installed by this setup. It is a prerequisite.

!define CAFE_MONGO_URL "https://www.mongodb.com/try/download/community"
!define CAFE_PROVISION '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "$INSTDIR\resources\store-node\provision.cjs"'

; Security review M1: setup runs elevated but inherits the user's environment. Clear every variable
; that could redirect it (which mongod to register, where data lives, Node options), then set only
; what the Store Node CLIs need.
!macro CAFE_CLEAN_ENV
  System::Call 'Kernel32::SetEnvironmentVariable(t "CAFE_ERP_MONGOD_PATH", n)'
  System::Call 'Kernel32::SetEnvironmentVariable(t "CAFE_ERP_DATA_DIR", n)'
  System::Call 'Kernel32::SetEnvironmentVariable(t "NODE_OPTIONS", n)'
  System::Call 'Kernel32::SetEnvironmentVariable(t "NODE_PATH", n)'
  System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t "1")'
!macroend

; The Store Node runs as SYSTEM from this install folder ("Cafe ERP.exe" as Node). electron-builder's
; "app is running" check cannot close a SYSTEM process, so stop it first: on re-install/upgrade and
; on uninstall. Only the SYSTEM-owned instance is touched; a user's open window is left to the
; standard prompt.
!macro CAFE_STOP_STORE_NODE
  nsExec::Exec '"$SYSDIR\schtasks.exe" /End /TN "\CafeERP\StoreNode"'
  Pop $0
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "${APP_EXECUTABLE_FILENAME}" /FI "USERNAME eq NT AUTHORITY\SYSTEM"'
  Pop $0
  Sleep 1000
!macroend

; First install only: the recovery passphrase that encrypts the recovery kit (CR-004). It is handed
; to provisioning in this process's environment, never on a command line or in a file, and cleared
; right after. Silent installs read CAFE_ERP_RECOVERY_PASSPHRASE from the caller's environment.
!ifndef BUILD_UNINSTALLER
!include nsDialogs.nsh
!include LogicLib.nsh
Var CafePass1
Var CafePass2

Function CafePassPageCreate
  ReadEnvStr $1 PROGRAMDATA ; this page runs before setup switches to the all-users context
  IfFileExists "$1\CafeERP\config\backup.key" 0 +2
    Abort ; re-install or upgrade: the key and its kit already exist
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 0 0 100% 52u "Choose a recovery passphrase (at least 12 characters).$\r$\n$\r$\nIt encrypts the recovery kit that lets you restore backups on another computer. Cafe ERP does not store it anywhere: write it down and keep it apart from the kit. Without both, backups cannot be restored elsewhere."
  Pop $0
  ${NSD_CreatePassword} 0 56u 100% 12u ""
  Pop $CafePass1
  ${NSD_CreateLabel} 0 74u 100% 10u "Type it again:"
  Pop $0
  ${NSD_CreatePassword} 0 86u 100% 12u ""
  Pop $CafePass2
  nsDialogs::Show
FunctionEnd

Function CafePassPageLeave
  ${NSD_GetText} $CafePass1 $0
  ${NSD_GetText} $CafePass2 $1
  StrLen $2 $0
  ${If} $2 < 12
    MessageBox MB_OK|MB_ICONEXCLAMATION "The recovery passphrase must be at least 12 characters."
    Abort
  ${EndIf}
  ${IfNot} $0 S== $1
    MessageBox MB_OK|MB_ICONEXCLAMATION "The two passphrases differ."
    Abort
  ${EndIf}
  System::Call 'Kernel32::SetEnvironmentVariable(t "CAFE_ERP_RECOVERY_PASSPHRASE", t r0)'
  StrCpy $0 ""
  StrCpy $1 ""
FunctionEnd
!endif

!macro customPageAfterChangeDir
  Page custom CafePassPageCreate CafePassPageLeave
!macroend

!macro customUnInit
  !insertmacro CAFE_STOP_STORE_NODE
!macroend

; Replaces electron-builder's running-app check (which runs before customUnInit in a silent
; uninstall and cannot close a SYSTEM process). First stop the SYSTEM Store Node, then handle a
; desktop window the same way the default does: ask (OK by default when silent) and close it.
!macro customCheckAppRunning
  !insertmacro CAFE_STOP_STORE_NODE
  nsExec::ExecToStack '"$SYSDIR\cmd.exe" /c ""$SYSDIR\tasklist.exe" /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /NH | "$SYSDIR\find.exe" /I "${APP_EXECUTABLE_FILENAME}""'
  Pop $0
  Pop $1
  StrCmp $0 "0" 0 cafe_app_closed
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "Cafe ERP is open. Click OK to close it and continue." /SD IDOK IDOK cafe_app_kill
    Quit
  cafe_app_kill:
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "${APP_EXECUTABLE_FILENAME}"'
    Pop $0
    Sleep 1000
  cafe_app_closed:
!macroend

; Before anything is copied: is an official MongoDB Community Server 7.0+ installed?
; Official installs live in %ProgramFiles%\MongoDB\Server\<major.minor>\bin\mongod.exe.
; Provisioning re-checks the real `mongod --version` after files are copied.
!macro customInit
  StrCpy $R9 "0"
  ClearErrors
  FindFirst $R0 $R1 "$PROGRAMFILES64\MongoDB\Server\*.*"
  cafe_mdb_loop:
    IfErrors cafe_mdb_done
    StrCmp $R1 "" cafe_mdb_done
    StrCmp $R1 "." cafe_mdb_next
    StrCmp $R1 ".." cafe_mdb_next
    IfFileExists "$PROGRAMFILES64\MongoDB\Server\$R1\bin\mongod.exe" 0 cafe_mdb_next
    IntOp $R2 $R1 + 0 ; "7.0" -> 7
    IntCmp $R2 7 cafe_mdb_found cafe_mdb_next cafe_mdb_found
  cafe_mdb_next:
    ClearErrors
    FindNext $R0 $R1
    Goto cafe_mdb_loop
  cafe_mdb_found:
    StrCpy $R9 "1"
  cafe_mdb_done:
  FindClose $R0
  StrCmp $R9 "1" cafe_mdb_ok
    MessageBox MB_YESNO|MB_ICONEXCLAMATION "MONGO_PREREQUISITE_MISSING$\r$\n$\r$\nCafe ERP needs MongoDB Community Server 7.0 or later, installed from MongoDB's official download page. Cafe ERP does not download or install MongoDB for you.$\r$\n$\r$\nOpen the official download page now? Run this setup again after installing MongoDB." /SD IDNO IDNO cafe_mdb_quit
    ExecShell "open" "${CAFE_MONGO_URL}"
  cafe_mdb_quit:
    SetErrorLevel 78
    Quit
  cafe_mdb_ok:
  !insertmacro CAFE_STOP_STORE_NODE
!macroend

; After files are copied: provision MongoDB (Windows service), users, configs, backup key,
; recovery kit and the Store Node task. Re-running setup is safe and keeps data and secrets.
!macro customInstall
  !insertmacro CAFE_CLEAN_ENV
  nsExec::ExecToLog '${CAFE_PROVISION} --service --store-node-command "$INSTDIR\resources\store-node\store-node.cmd" --log "$TEMP\cafe-erp-setup.log"'
  Pop $0
  System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", n)'
  System::Call 'Kernel32::SetEnvironmentVariable(t "CAFE_ERP_RECOVERY_PASSPHRASE", n)'
  StrCmp $0 "0" cafe_prov_ok
    MessageBox MB_OK|MB_ICONSTOP "Cafe ERP could not prepare its database (exit code $0). The setup details list the typed error. Nothing was deleted; fix the cause and run setup again." /SD IDOK
    SetErrorLevel 3
    Abort
  cafe_prov_ok:
  IfFileExists "$APPDATA\CafeERP\config\RECOVERY-KIT-store-this-off-the-machine.json" 0 cafe_kit_done
    MessageBox MB_OK|MB_ICONINFORMATION "IMPORTANT: your backup recovery kit is at$\r$\n$APPDATA\CafeERP\config\RECOVERY-KIT-store-this-off-the-machine.json$\r$\n$\r$\nIt is encrypted with your recovery passphrase. Leave it here until you have created the owner account in Cafe ERP: the app adds the owner recovery code to it. Then copy it to a USB drive, keep it away from this computer, and delete it here. Keep the passphrase apart from the kit: without both, backups cannot be restored on another computer." /SD IDOK
  cafe_kit_done:
!macroend

; Uninstall: remove the Store Node task and the MongoDB service. Data is kept unless the user
; explicitly chooses to delete it, or passes /PURGE to a silent uninstall. Upgrades (--updated)
; stop and re-register the services but never ask about data.
!macro customUnInstall
  StrCpy $R8 ""
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/PURGE" $R1
  IfErrors 0 cafe_un_purge
  ClearErrors
  ${GetOptions} $R0 "--updated" $R1
  IfErrors 0 cafe_un_upgrade
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Also delete ALL Cafe ERP data on this computer (database, backups, logs, keys)?$\r$\n$\r$\nThis cannot be undone. Choose No to keep your data." /SD IDNO IDNO cafe_un_run
  cafe_un_purge:
    StrCpy $R8 "--purge"
    Goto cafe_un_run
  cafe_un_upgrade:
    StrCpy $R8 "--upgrade"
  cafe_un_run:
  !insertmacro CAFE_CLEAN_ENV
  nsExec::ExecToLog '${CAFE_PROVISION} --uninstall $R8'
  Pop $0
  System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", n)'
!macroend
