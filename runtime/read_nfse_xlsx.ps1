$ErrorActionPreference = 'Stop'

$path = 'C:\Users\Suporte\Downloads\anexo_i-sefin_adn-dps_nfse-snnfse-v1-01-20260209.xlsx'

$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$excel.DisplayAlerts = $false

try {
  $wb = $excel.Workbooks.Open($path)
  foreach ($ws in $wb.Worksheets) {
    $used = $ws.UsedRange
    Write-Output ("SHEET: {0} rows={1} cols={2}" -f $ws.Name, $used.Rows.Count, $used.Columns.Count)
    $maxRows = [Math]::Min(80, $used.Rows.Count)
    $maxCols = [Math]::Min(12, $used.Columns.Count)
    for ($r = 1; $r -le $maxRows; $r++) {
      $vals = @()
      for ($c = 1; $c -le $maxCols; $c++) {
        $vals += [string]$ws.Cells.Item($r, $c).Text
      }
      if (($vals -join '').Trim().Length -gt 0) {
        Write-Output ($vals -join ' | ')
      }
    }
    Write-Output '---'
  }
}
finally {
  if ($wb) { $wb.Close($false) | Out-Null }
  $excel.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) | Out-Null
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}

