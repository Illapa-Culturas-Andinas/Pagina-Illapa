# Library of the persistent acceptance tool (see acceptance.ps1). Everything that can fail safely is here
# so acceptance.tests.ps1 can drive it with a mocked Docker and temporary directories.
# Windows PowerShell 5.1 compatible. Nothing here prints or passes a secret as an argument.
Set-StrictMode -Version 2

$script:DockerContext = $null
$script:Docker = $null          # test hook: scriptblock taking [string[]] and returning @{ Exit = n; Out = @(...) }
$script:ComposeFiles = @()

# ---------- Docker wrapper: every failure is an explicit exception ----------
function Invoke-Docker {
  param([string[]]$Arguments, [switch]$AllowFail)
  $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'   # 5.1 turns native stderr into ErrorRecords
  try {
    if ($script:Docker) { $r = & $script:Docker $Arguments }
    else {
      $out = & docker --context $script:DockerContext @Arguments 2>&1 | ForEach-Object { $_.ToString() }
      $r = @{ Exit = $LASTEXITCODE; Out = @($out) }
    }
  } finally { $ErrorActionPreference = $previous }
  if ($r.Exit -ne 0 -and -not $AllowFail) {
    $what = ($Arguments | Select-Object -First 3) -join ' '
    throw "docker $what failed (exit $($r.Exit)): $((@($r.Out) | Select-Object -Last 2) -join ' ')"
  }
  $r
}
function Invoke-Compose { param([string[]]$Arguments, [switch]$AllowFail)
  $base = @('compose', '-p', $script:Project)
  foreach ($file in $script:ComposeFiles) { $base += @('-f', $file) }
  Invoke-Docker -Arguments ($base + $Arguments) -AllowFail:$AllowFail
}
function Docker-Text { param([string[]]$Arguments) ((Invoke-Docker -Arguments $Arguments).Out -join "`n").Trim() }

function Assert-LocalDocker {
  foreach ($name in @('DOCKER_CONTEXT', 'DOCKER_HOST', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH')) {
    if (-not [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) { throw "Unset Docker endpoint override '$name': secrets must never reach a non-local daemon" }
  }
  $context = ((& docker context show 2>&1) -join '').Trim()
  if ($LASTEXITCODE -ne 0 -or $context -notmatch '^[A-Za-z0-9][A-Za-z0-9_.-]*$') { throw 'Could not resolve the local Docker context' }
  $endpoint = ((& docker context inspect --format '{{.Endpoints.docker.Host}}' $context 2>&1) -join '').Trim()
  if ($endpoint -notmatch '^npipe:/{2,4}\./pipe/[A-Za-z0-9_.-]+$') { throw "Docker context '$context' is not a local Windows named-pipe endpoint; refusing to load secrets" }
  $script:DockerContext = $context
}

# ---------- Ownership: this tool only ever removes what it labelled itself ----------
function Get-OwnedLabels([string]$kind, [string]$run) { @('--label', "illapa.acceptance.owner=$($script:Project)", '--label', "illapa.acceptance.kind=$kind", '--label', "illapa.acceptance.run=$run") }
function Assert-Owned {
  param([ValidateSet('container', 'volume')][string]$Type, [string]$Name, [string]$Kind, [string]$Run)
  $inspect = if ($Type -eq 'container') { @('inspect', '--format', '{{json .Config.Labels}}', $Name) } else { @('volume', 'inspect', '--format', '{{json .Labels}}', $Name) }
  $json = (Invoke-Docker -Arguments $inspect -AllowFail)
  if ($json.Exit -ne 0) { return $false }          # nothing by that name: nothing to remove
  $labels = ($json.Out -join '') | ConvertFrom-Json
  $get = { param($key) if ($null -ne $labels -and $labels.PSObject.Properties.Name -contains $key) { $labels.$key } else { $null } }
  if ((& $get 'illapa.acceptance.owner') -ne $script:Project -or (& $get 'illapa.acceptance.kind') -ne $Kind -or (& $get 'illapa.acceptance.run') -ne $Run) {
    throw "Refusing to remove $Type '$Name': it is not owned by this tool run (labels do not match)"
  }
  $true
}
function Remove-Owned {
  param([ValidateSet('container', 'volume')][string]$Type, [string]$Name, [string]$Kind, [string]$Run)
  if (Assert-Owned -Type $Type -Name $Name -Kind $Kind -Run $Run) {
    $cmd = if ($Type -eq 'container') { @('rm', '-f', '-v', $Name) } else { @('volume', 'rm', '-f', $Name) }
    Invoke-Docker -Arguments $cmd | Out-Null
  }
}

# ---------- Paths: no reparse points anywhere on the way ----------
function Assert-NoReparsePath([string]$path) {
  $current = [IO.Path]::GetFullPath($path)
  while ($current) {
    if (Test-Path -LiteralPath $current) {
      $item = Get-Item -LiteralPath $current -Force
      if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Unsafe path: '$current' is a reparse point (junction or symbolic link)" }
    }
    $parent = Split-Path -Path $current -Parent
    if (-not $parent -or $parent -eq $current) { break }
    $current = $parent
  }
}
function Get-TreeItems([string]$root) {
  # Manual walk that refuses to descend through reparse points instead of following them.
  $stack = New-Object System.Collections.Stack; $stack.Push($root)
  while ($stack.Count) {
    $dir = $stack.Pop()
    foreach ($child in Get-ChildItem -LiteralPath $dir -Force) {
      if ($child.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Unsafe custody content: '$($child.FullName)' is a reparse point" }
      $child
      if ($child.PSIsContainer) { $stack.Push($child.FullName) }
    }
  }
}
function Protect-Custody([string]$custody) {
  Assert-NoReparsePath $custody
  New-Item -ItemType Directory -Force -Path $custody | Out-Null
  Assert-NoReparsePath $custody
  $me = [Security.Principal.WindowsIdentity]::GetCurrent().User
  $items = @(Get-Item -LiteralPath $custody -Force) + @(Get-TreeItems $custody)
  foreach ($item in $items) {
    $acl = $item.GetAccessControl([Security.AccessControl.AccessControlSections]::Access)   # DACL only: no SeSecurityPrivilege
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($rule in @($acl.Access)) { [void]$acl.RemoveAccessRuleAll($rule) }
    $flags = if ($item.PSIsContainer) { 'ContainerInherit,ObjectInherit' } else { 'None' }
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($me, 'FullControl', $flags, 'None', 'Allow'))
    $item.SetAccessControl($acl)
    $check = @($item.GetAccessControl([Security.AccessControl.AccessControlSections]::Access).Access)
    if ($check.Count -ne 1 -or $check[0].AccessControlType -ne 'Allow' -or $check[0].FileSystemRights -ne 'FullControl' -or
        $check[0].IdentityReference.Translate([Security.Principal.SecurityIdentifier]) -ne $me -or $check[0].IsInherited) {
      throw "Could not restrict '$($item.Name)' to exactly one full-control entry for the current user"
    }
  }
}
function Assert-InsideCustody([string]$custody, [string]$path) {
  Assert-NoReparsePath $path
  $root = [IO.Path]::GetFullPath($custody).TrimEnd('\') + '\'
  if (-not [IO.Path]::GetFullPath($path).StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { throw "'$path' is outside the custody directory" }
}

# ---------- Custody records: atomic writes ----------
function Write-Json([string]$path, $value) {
  Assert-NoReparsePath $path
  $temp = "$path.tmp"
  $value | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $temp -Encoding ascii
  # File.Replace keeps the destination intact if anything fails; Move-Item -Force may delete it first.
  if (Test-Path -LiteralPath $path) { [IO.File]::Replace($temp, $path, [NullString]::Value) } else { [IO.File]::Move($temp, $path) }
}
function Read-Json([string]$path) { Assert-NoReparsePath $path; Get-Content -LiteralPath $path -Raw | ConvertFrom-Json }

# One mutating operation per project at a time: an exclusive handle on a lock file in the custody.
function Enter-Operation([string]$custody) {
  $path = Join-Path $custody 'operation.lock'
  try { [IO.File]::Open($path, 'OpenOrCreate', 'ReadWrite', 'None') }
  catch { throw "Another acceptance operation is running for this project (could not take '$path')" }
}

# ---------- Migrations: the schema must match the candidate ----------
function Get-ExpectedMigrations([string]$checkout) {
  $dir = Join-Path $checkout 'apps\cms\src\migrations'
  @(Get-ChildItem -LiteralPath $dir -Filter '2*.ts' | ForEach-Object { $_.BaseName } | Sort-Object)
}
# Checks that every migration NAME the candidate ships is recorded as applied. It is not an audit of the schema itself.
function Assert-SchemaMatches([string[]]$applied, [string[]]$expected) {
  $missing = @($expected | Where-Object { $applied -notcontains $_ })
  if ($missing.Count) { throw "Expected migrations are not applied: $($missing.Count) missing (first: $($missing[0]))" }
}
# The restored CMS must be the container that answers on the port: running, the expected image ID, that image's revision label,
# and the published 127.0.0.1 port. Checked BEFORE any credential is sent and before success is reported.
function Assert-ContainerIdentity([string]$container, [string]$expectedImageId, [string]$expectedSha, [int]$hostPort) {
  $r = Invoke-Docker -Arguments @('inspect', '--format', '{{.State.Running}}|{{.Image}}', $container) -AllowFail
  if ($r.Exit -ne 0) { throw "Container '$container' cannot be inspected" }
  $parts = (($r.Out -join '').Trim()) -split '\|'
  if ($parts[0] -ne 'true') { throw "Container '$container' is not running" }
  if ($parts[1] -ne $expectedImageId) { throw "Container '$container' does not run the expected image ($($parts[1]) instead of $expectedImageId)" }
  $l = Invoke-Docker -Arguments @('image', 'inspect', '--format', '{{json .Config.Labels}}', $parts[1]) -AllowFail
  $labels = if ($l.Exit -eq 0) { ($l.Out -join '') | ConvertFrom-Json } else { $null }
  $revision = if ($labels -and $labels.PSObject.Properties.Name -contains 'org.opencontainers.image.revision') { $labels.'org.opencontainers.image.revision' } else { '' }
  if ($revision -ne $expectedSha) { throw "The image of '$container' carries revision '$revision', expected '$expectedSha'" }
  $p = Invoke-Docker -Arguments @('port', $container, '3001/tcp') -AllowFail
  if ($p.Exit -ne 0 -or -not (@($p.Out) | Where-Object { "$_".Trim() -match "^127\.0\.0\.1:$hostPort$|-> 127\.0\.0\.1:$hostPort$" })) { throw "Container '$container' does not publish 127.0.0.1:$hostPort" }
}

# ---------- Upgrade journal and phases ----------
# Phases before 'migrating' never touched PostgreSQL: the previous image can be restored (image rollback).
# From 'migrating' on the schema may have changed: no previous image is started automatically; the only
# automatic path is forward (-Resume) or restoring the backup into a NEW instance (restore-instance).
$script:PhaseOrder = @('planned', 'built', 'quiesced', 'backed-up', 'migrating', 'migrated', 'recreated', 'committed')
function Test-SchemaMayHaveChanged([string]$phase) { $script:PhaseOrder.IndexOf($phase) -ge $script:PhaseOrder.IndexOf('migrating') }
function Set-Phase([string]$custody, $journal, [string]$phase) {
  $journal.phase = $phase
  Write-Json (Join-Path $custody 'upgrade-journal.json') $journal
}
function Get-Journal([string]$custody) {
  $path = Join-Path $custody 'upgrade-journal.json'
  if (Test-Path -LiteralPath $path) { Read-Json $path } else { $null }
}

# ---------- Waiting: a timeout is a failure, never "available" ----------
function Pause-Between([int]$seconds) { if (-not $env:ILLAPA_ACCEPTANCE_NOSLEEP) { Start-Sleep $seconds } }   # the knob exists for tests only
function Wait-Admin([int]$port) {
  for ($i = 0; $i -lt 60; $i++) {
    try { $r = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$port/admin" -MaximumRedirection 0 -TimeoutSec 5 -ErrorAction Stop; if ($r.StatusCode -in 200, 302, 307, 308) { return } }
    catch { $c = 0; if ($_.Exception.Response) { $c = [int]$_.Exception.Response.StatusCode }; if ($c -in 200, 302, 307, 308) { return } }
    Pause-Between 3
  }
  throw "CMS admin did not answer on 127.0.0.1:$port"
}
function Wait-Postgres([string]$container, [string]$database) {
  for ($i = 0; $i -lt 40; $i++) {
    if ((Invoke-Docker -Arguments @('exec', $container, 'pg_isready', '-h', '127.0.0.1', '-U', 'illapa', '-d', $database) -AllowFail).Exit -eq 0) { return }
    Pause-Between 3
  }
  throw "PostgreSQL in '$container' did not become ready (a timeout is not availability)"
}
