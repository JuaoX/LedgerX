# Verifica os endpoints locais do Compose sem gravar segredos nos resultados.
$ErrorActionPreference = 'Stop'
function Local-Url([string]$Service,[int]$Port) {
    $endpoint = docker compose port $Service $Port
    if ($LASTEXITCODE -or $endpoint -notmatch '^127\.0\.0\.1:[0-9]+$') {
        throw "Porta local indisponivel para $Service"
    }
    return "http://$endpoint"
}
function Wait-Local([string]$Name, [scriptblock]$Check) {
    $reason = 'resposta inesperada'
    for ($i=0; $i -lt 30; $i++) {
        try {
            if (& $Check) {
                Write-Output "PASS $Name"
                return
            }
        } catch {
            $reason = $_.Exception.GetType().Name
            if ($_.Exception.Response) { $reason = $_.Exception.Response.StatusCode }
        }
        Start-Sleep -Seconds 2
    }
    throw "Falha em $Name ($reason)"
}
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $app = Local-Url app 8080
    $prom = Local-Url prometheus 9090
    $jaeger = Local-Url otel 16686
    $grafana = Local-Url grafana 3000
    Wait-Local 'OpenAPI 3.2.1' {
        $doc = Invoke-WebRequest -UseBasicParsing "$app/openapi.yaml" -TimeoutSec 5
        $text = $doc.Content
        if ($text -is [byte[]]) { $text = [Text.Encoding]::UTF8.GetString($text) }
        $text -match '^openapi: 3\.2\.1' -and $text -match 'title: LedgerX'
    }
    Wait-Local 'Prometheus coletando ledgerx e outbox vazia' {
        $query = [uri]::EscapeDataString('ledger_outbox_pending{job="ledgerx"} == 0 and on(job) up{job="ledgerx"} == 1')
        $res = Invoke-RestMethod "$prom/api/v1/query?query=$query" -TimeoutSec 5
        $res.status -eq 'success' -and $res.data.result.Count -eq 1
    }
    Wait-Local 'Grafana saudavel' {
        (Invoke-RestMethod "$grafana/api/health" -TimeoutSec 5).database -eq 'ok'
    }
    $secret = docker compose exec -T grafana cat /run/keys/password
    if ($LASTEXITCODE -or !$secret) { throw 'Senha local do Grafana indisponivel' }
    $auth = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("admin:$secret"))
    $headers = @{Authorization="Basic $auth"}
    Wait-Local 'Grafana com painel ledgerx e fontes Prometheus e Jaeger' {
        $params = @{Headers=$headers;TimeoutSec=5;MaximumRedirection=0}
        $panel = Invoke-RestMethod "$grafana/api/dashboards/uid/ledgerx" @params
        $sources = Invoke-RestMethod "$grafana/api/datasources" @params
        $panel.dashboard.uid -eq 'ledgerx' -and $panel.dashboard.panels.Count -ge 6 -and
            $sources.uid -contains 'prometheus' -and $sources.uid -contains 'jaeger'
    }
    # A flag de amostragem do pai permite localizar esta chamada sem mudar os 10% da aplicacao.
    $traceId = [guid]::NewGuid().ToString('N')
    $parent = [guid]::NewGuid().ToString('N').Substring(0,16)
    $context = @{traceparent="00-$traceId-$parent-01"}
    $session = Invoke-RestMethod "$app/api/session" -Headers $context -TimeoutSec 5
    if (!$session.csrf) { throw 'Sessao da API indisponivel' }
    Wait-Local 'Jaeger recebeu o trace da chamada ao LedgerX' {
        $trace = Invoke-RestMethod "$jaeger/api/traces/$traceId" -TimeoutSec 5
        $services = $trace.data[0].processes.psobject.Properties.Value.serviceName
        $trace.data[0].traceID -eq $traceId -and $services -contains 'ledgerx'
    }
} finally {
    $headers = $auth = $secret = $null
    Pop-Location
}
