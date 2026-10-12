$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$sourceDir = Join-Path $projectRoot 'documents/Collection of Curriculum Designs in Different Subject Areas'
$outputDir = Join-Path $projectRoot 'documents/pdf'
New-Item -ItemType Directory -Path $outputDir -Force | Out-Null
$word = $null
try {
    Write-Output 'Starting Microsoft Word...'
    $word = New-Object -ComObject Word.Application
    Write-Output 'Word is ready.'
    $word.Visible = $false
    $word.DisplayAlerts = 0
    $word.AutomationSecurity = 3 # Disable macros in supplied documents.
    $word.Options.UpdateLinksAtOpen = $false
    foreach ($source in Get-ChildItem -LiteralPath $sourceDir -File | Where-Object { $_.Extension -in '.doc', '.docx' } | Sort-Object Name) {
        $document = $null
        try {
            Write-Output ('Opening: ' + $source.Name)
            $document = $word.Documents.Open($source.FullName, $false, $true, $false)
            $pdfPath = Join-Path $outputDir ($source.BaseName + '.pdf')
            # PDF, whole document, print quality, heading bookmarks and accessibility tags.
            Write-Output ('Exporting: ' + $source.Name)
            $document.ExportAsFixedFormat($pdfPath, 17, $false, 0, 0, 1, 1, 0, $true, $true, 1, $true, $true, $false)
            $pageCount = $document.ComputeStatistics(2)
            Write-Output ("Converted: {0} ({1} pages)" -f $source.Name, $pageCount)
        } finally {
            if ($null -ne $document) {
                $document.Close(0)
                [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($document)
            }
        }
    }
} finally {
    if ($null -ne $word) {
        $word.Quit(0)
        [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($word)
    }
}
