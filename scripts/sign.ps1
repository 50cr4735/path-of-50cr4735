# Tek bir dosyayı uygulamanın sertifikasıyla imzalar. Tauri paketleyicisi her dosya için çağırır.
param([Parameter(Mandatory)][string]$File)

$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\signing.ps1"

$certificate = New-Object Security.Cryptography.X509Certificates.X509Certificate2 $CodeCertificate, (Get-SigningPassword)
$common = @{ FilePath = $File; Certificate = $certificate; HashAlgorithm = 'SHA256' }
# Zaman damgası, sertifikanın süresi dolsa da imzayı geçerli tutar. İnternet yoksa damgasız imzalanır.
$result = Set-AuthenticodeSignature @common -TimestampServer 'http://timestamp.digicert.com' -ErrorAction SilentlyContinue
if (-not $result.TimeStamperCertificate) { $result = Set-AuthenticodeSignature @common }

# Kendinden imzalı sertifikada durum "UnknownError"dır (kök güvenilir değil); önemli olan imzanın yazılmış olması.
$written = Get-AuthenticodeSignature $File
if ($written.SignerCertificate.Thumbprint -ne $certificate.Thumbprint -or $written.Status -in 'HashMismatch', 'NotSigned') {
    throw "İmzalanamadı: $File ($($written.Status))"
}
$certificate.Dispose()
