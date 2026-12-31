# Yayına hazır sürüm: derler, imzalar, dist\v<sürüm> klasörüne koyar. Hiçbir şey yayımlamaz.
#
#   POS_<sürüm>_x64-setup.exe   kurulum dosyası
#   latest.json                 uygulamanın Güncelle düğmesinin okuduğu dosya
#   SHA256SUMS.txt              indirilen dosyayı denetlemek isteyenler için
#
# Sürüm numarası src-tauri\Cargo.toml dosyasından gelir. Yayımlarken GitHub'da v<sürüm>
# etiketiyle bir sürüm açılır ve klasördeki dosyaların hepsi eklenir.
param([string]$Notes = '')

$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\signing.ps1"
$root = Split-Path $PSScriptRoot
$manifest = Get-Content "$root\src-tauri\Cargo.toml" -Raw -Encoding utf8
$version = [regex]::Match($manifest, '(?m)^version = "([^"]+)"').Groups[1].Value
$repository = [regex]::Match($manifest, '(?m)^repository = "([^"]+)"').Groups[1].Value

$env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content $UpdaterKey -Raw).Trim()
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ConvertTo-PlainText (Get-SigningPassword)
Push-Location "$root\src-tauri"
try {
    cargo tauri build --ci --config tauri.release.conf.json
    if ($LASTEXITCODE -ne 0) { throw 'Derleme başarısız.' }
} finally {
    Pop-Location
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY, Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD
}

$built = Get-Item "$root\src-tauri\target\release\bundle\nsis\*_${version}_x64-setup.exe"
$dist = New-Item -ItemType Directory -Force "$root\dist\v$version"
$setup = "POS_${version}_x64-setup.exe"
Copy-Item $built "$dist\$setup" -Force

$utf8 = New-Object Text.UTF8Encoding $false
$latest = [ordered]@{
    version   = $version
    notes     = $Notes
    pub_date  = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
    platforms = [ordered]@{
        'windows-x86_64' = [ordered]@{
            signature = (Get-Content "$($built.FullName).sig" -Raw).Trim()
            url       = "$repository/releases/download/v$version/$setup"
        }
    }
}
[IO.File]::WriteAllText("$dist\latest.json", ($latest | ConvertTo-Json -Depth 5), $utf8)
$sum = (Get-FileHash "$dist\$setup" -Algorithm SHA256).Hash.ToLower()
[IO.File]::WriteAllText("$dist\SHA256SUMS.txt", "$sum  $setup`n", $utf8)
Get-ChildItem $dist | Select-Object Name, Length
