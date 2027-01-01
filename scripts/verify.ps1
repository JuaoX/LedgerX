# Executar com o Docker Desktop ativo, na raiz do LedgerX.
$ErrorActionPreference = 'Stop'
$savedEnvironment = @{}
foreach ($key in 'K6_NO_USAGE_REPORT','TEMP','TMP','BUILDX_CONFIG','DOCKER_CLI_HINTS','BASE_URL','LEDGER_URL','LEDGER_CHROME','DEMO_ANA','DEMO_ADMIN') {
    $savedEnvironment[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
}
Push-Location (Join-Path $PSScriptRoot '..')
$root = (Get-Location).Path
$run = Join-Path $root ('results\verify-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
New-Item -ItemType Directory -Path $run -Force | Out-Null
$env:K6_NO_USAGE_REPORT = 'true'
$env:TEMP = "$root\.tools"
$env:TMP = $env:TEMP
New-Item -ItemType Directory -Force $env:TEMP | Out-Null
$env:BUILDX_CONFIG = "$root\.tools\buildx"
$env:DOCKER_CLI_HINTS = 'false'
function Write-Stage([string]$Message) {
    $line = "$(Get-Date -Format s) $Message"
    Add-Content -Encoding UTF8 "$run\steps.log" $line
    Write-Host $line
}
function Invoke-Checked([string]$Name, [string]$Program, [string[]]$Arguments) {
    Write-Stage "START $Name"
    $exe = (Get-Command $Program -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
    $old = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $exe @Arguments 2>&1 | ForEach-Object { "$_" } |
            Tee-Object -FilePath "$run\$Name.log" | Out-Host
        $status = $LASTEXITCODE
    } finally { $ErrorActionPreference = $old }
    if ($status -ne 0) { throw "$Name (exit $status)" }
    Write-Stage "PASS $Name"
}
function Get-MavenPath {
    $local = Get-Command mvn.cmd -ErrorAction SilentlyContinue
    if ($local) { return $local.Source }
    $version = '3.10.3'
    $bin = "$root\.tools\apache-maven-$version\bin\mvn.cmd"
    if (!(Test-Path $bin)) {
        Write-Stage "Maven $version portatil em .tools"
        $source = "https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/$version/apache-maven-$version-bin.zip"
        $zip = "$run\maven.zip"
        Invoke-WebRequest -UseBasicParsing -Uri $source -OutFile $zip -TimeoutSec 120
        Invoke-WebRequest -UseBasicParsing -Uri "$source.sha512" -OutFile "$zip.sha512" -TimeoutSec 30
        $digest = ((Get-Content "$zip.sha512" -Raw).Trim() -split '\s+')[0]
        if ((Get-FileHash -Algorithm SHA512 $zip).Hash -ne $digest) { throw 'SHA512 do Maven divergiu' }
        Expand-Archive -LiteralPath $zip -DestinationPath "$root\.tools"
    }
    return $bin
}
function Read-Ledger([string]$Query) {
    $output = docker compose exec -T db psql -X -qAt -v ON_ERROR_STOP=1 -U ledger_owner -d ledger -c $Query
    if ($LASTEXITCODE) { throw 'Erro consultando PostgreSQL' }
    return $output
}
function Test-BrokerRestart {
    $url = "$env:BASE_URL/api"
    $guest = Invoke-RestMethod "$url/session" -SessionVariable cookies -TimeoutSec 10
    $login = @{ username='ana'; password=$env:DEMO_ANA }
    Invoke-RestMethod "$url/login" -Method Post -Body $login -WebSession $cookies -TimeoutSec 15 `
        -ContentType 'application/x-www-form-urlencoded' -Headers @{'X-CSRF-TOKEN'=$guest.csrf} | Out-Null
    $actor = Invoke-RestMethod "$url/session" -WebSession $cookies -TimeoutSec 10
    if ($actor.login -ne 'ana') { throw 'Sessao indisponivel' }
    $headers = @{'X-CSRF-TOKEN'=$actor.csrf; 'Idempotency-Key'=[guid]::NewGuid().ToString()}
    $initial = Read-Ledger 'select number,balance from account order by number'
    $payload = '{"from":"1001","to":"1002","cents":"1"}'
    $argsHttp = @{Method='Post'; ContentType='application/json'; WebSession=$cookies; TimeoutSec=15}
    try {
        Invoke-Checked 'kafka-stop' 'docker' @('compose','stop','kafka')
        $state = docker compose ps --all --status exited --services kafka
        if ($LASTEXITCODE -or $state -notcontains 'kafka') { throw 'Parada do Kafka nao confirmada' }
        $tx = Invoke-RestMethod "$url/transfers" @argsHttp -Body $payload -Headers $headers
        $id = [guid]::Parse($tx.id).ToString()
        $dup = Invoke-RestMethod "$url/transfers" @argsHttp -Body $payload -Headers $headers
        if ($dup.id -ne $id) { throw 'Idempotencia falhou durante a queda' }
        $query = "select count(*) from outbox o left join inbox i using(event_id) where o.event_id='$id'"
        if ((Read-Ledger "$query and o.published_at is null and i.event_id is null") -ne '1') {
            throw 'Evento nao ficou pendente com Kafka parado'
        }
        Write-Stage 'PASS transferencia e repeticao com broker parado, evento pendente'
    } finally {
        Invoke-Checked 'kafka-start' 'docker' @('compose','start','kafka')
    }
    for ($i=0; $i -lt 60; $i++) {
        $delivered = Read-Ledger "$query and o.published_at is not null and i.event_id is not null"
        if ($delivered -eq '1') { break }
        Start-Sleep -Seconds 2
    }
    if ($delivered -ne '1') { throw 'Evento ausente apos retorno do Kafka' }
    $headers['Idempotency-Key'] = [guid]::NewGuid().ToString()
    $refund = Invoke-RestMethod "$url/transfers" @argsHttp -Headers $headers `
        -Body '{"from":"1002","to":"1001","cents":"1"}'
    $final = Read-Ledger 'select number,balance from account order by number'
    if (!$refund.id -or (Compare-Object $initial $final)) { throw 'Saldos divergentes apos a retomada' }
    Write-Stage 'PASS evento publicado e consumido uma vez, saldos recompostos'
}
try {
    Write-Stage "Resultados em $run"
    Invoke-Checked 'compose-config' 'docker' @('compose','--profile','load','config','--quiet')
    $systemDisk = [IO.DriveInfo]::new($env:SystemDrive)
    $free = $systemDisk.AvailableFreeSpace
    Write-Stage "Disco do Windows $($systemDisk.Name) com $free bytes livres"
    if ($free -eq 0) { throw 'Disco do Windows cheio. Interrompido antes de baixar imagens.' }
    if ($free -lt 8GB) {
        Write-Warning 'Pouco espaco no disco do Windows. Confira o local do disco virtual do Docker Desktop.'
    }
    $maven = Get-MavenPath
    $flags = @('-B','-ntp','-f','backend/pom.xml',"-Dmaven.repo.local=$root\.tools\m2",'-DfailIfNoTests=true','-DskipTests=false','-Dmaven.test.skip=false')
    Invoke-Checked 'compile' $maven ($flags + @('test-compile'))
    Invoke-Checked 'docker' 'docker' @('version')
    Invoke-Checked 'compose-up' 'docker' @('compose','up','--build','-d')
    $startTests = [DateTime]::UtcNow
    Invoke-Checked 'junit' $maven ($flags + @('verify'))
    $expected = @{
        'BankTest' = @('credentials','brokerOutageAndPoisonMessage','concurrentTransfers','retryAndCompensation','competingWithdrawals')
        'access.AccessTest' = @('loginCsrfScopeAndLogout')
    }
    foreach ($class in $expected.Keys) {
        $report = "backend\target\surefire-reports\TEST-br.dev.ledgerx.$class.xml"
        if ((Get-Item $report).LastWriteTimeUtc -lt $startTests) { throw "Relatorio antigo: $class" }
        [xml]$suite = Get-Content $report -Raw -Encoding UTF8
        if ($suite.testsuite.skipped -ne '0' -or $suite.testsuite.errors -ne '0' -or $suite.testsuite.failures -ne '0') { throw "JUnit incompleto: $class" }
        foreach ($name in $expected[$class]) {
            if ($suite.testsuite.testcase.name -notcontains $name) { throw "Teste ausente: $name" }
        }
        foreach ($test in $suite.testsuite.testcase) {
            Write-Stage "JUnit $($test.name) $($test.time)s"
        }
    }
    $published = docker compose port app 8080
    if ($LASTEXITCODE -or $published -notmatch '^127\.0\.0\.1:\d+$') { throw 'Porta local da API indisponivel' }
    $env:BASE_URL = "http://$published"
    $ready = $false
    for ($i=0; $i -lt 60; $i++) {
        try {
            $session = Invoke-RestMethod "$env:BASE_URL/api/session" -TimeoutSec 5
            if ($session.csrf) { $ready = $true; break }
        } catch { Start-Sleep -Seconds 2 }
    }
    if (!$ready) { throw 'API nao respondeu' }
    if (!(Test-Path web/node_modules/playwright/cli.js)) {
        Invoke-Checked 'install-web' 'pnpm.cmd' @('--dir','web','install','--frozen-lockfile')
    }
    $env:DEMO_ANA = docker compose exec -T app cat /run/ledger/demo.ana
    $env:DEMO_ADMIN = docker compose exec -T app cat /run/ledger/demo.admin
    if (!$env:DEMO_ANA -or !$env:DEMO_ADMIN) { throw 'Perfis indisponiveis' }
    $env:LEDGER_CHROME = '1'
    Invoke-Checked 'playwright' 'node' @('web/node_modules/playwright/cli.js','test','--config=web/playwright.config.ts')
    Remove-Item Env:DEMO_ADMIN
    Test-BrokerRestart
    $env:LEDGER_URL = "$env:BASE_URL/api"
    $before = [long](Read-Ledger 'select count(*) from movement')
    $balances = Read-Ledger 'select number,balance from account order by number'
    $machine = [ordered]@{
        date = [DateTimeOffset]::Now.ToString('o')
        os = [Environment]::OSVersion.VersionString
        logicalCpus = [Environment]::ProcessorCount
        cpu = (Get-CimInstance Win32_Processor).Name
        memoryBytes = (Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory
        docker = (docker info --format '{{.ServerVersion}} {{.NCPU}} CPUs {{.MemTotal}} bytes')
        k6 = (k6 version)
    }
    $machine | ConvertTo-Json | Set-Content "$run\machine.json" -Encoding UTF8
    Write-Stage 'START k6'
    k6 run --quiet --no-usage-report load/bank.js | Set-Content "$run\k6.json" -Encoding UTF8
    if ($LASTEXITCODE) { throw "k6 exit $LASTEXITCODE" }
    $metrics = (Get-Content "$run\k6.json" -Raw | ConvertFrom-Json).metrics
    if ($metrics.iterations.values.count -ne 1000) { throw 'Carga incompleta' }
    Write-Stage "PASS k6 p95=$($metrics.'http_req_duration{op:transfer}'.values.'p(95)') ms"
    $added = [long](Read-Ledger 'select count(*) from movement') - $before
    $after = Read-Ledger 'select number,balance from account order by number'
    if ($added -ne 1000 -or (Compare-Object $balances $after)) { throw "Divergencia na carga: $added movimentos" }
    $bad = Get-Content -Raw scripts/reconcile.sql | docker compose exec -T db psql -X -qAt -v ON_ERROR_STOP=1 -U ledger_owner -d ledger
    if ($LASTEXITCODE -or $bad) { throw 'Falha na reconciliacao' }
    for ($i=0; $i -lt 60; $i++) {
        $pending = Read-Ledger 'select count(*) from outbox o left join inbox i using(event_id) where o.published_at is null or i.event_id is null'
        if ($pending -eq '0') { break }
        Start-Sleep -Seconds 2
    }
    if ($pending -ne '0') { throw "Eventos pendentes: $pending" }
    Write-Stage 'PASS 1000 movimentos, saldos preservados, livro conciliado, zero eventos pendentes'
    Write-Stage 'START observabilidade'
    & "$root\scripts\observe.ps1" | ForEach-Object { Write-Stage $_ }
    Write-Stage 'PASS LedgerX'
} catch {
    Write-Stage "FAIL $($_.Exception.Message)"
    throw
} finally {
    foreach ($key in $savedEnvironment.Keys) {
        [Environment]::SetEnvironmentVariable($key, $savedEnvironment[$key], 'Process')
    }
    Pop-Location
}
