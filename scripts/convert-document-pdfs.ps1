param([Parameter(Mandatory=$true)][string]$LibreOfficePath)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$sourceDir = Join-Path $projectRoot 'documents/Collection of Curriculum Designs in Different Subject Areas'
$outputDir = Join-Path $projectRoot 'documents/pdf'
$profileDir = Join-Path $projectRoot '.artifacts/libreoffice-profile'
New-Item -ItemType Directory -Path $outputDir -Force | Out-Null
$profileUrl = ([System.Uri]$profileDir).AbsoluteUri
$files = @(Get-ChildItem -LiteralPath $sourceDir -File | Where-Object { $_.Extension -in '.doc', '.docx' } | Sort-Object Name)
& $LibreOfficePath ('-env:UserInstallation=' + $profileUrl) --headless --nologo --norestore --convert-to pdf:writer_pdf_Export --outdir $outputDir @($files.FullName)
if ($LASTEXITCODE -ne 0) { throw ('LibreOffice PDF conversion failed with exit code ' + $LASTEXITCODE) }
foreach ($file in $files) {
    $pdf = Join-Path $outputDir ($file.BaseName + '.pdf')
    if (!(Test-Path -LiteralPath $pdf)) { throw ('Missing PDF export: ' + $file.Name) }
}
Write-Output ('Converted all ' + $files.Count + ' documents to PDF.')
