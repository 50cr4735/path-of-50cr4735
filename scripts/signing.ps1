# Ortak: anahtarların yeri ve parolanın okunması. Diğer betikler bunu yükler.
$SigningDir = if ($env:POS_SIGNING_DIR) { $env:POS_SIGNING_DIR } else { Join-Path $HOME '.tauri' }
$UpdaterKey = Join-Path $SigningDir 'pos-updater.key'
$CodeCertificate = Join-Path $SigningDir 'pos-codesign.pfx'
$SecretFile = Join-Path $SigningDir 'pos-signing.secret'

# Parola DPAPI ile saklanır: yalnızca bu Windows hesabı, yalnızca bu bilgisayarda açabilir.
function Get-SigningPassword {
    if (-not (Test-Path $SecretFile)) { throw "İmza anahtarı yok. Önce scripts\keys.ps1 betiğini çalıştır." }
    Get-Content $SecretFile -Raw | ForEach-Object { $_.Trim() } | ConvertTo-SecureString
}

function ConvertTo-PlainText([securestring]$Secret) {
    (New-Object System.Net.NetworkCredential('', $Secret)).Password
}
