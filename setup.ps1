# Windows: run in PowerShell:  .\setup.ps1
$key = Read-Host "Paste your GEMINI_API_KEY"
$gid = Read-Host "Google OAuth Client ID (optional, press Enter to skip)"
$gsec = ""
if ($gid) { $gsec = Read-Host "Google OAuth Client Secret" }
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$secret = ($bytes | ForEach-Object { $_.ToString("x2") }) -join ""
$lines = @("GEMINI_API_KEY=$key", "JWT_SECRET=$secret", "WEB_ORIGIN=http://localhost:3000")
if ($gid) { $lines += "GOOGLE_CLIENT_ID=$gid"; $lines += "GOOGLE_CLIENT_SECRET=$gsec" }
$lines | Set-Content -Encoding ascii .env
Write-Host ".env created. Now run: docker compose up --build"
