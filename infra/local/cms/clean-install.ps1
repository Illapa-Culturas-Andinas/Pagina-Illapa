[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)]
  [ValidateSet("setup","verify","cleanup","status")]
  [string]$Action,
  [string]$Project,
  [string]$Database,
  [ValidateRange(1024,65535)]
  [int]$HostPort,
  [switch]$KeepRunning,
  [switch]$UseGeneratedAdmin
)

$ErrorActionPreference = "Stop"
$composeFile = Join-Path $PSScriptRoot "clean-install.compose.yaml"
$script:DockerContext = $null

function Initialize-LocalDockerContext {
  foreach ($name in @("DOCKER_CONTEXT","DOCKER_HOST","DOCKER_TLS_VERIFY","DOCKER_CERT_PATH")) {
    if (-not [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) {
      throw "Unset Docker endpoint override '$name'; clean-install requires a local Docker Desktop context"
    }
  }

  $contextOutput = & docker context show 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Could not resolve the local Docker context: $contextOutput" }
  $context = (@($contextOutput) -join "`n").Trim()
  if ($context -notmatch '^[A-Za-z0-9][A-Za-z0-9_.-]*$') {
    throw "Docker returned an invalid context name"
  }

  $endpointOutput = & docker context inspect --format '{{.Endpoints.docker.Host}}' $context 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Could not resolve the Docker context endpoint: $endpointOutput" }
  $endpoint = (@($endpointOutput) -join "`n").Trim()
  if ($endpoint -notmatch '^npipe:/{2,4}\./pipe/[A-Za-z0-9_.-]+$') {
    throw "Docker context '$context' is not a local Windows named-pipe endpoint"
  }
  $script:DockerContext = $context
}

function Invoke-Docker([string[]]$Arguments) {
  # Windows PowerShell treats native stderr as ErrorRecord values. Compose
  # writes normal build progress there; preserve its text and let callers
  # decide success from the native exit code.
  $ErrorActionPreference = "Continue"
  & docker --context $script:DockerContext @Arguments 2>&1 | ForEach-Object { $_.ToString() }
}

function Test-ExpectedComposeFile([string]$path) {
  if ([string]::IsNullOrWhiteSpace($path)) { return $false }
  try {
    $actual = [IO.Path]::GetFullPath($path)
    $expected = [IO.Path]::GetFullPath($composeFile)
    return $actual.Equals($expected, [StringComparison]::OrdinalIgnoreCase)
  } catch {
    return $false
  }
}

function Assert-SafeIdentity([string]$project, [string]$database) {
  if ($project -notmatch '^illapa-clean-[a-z0-9][a-z0-9-]{7,63}$') {
    throw "Project must match ^illapa-clean-[a-z0-9][a-z0-9-]{7,63}$"
  }
  if ($database -notmatch '^illapa_clean_[a-z0-9]{12,32}$') {
    throw "Database must match ^illapa_clean_[a-z0-9]{12,32}$"
  }
}

function New-Hex([int]$size) {
  $bytes = [byte[]]::new($size)
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  ([BitConverter]::ToString($bytes)).Replace("-", "").ToLowerInvariant()
}

function Test-PortUnused([int]$port) {
  try {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
    $listener.Start()
    $listener.Stop()
    return $true
  } catch {
    return $false
  }
}

function Set-ComposeEnvironment([string]$project, [string]$database, [int]$port) {
  if ($port -lt 55720 -or $port -gt 55999) {
    throw "Choose a port in the disposable range 55720-55999"
  }
  $suffix = $project.Substring("illapa-clean-".Length)
  $env:ILLAPA_CLEAN_PROJECT = $project
  $env:ILLAPA_CLEAN_DATABASE = $database
  $env:ILLAPA_CLEAN_HOST_PORT = [string]$port
  $env:ILLAPA_CLEAN_PG_VOLUME = "illapa_clean_${suffix}_pg"
  $env:ILLAPA_CLEAN_PNPM_VOLUME = "illapa_clean_${suffix}_pnpm"
  $env:ILLAPA_CLEAN_ROOT_MODULES_VOLUME = "illapa_clean_${suffix}_root_modules"
  $env:ILLAPA_CLEAN_APP_MODULES_VOLUME = "illapa_clean_${suffix}_app_modules"
  $env:ILLAPA_CLEAN_NEXT_VOLUME = "illapa_clean_${suffix}_next"
  $env:ILLAPA_CLEAN_MEDIA_VOLUME = "illapa_clean_${suffix}_media"
}

# Only setup creates credentials. Inventory, verification and cleanup never
# create or rotate credentials on an existing installation.
function Set-ComposeSecrets {
  $env:ILLAPA_CLEAN_SECRET_POSTGRES_PASSWORD = New-Hex 24
  $env:ILLAPA_CLEAN_SECRET_DB_OWNER_PASSWORD = New-Hex 24
  $env:ILLAPA_CLEAN_SECRET_DB_APP_PASSWORD = New-Hex 24
  $env:ILLAPA_CLEAN_SECRET_DB_READONLY_PASSWORD = New-Hex 24
  $env:ILLAPA_CLEAN_SECRET_PAYLOAD = New-Hex 48
  $env:ILLAPA_CLEAN_SECRET_ATTESTATION_ID = "clean-" + (New-Hex 4)
  $env:ILLAPA_CLEAN_SECRET_ATTESTATION = New-Hex 32
  $env:ILLAPA_CLEAN_SECRET_ADMIN_EMAIL = "verify-only@example.test"
  $env:ILLAPA_CLEAN_SECRET_ADMIN_PASSWORD = New-Hex 24
}

function Clear-ComposeSecretEnvironment {
  Remove-Item Env:ILLAPA_CLEAN_SECRET_POSTGRES_PASSWORD,Env:ILLAPA_CLEAN_SECRET_DB_OWNER_PASSWORD,Env:ILLAPA_CLEAN_SECRET_DB_APP_PASSWORD,Env:ILLAPA_CLEAN_SECRET_DB_READONLY_PASSWORD,Env:ILLAPA_CLEAN_SECRET_PAYLOAD,Env:ILLAPA_CLEAN_SECRET_ATTESTATION_ID,Env:ILLAPA_CLEAN_SECRET_ATTESTATION,Env:ILLAPA_CLEAN_SECRET_ADMIN_EMAIL,Env:ILLAPA_CLEAN_SECRET_ADMIN_PASSWORD -ErrorAction SilentlyContinue
}

function Compose-Args([string]$project) {
  return @("-p", $project, "-f", $composeFile)
}

function Get-ComposeProjects {
  $output = Invoke-Docker -Arguments @("compose","ls","--all","--format","json") 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Could not safely inventory Compose projects: $output" }
  $json = (@($output) -join "`n").Trim()
  if (-not $json.StartsWith("[")) { throw "Compose project inventory must be a JSON array" }
  if ($json -eq "[]") { return }
  try {
    $projects = ConvertFrom-Json -InputObject $json
  } catch { throw "Compose project inventory returned invalid JSON" }
  $seen = @{}
  foreach ($projectRecord in @($projects)) {
    if ($null -eq $projectRecord -or $projectRecord -is [string] -or $projectRecord -is [ValueType]) {
      throw "Compose project inventory contains an invalid record"
    }
    $name = $projectRecord.PSObject.Properties["Name"]
    $configFiles = $projectRecord.PSObject.Properties["ConfigFiles"]
    if ($null -eq $name -or $name.Value -isnot [string] -or
        [string]::IsNullOrWhiteSpace($name.Value) -or
        $null -eq $configFiles -or $configFiles.Value -isnot [string] -or
        [string]::IsNullOrWhiteSpace($configFiles.Value)) {
      throw "Compose project inventory contains an invalid record"
    }
    if ($seen.ContainsKey($name.Value)) { throw "Compose project inventory contains duplicate names" }
    $seen[$name.Value] = $true
    Write-Output $projectRecord
  }
}

function Get-DockerVolumes {
  $output = Invoke-Docker -Arguments @("volume","ls","--format","{{.Name}}") 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Could not safely inventory Docker volumes: $output" }
  $names = @($output | Where-Object { $_ -is [string] -and $_.Trim() } | ForEach-Object { $_.Trim() })
  foreach ($name in $names) {
    if ($name -notmatch '^[A-Za-z0-9][A-Za-z0-9_.-]*$') { throw "Volume inventory returned an invalid name" }
  }
  if (@($names | Select-Object -Unique).Count -ne $names.Count) { throw "Volume inventory returned duplicate names" }
  return $names
}

function Get-ProjectVolumes([string]$project) {
  $suffix = $project.Substring("illapa-clean-".Length)
  return @(
    @{ Name = "illapa_clean_${suffix}_pg"; Logical = "illapa_clean_pgdata" },
    @{ Name = "illapa_clean_${suffix}_pnpm"; Logical = "illapa_clean_pnpm_store" },
    @{ Name = "illapa_clean_${suffix}_root_modules"; Logical = "illapa_clean_root_modules" },
    @{ Name = "illapa_clean_${suffix}_app_modules"; Logical = "illapa_clean_app_modules" },
    @{ Name = "illapa_clean_${suffix}_next"; Logical = "illapa_clean_next" },
    @{ Name = "illapa_clean_${suffix}_media"; Logical = "illapa_clean_media" }
  )
}

function Get-ProjectRecord([string]$project, [switch]$AllowMissing) {
  $record = @(Get-ComposeProjects | Where-Object { $_.Name -eq $project })
  if ($record.Count -eq 0 -and $AllowMissing) { return $null }
  if ($record.Count -ne 1) { throw "Compose project '$project' is not uniquely registered; refusing to operate on it" }
  if (-not (Test-ExpectedComposeFile ([string]$record[0].ConfigFiles))) {
    throw "Compose project does not identify exactly this clean-install file; refusing to operate on it"
  }
  return $record[0]
}

function Get-ProjectContainerIds([string]$project) {
  $output = Invoke-Docker -Arguments @("ps","--all","--quiet","--no-trunc","--filter","label=com.docker.compose.project=$project") 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Could not safely inventory project containers: $output" }
  $ids = @($output | Where-Object { $_ -is [string] -and $_.Trim() })
  foreach ($id in $ids) {
    if ($id.Trim() -notmatch '^[a-fA-F0-9]{64}$') { throw "Container inventory returned an invalid identifier" }
  }
  if (@($ids | Select-Object -Unique).Count -ne $ids.Count) { throw "Container inventory returned duplicate identifiers" }
  return $ids
}

function Get-ProjectNetworkIds([string]$project) {
  $output = Invoke-Docker -Arguments @("network","ls","--quiet","--no-trunc","--filter","label=com.docker.compose.project=$project") 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Could not safely inventory project networks: $output" }
  $ids = @($output | Where-Object { $_ -is [string] -and $_.Trim() })
  foreach ($id in $ids) {
    if ($id.Trim() -notmatch '^[a-fA-F0-9]{64}$') { throw "Network inventory returned an invalid identifier" }
  }
  if (@($ids | Select-Object -Unique).Count -ne $ids.Count) { throw "Network inventory returned duplicate identifiers" }
  return $ids
}

function Get-DockerNetworkNames {
  $output = Invoke-Docker -Arguments @("network","ls","--format","{{.Name}}") 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Could not safely inventory Docker networks: $output" }
  $names = @($output | Where-Object { $_ -is [string] -and $_.Trim() } | ForEach-Object { $_.Trim() })
  foreach ($name in $names) {
    if ($name -notmatch '^[A-Za-z0-9][A-Za-z0-9_.-]*$') { throw "Network inventory returned an invalid name" }
  }
  if (@($names | Select-Object -Unique).Count -ne $names.Count) { throw "Network inventory returned duplicate names" }
  return $names
}

function Assert-ContainerOwnership([string]$id, [string]$project) {
  $raw = Invoke-Docker -Arguments @("inspect","--format",'{{json .Config.Labels}}',$id) 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Could not verify container ownership; refusing cleanup" }
  try { $labels = $raw | ConvertFrom-Json } catch { throw "Container labels are unreadable; refusing cleanup" }
  if ($labels.'com.docker.compose.project' -ne $project -or
      $labels.'com.docker.compose.service' -notin @('postgres','cms','migrate','provision')) {
    throw "Project contains an unexpected container; refusing cleanup"
  }
  if (-not (Test-ExpectedComposeFile ([string]$labels.'com.docker.compose.project.config_files'))) {
    throw "Container '$id' does not belong to this exact clean-install Compose file"
  }
  return $labels
}

function Assert-NetworkOwnership([string]$id, [string]$project, [switch]$RequireDisconnected) {
  $raw = Invoke-Docker -Arguments @("network","inspect","--format",'{{json .Labels}}',$id) 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Could not verify network ownership; refusing cleanup" }
  try { $labels = $raw | ConvertFrom-Json } catch { throw "Network labels are unreadable; refusing cleanup" }
  $nameOutput = Invoke-Docker -Arguments @("network","inspect","--format",'{{.Name}}',$id) 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Could not verify network name; refusing cleanup" }
  $name = (@($nameOutput) -join "`n").Trim()
  if ($labels.'com.docker.compose.project' -ne $project -or
      $labels.'com.docker.compose.network' -ne 'backend' -or
      $name -ne "${project}_backend") {
    throw "Project contains an unexpected network; refusing cleanup"
  }
  if ($RequireDisconnected) {
    $containersOutput = Invoke-Docker -Arguments @("network","inspect","--format",'{{json .Containers}}',$id) 2>&1
    if ($LASTEXITCODE -ne 0) { throw "Could not verify network attachments; refusing cleanup" }
    try { $attached = $containersOutput | ConvertFrom-Json } catch { throw "Network attachments are unreadable; refusing cleanup" }
    if ($null -ne $attached -and @($attached.PSObject.Properties).Count -gt 0) {
      throw "Network still has attached containers; refusing cleanup"
    }
  }
}

function Assert-ProjectResources([string]$project, [switch]$RequireAllVolumes, [switch]$AllowMissingProject) {
  $containerIds = @(Get-ProjectContainerIds $project)
  $projectRecord = Get-ProjectRecord $project -AllowMissing:$AllowMissingProject
  if ($null -eq $projectRecord -and $containerIds.Count -gt 0) {
    throw "Unregistered project still has containers; refusing cleanup"
  }
  foreach ($id in $containerIds) { $null = Assert-ContainerOwnership $id $project }

  $allVolumes = @(Get-DockerVolumes)
  foreach ($volume in (Get-ProjectVolumes $project)) {
    $exists = $allVolumes -contains $volume.Name
    if (-not $exists) {
      if ($RequireAllVolumes) { throw "Expected project volume is missing: $($volume.Name)" }
      continue
    }
    $raw = Invoke-Docker -Arguments @("volume","inspect","--format",'{{json .Labels}}',$volume.Name) 2>&1
    if ($LASTEXITCODE -ne 0) { throw "Could not verify volume ownership; refusing cleanup" }
    try { $labels = $raw | ConvertFrom-Json } catch { throw "Volume labels are unreadable; refusing cleanup" }
    if ($labels.'com.docker.compose.project' -ne $project -or
        $labels.'com.docker.compose.volume' -ne $volume.Logical) {
      throw "Volume '$($volume.Name)' is not owned by this clean-install project; refusing cleanup"
    }
  }
  $networkIds = @(Get-ProjectNetworkIds $project)
  foreach ($id in $networkIds) { Assert-NetworkOwnership $id $project }
  return ,([pscustomobject]@{ ContainerIds = $containerIds; NetworkIds = $networkIds })
}

function Acquire-ProjectLock([string]$project) {
  $root = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { $env:TEMP }
  $lockDirectory = Join-Path $root "Illapa\clean-install-locks"
  New-Item -ItemType Directory -Force -Path $lockDirectory | Out-Null
  $lockPath = Join-Path $lockDirectory ($project + ".lock")
  try {
    return [IO.File]::Open($lockPath, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
  } catch {
    throw "Another clean-install operation already holds the identity lock for '$project'"
  }
}

function Invoke-Compose([string[]]$arguments) {
  Invoke-Docker -Arguments (@("compose") + $arguments)
  if ($LASTEXITCODE -ne 0) { throw "docker compose failed with exit code $LASTEXITCODE" }
}

function Assert-TargetIdentity([string]$project, [string]$database) {
  $args = Compose-Args $project
  $actualDatabase = (Invoke-Docker -Arguments (@("compose") + $args + @("exec","-T","postgres","psql","-U","illapa","-d",$database,"-Atc","SELECT current_database()")) 2>$null)
  if ($LASTEXITCODE -ne 0 -or $actualDatabase.Trim() -ne $database) {
    throw "Disposable target identity verification failed"
  }
  $marker = (Invoke-Docker -Arguments (@("compose") + $args + @("exec","-T","postgres","psql","-U","illapa","-d",$database,"-Atc","SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tablename='payload_migrations'")) 2>$null)
  if ($LASTEXITCODE -ne 0) { throw "Could not verify migrations table" }
  [int]$marker.Trim()
}

function Invoke-CleanVerify([string]$project, [string]$database) {
  $args = Compose-Args $project
  $query = @(
    "SELECT 'users=' || count(*) FROM users;",
    "SELECT 'administrators=' || count(*) FROM users WHERE role = 'administrator';",
    "SELECT 'memberships=' || count(*) FROM site_memberships;",
    "SELECT 'global_grants=' || count(*) FROM global_grants;",
    "SELECT 'sites=' || count(*) FROM sites;",
    "SELECT 'categories=' || count(*) FROM categories;",
    "SELECT 'pages=' || count(*) FROM pages;",
    "SELECT 'templates=' || count(*) FROM templates;",
    "SELECT 'media=' || count(*) FROM media;",
    "SELECT 'tours=' || count(*) FROM tours;",
    "SELECT 'destinations=' || count(*) FROM destinations;",
    "SELECT 'experiences=' || count(*) FROM experiences;",
    "SELECT 'articles=' || count(*) FROM articles;",
    "SELECT 'declarative_definitions=' || count(*) FROM declarative_definitions;",
    "SELECT 'declarative_entries=' || count(*) FROM declarative_entries;",
    "SELECT 'declarative_exposures=' || count(*) FROM declarative_exposures;"
  ) -join "`n"
  $result = (Invoke-Docker -Arguments (@("compose") + $args + @("exec","-T","postgres","psql","-U","illapa","-d",$database,"-v","ON_ERROR_STOP=1","-Atc",$query)) 2>&1)
  if ($LASTEXITCODE -ne 0) { throw "Editorial-state verification failed: $result" }
  Write-Output $result
  $expected = @{
    users = 1; administrators = 1; memberships = 0; global_grants = 0; sites = 0
    categories = 0; pages = 0; templates = 0; media = 0; tours = 0; destinations = 0
    experiences = 0; articles = 0; declarative_definitions = 0; declarative_entries = 0
    declarative_exposures = 0
  }
  $observed = @{}
  foreach ($line in $result) {
    if ($line -notmatch '^([a-z_]+)=([0-9]+)$' -or -not $expected.ContainsKey($Matches[1])) {
      throw "Unexpected editorial-state verification output"
    }
    $name = $Matches[1]
    if ($observed.ContainsKey($name)) { throw "Duplicate editorial-state verification key '$name'" }
    $observed[$name] = [int]$Matches[2]
  }
  foreach ($name in $expected.Keys) {
    if (-not $observed.ContainsKey($name) -or $observed[$name] -ne $expected[$name]) {
      throw "Disposable editorial state did not match the clean-install expectation for '$name'"
    }
  }
}

Initialize-LocalDockerContext

if ($Action -eq "setup") {
  $stamp = (New-Hex 16)
  if (-not $Project) { $Project = "illapa-clean-" + $stamp.Substring(0, 12) }
  if (-not $Database) { $Database = "illapa_clean_" + $stamp }
  Assert-SafeIdentity $Project $Database

  $lock = Acquire-ProjectLock $Project
  try {
    $projects = @(Get-ComposeProjects)
    if ($projects | Where-Object { $_.Name -eq $Project }) {
      throw "Compose project already exists: $Project"
    }

    $existingContainers = @(Get-ProjectContainerIds $Project)
    if ($existingContainers.Count -gt 0) {
      throw "Containers already use project identity: $Project"
    }

    $existingNetworks = @(Get-DockerNetworkNames)
    if ($existingNetworks -contains "${Project}_backend") {
      throw "Network name already exists for project identity: $Project"
    }
    if (@(Get-ProjectNetworkIds $Project).Count -gt 0) {
      throw "Networks already use project identity: $Project"
    }

    $existingVolumes = @(Get-DockerVolumes)
    $proposedVolumes = @(Get-ProjectVolumes $Project | ForEach-Object { $_.Name })
    if ($existingVolumes | Where-Object { $proposedVolumes -contains $_ }) {
      throw "One or more named volumes already exist for this identity"
    }

    if (-not $HostPort) {
      $HostPort = 55720
      while ($HostPort -le 55999 -and -not (Test-PortUnused $HostPort)) { $HostPort++ }
    }
    if ($HostPort -lt 55720 -or $HostPort -gt 55999 -or -not (Test-PortUnused $HostPort)) {
      throw "Choose an unused port in the disposable range 55720-55999"
    }

    Write-Output "PROJECT=$Project"
    Write-Output "DATABASE=$Database"
    Write-Output "HOST_PORT=$HostPort"
    Write-Output "HEAD=$(& git rev-parse HEAD 2>$null)"
    Write-Output "RUNNING_SETUP=true"

    Set-ComposeEnvironment $Project $Database $HostPort
    Set-ComposeSecrets

    $args = Compose-Args $Project
    Invoke-Compose (@($args) + @("config","--quiet"))
    Invoke-Compose (@($args) + @("build","cms"))
    Invoke-Compose (@($args) + @("up","-d","postgres"))
    $postgresReady = $false
    for ($i=0; $i -lt 18; $i++) {
      Invoke-Docker -Arguments (@("compose") + $args + @("exec","-T","postgres","pg_isready","-h","127.0.0.1","-U","illapa","-d",$Database))
      if ($LASTEXITCODE -eq 0) { $postgresReady = $true; break }
      Start-Sleep -Seconds 3
    }
    if (-not $postgresReady) { throw "Disposable PostgreSQL did not become ready over TCP" }

    $before = (Invoke-Docker -Arguments (@("compose") + $args + @("exec","-T","postgres","psql","-U","illapa","-d",$Database,"-Atc","SELECT count(*) FROM pg_tables WHERE schemaname='public'")) 2>$null)
    if ($LASTEXITCODE -ne 0 -or [int]$before.Trim() -ne 0) {
      throw "Target is not an empty PostgreSQL database before migration"
    }
    Invoke-Compose (@($args) + @("--profile","ops","run","--rm","migrate"))

    if ((Assert-TargetIdentity $Project $Database) -ne 1) {
      throw "payload_migrations was not created exactly by the migration command"
    }

    if ($UseGeneratedAdmin) {
      $adminEmail = "clean-admin-" + (New-Hex 8) + "@example.test"
      $adminPassword = New-Hex 24
    } else {
      $adminEmail = Read-Host "Disposable administrator email"
      $secure = Read-Host "Disposable administrator password (20+ chars)" -AsSecureString
      $adminPassword = [System.Net.NetworkCredential]::new("", $secure).Password
    }
    if ($adminPassword.Length -lt 20) { throw "Disposable administrator password must contain at least 20 characters" }
    try {
      $env:ILLAPA_CLEAN_SECRET_ADMIN_EMAIL = $adminEmail
      $env:ILLAPA_CLEAN_SECRET_ADMIN_PASSWORD = $adminPassword
      Invoke-Compose (@($args) + @("--profile","ops","run","--rm","provision"))
    } finally {
      Remove-Item Env:ILLAPA_CLEAN_SECRET_ADMIN_EMAIL,Env:ILLAPA_CLEAN_SECRET_ADMIN_PASSWORD -ErrorAction SilentlyContinue
      Remove-Variable adminPassword -ErrorAction SilentlyContinue
      Remove-Variable secure -ErrorAction SilentlyContinue
    }

    Invoke-Compose (@($args) + @("up","-d","cms"))
    $adminStatus = 0
    for ($i=0; $i -lt 30; $i++) {
      try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$HostPort/admin" -MaximumRedirection 0 -TimeoutSec 5 -ErrorAction Stop
        $adminStatus = [int]$response.StatusCode
      } catch {
        $statusCode = $_.Exception.Response.StatusCode.Value__
        if ($statusCode) { $adminStatus = [int]$statusCode }
      }
      if ($adminStatus -in @(200,302,307,308)) { break }
      Start-Sleep -Seconds 3
    }
    if ($adminStatus -notin @(200,302,307,308)) {
      throw "Disposable CMS admin route did not become reachable on loopback (HTTP $adminStatus)"
    }
    Invoke-CleanVerify $Project $Database

    Write-Output "ADMIN_URL=http://127.0.0.1:$HostPort/admin"
    if (-not $KeepRunning) {
      Invoke-Compose (@($args) + @("stop"))
      Write-Output "RUNNING=false"
    } else {
      Write-Output "RUNNING=true"
    }
  } catch {
    Write-Output "SETUP_INCOMPLETE_PROJECT=$Project"
    throw
  } finally {
    Clear-ComposeSecretEnvironment
    if ($lock) { $lock.Dispose() }
  }
} elseif ($Action -eq "verify") {
  if (-not $Project -or -not $Database) { throw "verify requires Project and Database" }
  Assert-SafeIdentity $Project $Database
  Set-ComposeEnvironment $Project $Database ($(if ($HostPort) { $HostPort } else { 55720 }))
  try {
    $null = Assert-ProjectResources $Project -RequireAllVolumes
    Invoke-CleanVerify $Project $Database
  } finally { Clear-ComposeSecretEnvironment }
} elseif ($Action -eq "status") {
  if (-not $Project) { throw "status requires Project" }
  # Without -Database this value is only Compose interpolation for `ps`;
  # status does not open a database connection.
  $databaseForCompose = if ($Database) { $Database } else { "illapa_clean_aaaaaaaaaaaa" }
  Assert-SafeIdentity $Project $databaseForCompose
  Set-ComposeEnvironment $Project $databaseForCompose ($(if ($HostPort) { $HostPort } else { 55720 }))
  try {
    $null = Get-ProjectRecord $Project
    $args = Compose-Args $Project
    Invoke-Compose (@($args) + @("ps","-a"))
  } finally { Clear-ComposeSecretEnvironment }
} elseif ($Action -eq "cleanup") {
  if (-not $Project) { throw "cleanup requires Project" }
  $databaseForCompose = if ($Database) { $Database } else { "illapa_clean_aaaaaaaaaaaa" }
  Assert-SafeIdentity $Project $databaseForCompose
  $lock = Acquire-ProjectLock $Project
  try {
    Set-ComposeEnvironment $Project $databaseForCompose ($(if ($HostPort) { $HostPort } else { 55720 }))
    $resources = Assert-ProjectResources $Project -AllowMissingProject
    $removedContainers = 0
    $removedNetworks = 0
    $removedVolumes = 0
    foreach ($id in $resources.ContainerIds) {
      $null = Assert-ContainerOwnership $id $Project
      $stateOutput = Invoke-Docker -Arguments @("inspect","--format",'{{.State.Running}}',$id) 2>&1
      if ($LASTEXITCODE -ne 0) { throw "Could not verify container state; refusing cleanup" }
      $state = (@($stateOutput) -join "`n").Trim()
      if ($state -notin @("true","false")) { throw "Container state is unreadable; refusing cleanup" }
      if ($state -eq "true") {
        Invoke-Docker -Arguments @("stop","--time","10",$id)
        if ($LASTEXITCODE -ne 0) { throw "Failed to stop verified container $id" }
      }
      $null = Assert-ContainerOwnership $id $Project
      Invoke-Docker -Arguments @("rm",$id)
      if ($LASTEXITCODE -ne 0) { throw "Failed to remove verified container $id" }
      $removedContainers++
    }

    foreach ($id in $resources.NetworkIds) {
      Assert-NetworkOwnership $id $Project -RequireDisconnected
      Invoke-Docker -Arguments @("network","rm",$id)
      if ($LASTEXITCODE -ne 0) { throw "Failed to remove verified network $id" }
      $removedNetworks++
    }

    foreach ($volume in (Get-ProjectVolumes $Project)) {
      $existingVolumes = @(Get-DockerVolumes)
      if ($existingVolumes -contains $volume.Name) {
        $raw = Invoke-Docker -Arguments @("volume","inspect","--format",'{{json .Labels}}',$volume.Name) 2>&1
        if ($LASTEXITCODE -ne 0) { throw "Could not re-verify volume ownership; refusing removal" }
        try { $labels = $raw | ConvertFrom-Json } catch { throw "Volume labels are unreadable; refusing removal" }
        if ($labels.'com.docker.compose.project' -ne $Project -or
            $labels.'com.docker.compose.volume' -ne $volume.Logical) {
          throw "Volume ownership changed during cleanup; refusing removal"
        }
        Invoke-Docker -Arguments @("volume","rm",$volume.Name)
        if ($LASTEXITCODE -ne 0) { throw "Failed to remove exact named volume $($volume.Name)" }
        $removedVolumes++
      }
    }
    Write-Output "CLEANUP_PROJECT=$Project"
    Write-Output "CLEANUP_CONTAINERS=$removedContainers"
    Write-Output "CLEANUP_NETWORKS=$removedNetworks"
    Write-Output "CLEANUP_VOLUMES=$removedVolumes"
  } finally {
    Clear-ComposeSecretEnvironment
    if ($lock) { $lock.Dispose() }
  }
}
