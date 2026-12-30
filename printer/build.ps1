# Builds "WeDesk Printer.exe" into printer/build. Needs Windows, the .NET SDK and Node.
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$out = Join-Path $here 'build'
New-Item -ItemType Directory -Force $out, "$out\parts", "$out\pdfium" | Out-Null

# PDFium draws the pages. This build has no JavaScript in it. To bring it up to date, take a newer release and the
# sha256 that GitHub shows next to the file, and run the tests.
$tag = 'chromium/8244'
$sha256 = '79725545255cf445ba4d9f163e85e3124cada2797a1de1a355bc313371f3c12e'
$archive = "$out\pdfium-win-x86.tgz"
if (-not (Test-Path $archive)) {
  $ProgressPreference = 'SilentlyContinue'
  Invoke-WebRequest "https://github.com/bblanchon/pdfium-binaries/releases/download/$([uri]::EscapeDataString($tag))/pdfium-win-x86.tgz" -OutFile $archive -UseBasicParsing
}
if ((Get-FileHash $archive -Algorithm SHA256).Hash -ne $sha256) { throw 'This is not the PDFium that was tested.' }
& "$env:SystemRoot\System32\tar.exe" -xzf $archive -C "$out\pdfium"
if ($LASTEXITCODE) { throw 'PDFium could not be unpacked.' }

function Build([string] $project) {
  dotnet build (Join-Path $here $project) -c Release --nologo -v quiet -o "$out\$project" "-p:SourceRevisionId=$(node "$here\fingerprint.mjs" windows)"
  if ($LASTEXITCODE) { throw "$project did not compile." }
}
Build 'render'
Copy-Item "$out\render\render.exe", "$out\pdfium\bin\pdfium.dll" "$out\parts" -Force
Copy-Item "$out\pdfium\LICENSE" "$out\parts\pdfium-license.txt" -Force
Compress-Archive "$out\parts\*" "$out\parts.zip" -Force
Build 'app'
Get-Item "$out\app\WeDesk Printer.exe" | ForEach-Object { "$($_.Name): $([math]::Round($_.Length / 1MB, 1)) MB, $($_.VersionInfo.ProductVersion)" }
