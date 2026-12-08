$ErrorActionPreference = 'Stop'
$cleanInstall = Join-Path $PSScriptRoot 'clean-install.ps1'
$composePath = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'clean-install.compose.yaml'))
$project = 'illapa-clean-test123456'
$database = 'illapa_clean_abcdef123456'
$suffix = $project.Substring('illapa-clean-'.Length)
$goodContainer = 'a' * 64
$foreignContainer = 'b' * 64
$testRoot = Join-Path $env:TEMP ('illapa-clean-install-mocks-' + [Guid]::NewGuid().ToString('N'))

function Assert-True([bool]$condition, [string]$message) {
  if (-not $condition) { throw $message }
}

function New-ProjectJson([string]$file) {
  $record = [pscustomobject]@{ Name = $project; ConfigFiles = $file }
  return '[' + (ConvertTo-Json -InputObject $record -Compress) + ']'
}

function New-Labels([string]$projectName, [string]$key, [string]$value) {
  $labels = [ordered]@{
    'com.docker.compose.project' = $projectName
    $key = $value
  }
  return ConvertTo-Json -InputObject $labels -Compress
}

function New-ContainerLabels([string]$projectName, [string]$service, [string]$composeFilePath) {
  $labels = [ordered]@{
    'com.docker.compose.project' = $projectName
    'com.docker.compose.service' = $service
    'com.docker.compose.project.config_files' = $composeFilePath
  }
  return ConvertTo-Json -InputObject $labels -Compress
}

function Reset-Mock {
  $global:MockCalls = New-Object System.Collections.ArrayList
  $global:MockProjectJson = New-ProjectJson $composePath
  $global:MockContainerIds = @()
  $global:MockNetworkIds = @()
  $global:MockAllNetworkNames = @()
  $global:MockVolumes = @()
  $global:MockContainerLabels = @{}
  $global:MockNetworkLabels = @{}
  $global:MockVolumeLabels = @{}
  $global:MockNetworkNames = @{}
  $global:MockNetworkAttachments = @{}
  $global:MockSqlOutput = @()
}

function Invoke-ExpectedFailure([string]$action, [string]$db = $database) {
  $failed = $false
  try {
    & $cleanInstall -Action $action -Project $project -Database $db 2>&1 | Out-Null
  } catch {
    $failed = $true
  }
  Assert-True $failed "Expected clean-install $action to fail closed"
}

function global:docker {
  Assert-True ([string]::IsNullOrEmpty($env:ILLAPA_CLEAN_SECRET_PAYLOAD)) 'Inventory or verification generated a Payload credential'
  Assert-True ([string]::IsNullOrEmpty($env:ILLAPA_CLEAN_SECRET_DB_APP_PASSWORD)) 'Inventory or verification generated a database credential'
  $dockerArgs = @($args)
  if ($dockerArgs.Count -ge 2 -and $dockerArgs[0] -eq '--context') {
    $dockerArgs = @($dockerArgs | Select-Object -Skip 2)
  }
  $command = $dockerArgs -join ' '
  $null = $global:MockCalls.Add($command)
  $global:LASTEXITCODE = 0

  if ($command -eq 'context show') { return 'desktop-linux' }
  if ($command -like 'context inspect *') { return 'npipe:////./pipe/dockerDesktopLinuxEngine' }
  if ($command -eq 'compose ls --all --format json') { return $global:MockProjectJson }
  if ($command -like 'ps --all --quiet --no-trunc *') { return $global:MockContainerIds }
  if ($command -like 'network ls --quiet --no-trunc *') { return $global:MockNetworkIds }
  if ($command -eq 'network ls --format {{.Name}}') { return $global:MockAllNetworkNames }
  if ($command -eq 'volume ls --format {{.Name}}') { return $global:MockVolumes }
  if ($command -match '^inspect --format \{\{json \.Config\.Labels\}\} ') {
    $id = ($command -split ' ')[-1]
    return $global:MockContainerLabels[$id]
  }
  if ($command -match '^inspect --format \{\{\.State\.Running\}\} ') { return 'false' }
  if ($command -match '^network inspect --format \{\{json \.Labels\}\} ') {
    $id = ($command -split ' ')[-1]
    return $global:MockNetworkLabels[$id]
  }
  if ($command -match '^network inspect --format \{\{\.Name\}\} ') {
    $id = ($command -split ' ')[-1]
    return $global:MockNetworkNames[$id]
  }
  if ($command -match '^network inspect --format \{\{json \.Containers\}\} ') {
    $id = ($command -split ' ')[-1]
    return $global:MockNetworkAttachments[$id]
  }
  if ($command -match '^volume inspect --format \{\{json \.Labels\}\} ') {
    $name = ($command -split ' ')[-1]
    return $global:MockVolumeLabels[$name]
  }
  if ($command -like 'compose * psql *') { return $global:MockSqlOutput }
  if ($command -match '^(stop|rm|network rm|volume rm) ') { return $command }
}

$overrides = @{}
foreach ($name in @('DOCKER_CONTEXT','DOCKER_HOST','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH')) {
  $overrides[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
  [Environment]::SetEnvironmentVariable($name, $null, 'Process')
}
$previousLocalAppData = $env:LOCALAPPDATA

try {
  New-Item -ItemType Directory -Path $testRoot -Force | Out-Null
  $env:LOCALAPPDATA = $testRoot

  Reset-Mock
  $global:MockContainerIds = @($goodContainer, $foreignContainer)
  $global:MockContainerLabels[$goodContainer] = New-ContainerLabels $project 'postgres' $composePath
  $foreignPath = Join-Path $PSScriptRoot 'foreign.compose.yaml'
  $global:MockContainerLabels[$foreignContainer] = New-ContainerLabels $project 'postgres' $foreignPath
  Invoke-ExpectedFailure 'cleanup'
  $mutations = @($global:MockCalls | Where-Object { $_ -match '^(stop|rm|network rm|volume rm) ' })
  Assert-True ($mutations.Count -eq 0) 'Foreign Compose container was targeted during cleanup'

  Reset-Mock
  $global:MockContainerIds = @($goodContainer)
  $global:MockContainerLabels[$goodContainer] = New-ContainerLabels $project 'postgres' $composePath
  $cleanupOutput = @(& $cleanInstall -Action cleanup -Project $project -Database $database)
  Assert-True ($global:MockCalls -contains "rm $goodContainer") 'Verified container was not removed by its exact ID'
  Assert-True (@($global:MockCalls | Where-Object { $_ -match '^compose .*down' }).Count -eq 0) 'Successful cleanup used compose down'
  Assert-True ($cleanupOutput -contains 'CLEANUP_CONTAINERS=1') 'Cleanup did not report the removed container count'

  Reset-Mock
  $env:DOCKER_HOST = 'tcp://remote.example.invalid:2376'
  Invoke-ExpectedFailure 'cleanup'
  Assert-True ($global:MockCalls.Count -eq 0) 'Docker was called while a remote endpoint override was set'
  $env:DOCKER_HOST = $null

  Reset-Mock
  $global:MockProjectJson = '{"Name":"' + $project + '","ConfigFiles":"' + $composePath + '"}'
  Invoke-ExpectedFailure 'cleanup'
  $mutations = @($global:MockCalls | Where-Object { $_ -match '^(stop|rm|network rm|volume rm) ' })
  Assert-True ($mutations.Count -eq 0) 'Malformed project inventory caused a cleanup mutation'

  Reset-Mock
  $global:MockProjectJson = '[{"Name":7,"ConfigFiles":"' + $composePath + '"}]'
  Invoke-ExpectedFailure 'cleanup'
  $mutations = @($global:MockCalls | Where-Object { $_ -match '^(stop|rm|network rm|volume rm) ' })
  Assert-True ($mutations.Count -eq 0) 'Invalid project record caused a cleanup mutation'

  Reset-Mock
  $global:MockProjectJson = New-ProjectJson ($composePath + ',C:\foreign.compose.yaml')
  Invoke-ExpectedFailure 'cleanup'
  $mutations = @($global:MockCalls | Where-Object { $_ -match '^(stop|rm|network rm|volume rm) ' })
  Assert-True ($mutations.Count -eq 0) 'Aggregate Compose file inventory was accepted'

  Reset-Mock
  $global:MockProjectJson = '[]'
  $global:MockAllNetworkNames = @("${project}_backend")
  Invoke-ExpectedFailure 'setup'
  Assert-True (@($global:MockCalls | Where-Object { $_ -match '^compose .* (build|up) ' }).Count -eq 0) 'Setup reused an existing network name'

  Reset-Mock
  $global:MockProjectJson = '[]'
  $volumeName = "illapa_clean_${suffix}_pg"
  $global:MockVolumes = @($volumeName)
  $global:MockVolumeLabels[$volumeName] = New-Labels $project 'com.docker.compose.volume' 'illapa_clean_pgdata'
  $cleanupOutput = @(& $cleanInstall -Action cleanup -Project $project -Database $database)
  Assert-True ($global:MockCalls -contains "volume rm $volumeName") 'Orphaned owned volume was not removed on retry'
  Assert-True (@($global:MockCalls | Where-Object { $_ -match '^compose .*down' }).Count -eq 0) 'Cleanup used compose down'
  Assert-True ($cleanupOutput -contains 'CLEANUP_VOLUMES=1') 'Cleanup did not report the removed volume count'

  Reset-Mock
  $global:MockProjectJson = '[]'
  $networkId = 'c' * 64
  $global:MockNetworkIds = @($networkId)
  $global:MockNetworkLabels[$networkId] = New-Labels $project 'com.docker.compose.network' 'backend'
  $global:MockNetworkNames[$networkId] = "${project}_backend"
  $global:MockNetworkAttachments[$networkId] = '{}'
  $cleanupOutput = @(& $cleanInstall -Action cleanup -Project $project -Database $database)
  Assert-True ($global:MockCalls -contains "network rm $networkId") 'Verified empty project network was not removed'
  Assert-True ($cleanupOutput -contains 'CLEANUP_NETWORKS=1') 'Cleanup did not report the removed network count'

  Reset-Mock
  $global:MockProjectJson = New-ProjectJson $composePath
  foreach ($volume in @(
    @{ Name = "illapa_clean_${suffix}_pg"; Logical = 'illapa_clean_pgdata' },
    @{ Name = "illapa_clean_${suffix}_pnpm"; Logical = 'illapa_clean_pnpm_store' },
    @{ Name = "illapa_clean_${suffix}_root_modules"; Logical = 'illapa_clean_root_modules' },
    @{ Name = "illapa_clean_${suffix}_app_modules"; Logical = 'illapa_clean_app_modules' },
    @{ Name = "illapa_clean_${suffix}_next"; Logical = 'illapa_clean_next' },
    @{ Name = "illapa_clean_${suffix}_media"; Logical = 'illapa_clean_media' }
  )) {
    $global:MockVolumes += $volume.Name
    $global:MockVolumeLabels[$volume.Name] = New-Labels $project 'com.docker.compose.volume' $volume.Logical
  }
  $global:MockSqlOutput = @('users=1','administrators=1','sites=3','sites=0')
  Invoke-ExpectedFailure 'verify'
  Assert-True (@($global:MockCalls | Where-Object { $_ -match '^compose .* psql ' }).Count -eq 1) 'Duplicate-count check did not reach the verification query'

  Reset-Mock
  $invalidIdentityFailed = $false
  try { & $cleanInstall -Action status -Project $project -Database 'production' | Out-Null } catch { $invalidIdentityFailed = $true }
  Assert-True $invalidIdentityFailed 'Status ignored an explicitly invalid database identity'
  Assert-True (@($global:MockCalls | Where-Object { $_ -match '^compose ' }).Count -eq 0) 'Invalid status identity reached Compose'

  Reset-Mock
  $unsafePortFailed = $false
  try { & $cleanInstall -Action cleanup -Project $project -Database $database -HostPort 3001 | Out-Null } catch { $unsafePortFailed = $true }
  Assert-True $unsafePortFailed 'Cleanup accepted a port outside the disposable range'
  Assert-True (@($global:MockCalls | Where-Object { $_ -match '^(stop|rm|network rm|volume rm) ' }).Count -eq 0) 'Unsafe cleanup port caused a resource mutation'

  Write-Output 'PowerShell mocked Docker safeguards passed'
} finally {
  $env:LOCALAPPDATA = $previousLocalAppData
  foreach ($name in $overrides.Keys) {
    [Environment]::SetEnvironmentVariable($name, $overrides[$name], 'Process')
  }
  if (Test-Path -LiteralPath $testRoot) {
    Remove-Item -LiteralPath $testRoot -Recurse -Force
  }
}
