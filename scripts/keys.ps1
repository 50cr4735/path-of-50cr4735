# Uygulamanın iki imza anahtarını oluşturur. Var olan anahtarların üzerine yazmaz.
#
#   pos-updater.key    Güncellemeleri imzalar. Açık yarısı uygulamanın içindedir; bu dosya
#                      kaybolursa kurulu uygulamalara bir daha güncelleme gönderilemez.
#   pos-codesign.pfx   POS.exe ile kurulum dosyasını imzalar (Authenticode, kendinden imzalı).
#   pos-signing.secret İkisinin parolası; yalnızca bu Windows hesabı açabilir.
#
# Yedek almak için: ilk iki dosyayı kopyala, sonra "keys.ps1 -CopyPassword" ile parolayı
# panoya alıp parola yöneticine kaydet. Bu dosyaları kimseyle paylaşma, depoya ekleme.
param([switch]$CopyPassword)

$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\signing.ps1"

if ($CopyPassword) {
    ConvertTo-PlainText (Get-SigningPassword) | Set-Clipboard
    Write-Host 'Parola panoya kopyalandı.'
    return
}

New-Item -ItemType Directory -Force $SigningDir | Out-Null

if (-not (Test-Path $SecretFile)) {
    if ((Test-Path $UpdaterKey) -or (Test-Path $CodeCertificate)) { throw "Anahtarlar var ama parola dosyası yok: $SecretFile" }
    $bytes = New-Object byte[] 30
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    $random.GetBytes($bytes)
    $random.Dispose()
    $text = [Convert]::ToBase64String($bytes).Replace('+', '-').Replace('/', '_')
    $text | ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $SecretFile -Encoding ascii
}
$password = Get-SigningPassword

if (Test-Path $UpdaterKey) { Write-Host "Zaten var: $UpdaterKey" } else {
    cargo tauri signer generate --ci -p (ConvertTo-PlainText $password) -w $UpdaterKey | Out-Null
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $UpdaterKey)) { throw 'Güncelleme anahtarı oluşturulamadı.' }
    Write-Host "Oluşturuldu: $UpdaterKey"
}

if (Test-Path $CodeCertificate) { Write-Host "Zaten var: $CodeCertificate" } else {
    $rsa = New-Object System.Security.Cryptography.RSACng 3072
    $request = New-Object System.Security.Cryptography.X509Certificates.CertificateRequest(
        'CN=50cr4735, O=Path of 50cr4735', $rsa,
        [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $usage = New-Object Security.Cryptography.OidCollection
    [void]$usage.Add((New-Object Security.Cryptography.Oid '1.3.6.1.5.5.7.3.3'))
    $x509 = 'System.Security.Cryptography.X509Certificates'
    $request.CertificateExtensions.Add((New-Object "$x509.X509BasicConstraintsExtension" $false, $false, 0, $true))
    $request.CertificateExtensions.Add((New-Object "$x509.X509KeyUsageExtension" 'DigitalSignature', $true))
    $request.CertificateExtensions.Add((New-Object "$x509.X509EnhancedKeyUsageExtension" $usage, $true))
    $request.CertificateExtensions.Add((New-Object "$x509.X509SubjectKeyIdentifierExtension" $request.PublicKey, $false))
    $certificate = $request.CreateSelfSigned([DateTimeOffset]::Now.AddDays(-1), [DateTimeOffset]::Now.AddYears(5))
    [IO.File]::WriteAllBytes($CodeCertificate, $certificate.Export('Pfx', $password))
    $rsa.Dispose()
    Write-Host "Oluşturuldu: $CodeCertificate"
}

# Klasördeki anahtarları bu hesaptan başkası okuyamasın.
foreach ($file in $UpdaterKey, $CodeCertificate, $SecretFile) {
    icacls $file /inheritance:r /grant:r "$($env:USERNAME):F" | Out-Null
}
