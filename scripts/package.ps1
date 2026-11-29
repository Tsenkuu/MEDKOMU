$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
New-Item -ItemType Directory -Path artifacts -Force | Out-Null
tar.exe -a -cf artifacts/menerimainfo-source.zip --exclude=node_modules --exclude=dist --exclude=.env --exclude=.git --exclude=artifacts --exclude=data --exclude=backups --exclude=*.tsbuildinfo .
if ($LASTEXITCODE -ne 0) { throw 'Packaging gagal.' }
$entries = tar.exe -tf artifacts/menerimainfo-source.zip
if ($entries | Where-Object { $_ -match '(^|/)\.env$|node_modules|backups/|data/' }) { throw 'Arsip berisi file yang harus dikecualikan.' }
Write-Output 'Arsip source tersedia di artifacts/menerimainfo-source.zip; secret dan data runtime tidak disertakan.'
