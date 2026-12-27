<#
.SYNOPSIS
    Automated Code Signing Setup & Signing Tool for Aetherium Launcher
.DESCRIPTION
    1. Generates a local Self-Signed Code Signing Certificate (RSA 2048 / SHA256) if not already created.
    2. Exports .pfx and .cer files to certs/ directory.
    3. Locates Windows SDK signtool.exe or uses PowerShell Set-AuthenticodeSignature.
    4. Signs release binaries (.exe and .msi) with timestamping (RFC 3161).
    5. Verifies and displays signature authenticity status.
#>

[CmdletBinding()]
param(
    [string]$CertName = "Aetherium Launcher Development",
    [string]$Password = "",
    [switch]$InstallToTrustedRoot,
    [switch]$SignOnly,
    [switch]$Help
)

$ErrorActionPreference = "Stop"

if ($Help) {
    Write-Host "Usage: .\scripts\setup-code-signing.ps1 [-CertName <name>] [-Password <pwd>] [-InstallToTrustedRoot] [-SignOnly] [-Help]"
    exit 0
}

function Write-Step {
    param([string]$Message)
    Write-Host "`n[Aetherium Signer] >>> $Message" -ForegroundColor Cyan
}

function Write-Success {
    param([string]$Message)
    Write-Host "[✓] $Message" -ForegroundColor Green
}

function Write-Warn {
    param([string]$Message)
    Write-Host "[!] $Message" -ForegroundColor Yellow
}

$RootDir = Split-Path -Parent $PSScriptRoot
if (-not $RootDir) { $RootDir = Get-Location }
$CertsDir = Join-Path $RootDir "certs"
$PfxPath = Join-Path $CertsDir "AetheriumLauncher-CodeSign.pfx"
$CerPath = Join-Path $CertsDir "AetheriumLauncher-CodeSign.cer"
$ReleaseDir = Join-Path $RootDir "src-tauri\target\release"
if (-not (Test-Path $ReleaseDir)) {
    $ReleaseDir = Join-Path $RootDir "release"
}

Write-Step "Checking certificate environment..."
if (-not (Test-Path $CertsDir)) {
    New-Item -ItemType Directory -Path $CertsDir -Force | Out-Null
}

if ([string]::IsNullOrWhiteSpace($Password)) {
    if (-not [string]::IsNullOrWhiteSpace($env:CODE_SIGN_PASSWORD)) {
        $Password = $env:CODE_SIGN_PASSWORD
    } elseif (-not (Test-Path $PfxPath)) {
        $bytes = New-Object byte[] 18
        [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
        $Password = [Convert]::ToBase64String($bytes)
        Write-Warn "Generated random PFX export password (save it now or pass -Password / CODE_SIGN_PASSWORD): $Password"
    } else {
        $prompted = Read-Host -Prompt "Enter password for existing PFX ($PfxPath)" -AsSecureString
        $Password = [System.Net.NetworkCredential]::new("", $prompted).Password
    }
}

# 1. Generate or verify Code Signing Certificate
if (-not (Test-Path $PfxPath)) {
    if ($SignOnly) {
        throw "SignOnly specified, but PFX certificate not found at $PfxPath"
    }
    Write-Step "Creating new Self-Signed Code Signing Certificate: '$CertName'..."
    
    $existingCert = Get-ChildItem -Path Cert:\CurrentUser\My -CodeSigningCert -Recurse | Where-Object { $_.Subject -like "*CN=$CertName*" } | Select-Object -First 1
    if (-not $existingCert) {
        $cert = New-SelfSignedCertificate `
            -Type CodeSigningCert `
            -Subject "CN=$CertName, O=Aetherium Team, C=VN" `
            -KeyUsage DigitalSignature `
            -KeyLength 2048 `
            -KeySpec Signature `
            -KeyAlgorithm RSA `
            -HashAlgorithm SHA256 `
            -NotAfter (Get-Date).AddYears(5) `
            -CertStoreLocation "Cert:\CurrentUser\My"
        Write-Success "Generated certificate in CurrentUser\My: $($cert.Thumbprint)"
    } else {
        $cert = $existingCert
        Write-Success "Reusing existing certificate in CurrentUser\My: $($cert.Thumbprint)"
    }

    $securePassword = ConvertTo-SecureString -String $Password -Force -AsPlainText
    Export-PfxCertificate -Cert $cert -FilePath $PfxPath -Password $securePassword | Out-Null
    Export-Certificate -Cert $cert -FilePath $CerPath | Out-Null
    Write-Success "Exported PFX to: $PfxPath"
    Write-Success "Exported Public CER to: $CerPath"
} else {
    Write-Success "Found existing PFX certificate: $PfxPath"
}

# Optional: Install to Trusted Root
if ($InstallToTrustedRoot) {
    Write-Step "Installing certificate to CurrentUser\Root (Trusted Root Certification Authorities)..."
    try {
        certutil -addstore -user Root $CerPath
        if ($LASTEXITCODE -ne 0) {
            throw "certutil exited with code $LASTEXITCODE"
        }
        Write-Success "Certificate added to Trusted Root. Windows will trust binaries signed with this certificate without warning!"
    } catch {
        Write-Warn "Failed to auto-import certificate. You can run manually: certutil -addstore -user Root `"$CerPath`""
    }
}

# 2. Locate signtool.exe
Write-Step "Searching for signtool.exe..."
$signtoolPaths = @(
    "C:\Program Files (x86)\Microsoft SDKs\ClickOnce\SignTool\signtool.exe",
    "C:\Program Files (x86)\Windows Kits\10\bin\*\x64\signtool.exe",
    "C:\Program Files\Windows Kits\10\bin\*\x64\signtool.exe",
    "C:\Program Files (x86)\Windows Kits\8.1\bin\x64\signtool.exe"
)
$signtool = $null
foreach ($pattern in $signtoolPaths) {
    $found = Get-ChildItem -Path $pattern -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($found) {
        $signtool = $found.FullName
        break
    }
}

if (-not $signtool) {
    $cmd = Get-Command signtool.exe -ErrorAction SilentlyContinue
    if ($cmd) { $signtool = $cmd.Source }
}

if ($signtool) {
    Write-Success "Found signtool: $signtool"
} else {
    Write-Warn "signtool.exe not found in standard Windows SDK paths. Will fallback to Set-AuthenticodeSignature for .exe files."
}

# 3. Find target release binaries
Write-Step "Scanning for release binaries in $ReleaseDir..."
$targets = @()
if (Test-Path $ReleaseDir) {
    $targets += Get-ChildItem -Path $ReleaseDir -Filter "*.exe" -File
    $targets += Get-ChildItem -Path (Join-Path $ReleaseDir "bundle") -Recurse -Include "*.exe", "*.msi" -File
}

if ($targets.Count -eq 0) {
    Write-Warn "No .exe or .msi binaries found in release/ directory yet. Run 'npx tauri build --bundles nsis,msi' first."
} else {
    Write-Host "Found $($targets.Count) file(s) to sign:"
    $targets | ForEach-Object { Write-Host " - $($_.FullName)" -ForegroundColor Gray }

    $timestampServers = @(
        "http://timestamp.digicert.com",
        "http://timestamp.sectigo.com",
        "http://timestamp.globalsign.com/scripts/timstamp.dll"
    )

    foreach ($file in $targets) {
        Write-Step "Signing: $($file.Name) ..."
        $filePath = $file.FullName
        $ext = $file.Extension.ToLower()

        $signed = $false

        if ($signtool) {
            foreach ($ts in $timestampServers) {
                Write-Host "Trying timestamp server: $ts"
                $proc = Start-Process -FilePath $signtool `
                    -ArgumentList "sign", "/f", "`"$PfxPath`"", "/p", "`"$Password`"", "/fd", "SHA256", "/tr", "`"$ts`"", "/td", "SHA256", "/d", "`"Aetherium Launcher`"", "`"$filePath`"" `
                    -NoNewWindow -PassThru -Wait

                if ($proc.ExitCode -eq 0) {
                    Write-Success "Signed $($file.Name) successfully with $ts"
                    $signed = $true
                    break
                }
            }
            if (-not $signed) {
                Write-Warn "Timestamping failed or timed out. Signing without timestamp as fallback..."
                $proc = Start-Process -FilePath $signtool `
                    -ArgumentList "sign", "/f", "`"$PfxPath`"", "/p", "`"$Password`"", "/fd", "SHA256", "/d", "`"Aetherium Launcher`"", "`"$filePath`"" `
                    -NoNewWindow -PassThru -Wait
                if ($proc.ExitCode -eq 0) {
                    Write-Success "Signed $($file.Name) without timestamp"
                    $signed = $true
                }
            }
        }

        if (-not $signed -and $ext -eq ".exe") {
            Write-Host "Attempting signature via PowerShell Set-AuthenticodeSignature..."
            try {
                $securePassword = ConvertTo-SecureString -String $Password -Force -AsPlainText
                $pfxCert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($PfxPath, $securePassword)
                $sigResult = Set-AuthenticodeSignature -FilePath $filePath -Certificate $pfxCert -HashAlgorithm SHA256 -TimestampServer "http://timestamp.digicert.com"
                if ($sigResult.Status -eq "Valid") {
                    Write-Success "Signed $($file.Name) via Set-AuthenticodeSignature"
                    $signed = $true
                } else {
                    Write-Warn "Set-AuthenticodeSignature status: $($sigResult.Status)"
                }
            } catch {
                Write-Warn "Error signing via PowerShell: $_"
            }
        }
    }
}

# 4. Verification Report
Write-Step "Signature Verification Report:"
$verifyList = @()
foreach ($file in $targets) {
    $sig = Get-AuthenticodeSignature -FilePath $file.FullName
    $verifyList += [PSCustomObject]@{
        FileName   = $file.Name
        Status     = $sig.Status
        SignerCert = $sig.SignerCertificate.Subject
        Thumbprint = $sig.SignerCertificate.Thumbprint
        Path       = $file.FullName
    }
}

$verifyList | Format-Table -AutoSize -Property FileName, Status, SignerCert, Thumbprint

Write-Host @"
========================================================================================
[GUIDE: 4 PHƯƠNG ÁN SỞ HỮU CODE SIGNING CERTIFICATE HỢP LỆ CHO WINDOWS]
========================================================================================
1. Self-Signed Certificate (Miễn phí - Đã tạo tự động ở trên):
   - File chứng chỉ: certs\AetheriumLauncher-CodeSign.pfx
   - File public: certs\AetheriumLauncher-CodeSign.cer
   - Cách cài tin cậy trên máy thử nghiệm:
     certutil -addstore -user Root certs\AetheriumLauncher-CodeSign.cer
   - Phù hợp: Kiểm thử nội bộ, phòng lab, máy phát triển cá nhân.

2. SignPath.io (Miễn phí 100% cho Dự án Open Source trên GitHub):
   - Website: https://signpath.io
   - Đặc điểm: Cung cấp chứng chỉ CA Authenticode thật, được tài trợ miễn phí cho các
     dự án mã nguồn mở trên GitHub.
   - Tích hợp: Thêm GitHub Actions workflow gọi SignPath Action khi tạo Release.
   - Kết quả: File .msi và .exe được SmartScreen tin tưởng ngay mà không bị chặn.

3. Microsoft Trusted Signing (Dịch vụ Đám mây Chính thức của Microsoft):
   - Website: https://azure.microsoft.com/en-us/products/trusted-signing
   - Chi phí: $9.99/tháng (rẻ nhất cho cá nhân/doanh nghiệp có trả phí).
   - Ưu điểm vượt trội: Hoàn toàn trên cloud, KHÔNG CẦN mua USB Token phần cứng đắt đỏ.
   - Tích hợp mượt mà với Azure DevOps và GitHub Actions qua Trusted Signing CLI.

4. Commercial CAs (Sectigo, DigiCert, GlobalSign):
   - Chi phí: $200 - $400 / năm.
   - Yêu cầu: Xác minh giấy phép kinh doanh / hộ chiếu cá nhân nghiêm ngặt.
   - Phần cứng: Bắt buộc dùng Hardware Security Module (HSM) FIPS 140-2 Level 2 USB Token.
========================================================================================
"@ -ForegroundColor Yellow
