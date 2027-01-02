# release.ps1'in hazırladığı sürümü yayımlar: v<sürüm> etiketini ve imzalı dosyaları GitHub'a gönderir.
# Sürümü .github\workflows\release.yml açar, elle dosya yüklemek gerekmez.
#
# Dosyalar geçici paket/v<sürüm> dalıyla gider; iş akışı yayımladıktan sonra dalı siler. Sürüm sayfasındaki
# metin dist\v<sürüm>-notlar.md dosyasından, o yoksa release.ps1'e verilen -Notes yazısından gelir.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path $PSScriptRoot
$manifest = Get-Content "$root\src-tauri\Cargo.toml" -Raw -Encoding utf8
$version = [regex]::Match($manifest, '(?m)^version = "([^"]+)"').Groups[1].Value
$repository = [regex]::Match($manifest, '(?m)^repository = "([^"]+)"').Groups[1].Value
$tag = "v$version"
$dist = "$root\dist\$tag"
$files = "$dist\POS_${version}_x64-setup.exe", "$dist\latest.json", "$dist\SHA256SUMS.txt"

function Invoke-Git {
    $output = & git -C $root @args
    if ($LASTEXITCODE -ne 0) { throw "git $($args[0]) başarısız." }
    $output
}

foreach ($file in $files) {
    if (-not (Test-Path $file)) { throw "$file yok. Önce scripts\release.ps1 çalıştırılmalı." }
}
if (Invoke-Git status --porcelain) { throw 'Kaydedilmemiş değişiklik var. Etiket, gönderilmiş koda işaret etmeli.' }
Invoke-Git fetch --quiet origin
& git -C $root merge-base --is-ancestor HEAD origin/main
if ($LASTEXITCODE -ne 0) { throw 'Son kayıtlar GitHub''daki main dalında değil. Önce: git push' }
if (Invoke-Git ls-remote origin "refs/tags/$tag") {
    throw "$tag etiketi zaten gönderilmiş. Yeni sürüm için src-tauri\Cargo.toml içindeki numarayı yükselt."
}

# Paket, çalışma klasörüne ve dallara dokunmadan, kendi başına duran bir kayıt olarak hazırlanır.
$temp = New-Item -ItemType Directory (Join-Path ([IO.Path]::GetTempPath()) "pos-$([Guid]::NewGuid())")
try {
    if (Test-Path "$dist-notlar.md") {
        Copy-Item "$dist-notlar.md" "$temp\notes.md"
    } else {
        $latest = Get-Content "$dist\latest.json" -Raw -Encoding utf8 | ConvertFrom-Json
        [IO.File]::WriteAllText("$temp\notes.md", $latest.notes, (New-Object Text.UTF8Encoding $false))
    }
    $env:GIT_INDEX_FILE = "$temp\index"
    foreach ($file in $files + "$temp\notes.md") {
        $blob = Invoke-Git hash-object -w --no-filters $file
        Invoke-Git update-index --add --cacheinfo "100644,$blob,$(Split-Path $file -Leaf)"
    }
    $package = Invoke-Git commit-tree (Invoke-Git write-tree) -m "Package of $tag"
} finally {
    Remove-Item Env:GIT_INDEX_FILE -ErrorAction SilentlyContinue
    Remove-Item $temp -Recurse -Force
}

Invoke-Git tag --force $tag
Invoke-Git push --atomic origin "${package}:refs/heads/paket/$tag" "refs/tags/$tag"

"$tag gönderildi, GitHub yayımlıyor..."
foreach ($attempt in 1..36) {
    Start-Sleep -Seconds 5
    try {
        Invoke-WebRequest "$repository/releases/download/$tag/latest.json" -UseBasicParsing | Out-Null
        "Yayında: $repository/releases/tag/$tag"
        return
    } catch [Net.WebException] { }
}
throw "$tag üç dakikadır yayımlanmadı. Ayrıntı: $repository/actions"
