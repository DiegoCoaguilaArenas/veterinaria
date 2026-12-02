# Mide las páginas de un .docx con Word (COM) sin modificar el original.
# Uso:  powershell -ExecutionPolicy Bypass -File medir-paginas.ps1 [-Docx ruta] [-Pdf ruta.pdf]
# - Trabaja sobre una COPIA temporal (el original no se toca).
# - Actualiza campos e índice, imprime el nº de páginas y la página donde empieza cada Heading 1.
# - Con -Pdf exporta además un PDF.
# - Cierra SOLO la instancia de Word que abre este script (no toca otras ventanas de Word del usuario).
param(
  [string]$Docx = (Join-Path $PSScriptRoot 'Informe_Tecnico_Clinipet.docx'),
  [string]$Pdf = ''
)
$ErrorActionPreference = 'Stop'
$copia = Join-Path $env:TEMP ('medir-' + [guid]::NewGuid().ToString('N') + '.docx')
Copy-Item $Docx $copia -Force
$antes = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$word = $null; $doc = $null
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $doc = $word.Documents.Open($copia, $false, $true)
  $doc.Fields.Update() | Out-Null
  if ($doc.TablesOfContents.Count -gt 0) { $doc.TablesOfContents.Item(1).Update() | Out-Null }
  $doc.Repaginate()
  Write-Output ('PAGINAS: ' + $doc.ComputeStatistics(2))
  foreach ($p in $doc.Paragraphs) {
    if ($p.OutlineLevel -eq 1) {
      $t = $p.Range.Text.Trim()
      if ($t.Length -gt 0 -and $t.Length -lt 90) { Write-Output ('p.' + $p.Range.Information(3) + '  ' + $t) }
    }
  }
  if ($Pdf -ne '') { $doc.ExportAsFixedFormat($Pdf, 17); Write-Output ('PDF: ' + $Pdf) }
}
finally {
  try { if ($doc) { $doc.Close([ref]$false) } } catch {}
  try { if ($word) { $word.Quit([ref]$false) } } catch {}
  Start-Sleep -Milliseconds 800
  # Cierra solo procesos WINWORD nuevos (los que no existían antes de ejecutar el script)
  Get-Process WINWORD -ErrorAction SilentlyContinue | Where-Object { $antes -notcontains $_.Id } | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
  Remove-Item $copia -Force -ErrorAction SilentlyContinue
}
