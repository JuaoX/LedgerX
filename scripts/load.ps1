$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$dir = Join-Path 'results' (Get-Date -Format 'yyyyMMdd-HHmmss')
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$machine = [ordered]@{
  date = [DateTimeOffset]::Now.ToString('o')
  os = [Environment]::OSVersion.VersionString
  logicalCpus = [Environment]::ProcessorCount
  cpu = (Get-CimInstance Win32_Processor).Name
  memoryBytes = (Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory
  docker = (docker info --format '{{.ServerVersion}} {{.NCPU}} CPUs {{.MemTotal}} bytes')
}
$machine | ConvertTo-Json | Set-Content -Encoding utf8 "$dir/machine.json"
docker compose run --rm --no-deps -T k6 | Set-Content -Encoding utf8 "$dir/k6.json"
if ($LASTEXITCODE -ne 0) { throw "Falha no k6. Confira $dir." }
Get-Content -Raw "$dir/k6.json" | ConvertFrom-Json | Select-Object -ExpandProperty metrics
Write-Output "Resultados em $dir"
