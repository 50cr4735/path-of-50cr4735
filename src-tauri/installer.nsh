; Kurulum betiğine ekler (tauri.conf.json > bundle.windows.nsis.installerHooks).
;
; Windows Gezgini bir programın simgesini belleğinde tutar: güncellemeyle program dosyası
; değişse de kısayol eski logoyu gösterir, yenileme bildirimlerinin hiçbiri bunu değiştirmez.
; Kısayollar bu yüzden simgeyi ayrı bir dosyadan alır. Logo değişirse bu dosyanın adı da
; değişmeli ki Gezgin yenisini okusun.
!define LOGOFILE "logo-3.ico"

; Kısayol bu kurulumun programını gösteriyorsa simgesini LOGOFILE yapar.
!macro LogoShortcut shortcut
  !insertmacro IsShortcutTarget "${shortcut}" "$INSTDIR\${MAINBINARYNAME}.exe"
  Pop $0
  ${If} $0 = 1
    !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
    ${If} $0 P<> 0
      ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}",.r1)'
      ${If} $1 P<> 0
        Push "${shortcut}"
        ${IPersistFile::Load} $1 '(s, ${STGM_READWRITE})'
        Push "$INSTDIR\${LOGOFILE}"
        ${IShellLink::SetIconLocation} $0 '(s, 0)'
        Push "${shortcut}"
        ${IPersistFile::Save} $1 '(s,1)'
        ${IUnknown::Release} $1 ""
      ${EndIf}
      ${IUnknown::Release} $0 ""
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  File "/oname=$INSTDIR\${LOGOFILE}" "${INSTALLERICON}"
  ; Önceki logonun dosyası.
  Delete "$INSTDIR\logo-2.ico"
  !insertmacro LogoShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk"
  !insertmacro LogoShortcut "$DESKTOP\${PRODUCTNAME}.lnk"
  !insertmacro LogoShortcut "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\${PRODUCTNAME}.lnk"
!macroend

; Masaüstü kısayolu son sayfada yeniden oluşturulur, simgesini ondan sonra alır.
!macro NSIS_HOOK_PREFINISHPAGE
  !undef MUI_FINISHPAGE_SHOWREADME_FUNCTION
  !define MUI_FINISHPAGE_SHOWREADME_FUNCTION DesktopShortcutWithLogo

  Function DesktopShortcutWithLogo
    Call CreateOrUpdateDesktopShortcut
    !insertmacro LogoShortcut "$DESKTOP\${PRODUCTNAME}.lnk"
  FunctionEnd
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  Delete "$INSTDIR\${LOGOFILE}"
!macroend
