<#
 Persistent human-acceptance CMS instance (mode 3 of 3).

 Modes: (1) development: compose.yaml; (2) disposable QA: clean-install.ps1, secrets live only in the
 process; (3) acceptance: this script. Credentials are generated once, stored outside Git under
 %LOCALAPPDATA%\Illapa\acceptance\<project> protected with Windows DPAPI (current user only) and an
 ACL restricted to the current user, and reloaded for every later command. Nothing secret is printed,
 passed as a process argument or written to Git. The image is built from the exact checked-out SHA.
 Actions: init | adopt | up | stop | recreate-cms | status | backup | restore-check
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][ValidateSet('init','adopt','up','stop','recreate-cms','status','backup','restore-check')][string]$Action,
  [Parameter(Mandatory=$true)][ValidatePattern('^illapa-clean-[a-z0-9][a-z0-9-]{7,63}$')][string]$Project,
  [ValidatePattern('^illapa_clean_[a-z0-9]{12,32}$')][string]$Database,
  [ValidateRange(55720,55999)][int]$HostPort,
  [string]$AdminEmail,
  [string]$BackupFile
)
$ErrorActionPreference = 'Stop'
$composeFile = Join-Path $PSScriptRoot 'clean-install.compose.yaml'
$custody = Join-Path $env:LOCALAPPDATA "Illapa\acceptance\$Project"
$secretNames = @{
  ILLAPA_CLEAN_SECRET_POSTGRES_PASSWORD = 'postgres_password'; ILLAPA_CLEAN_SECRET_DB_OWNER_PASSWORD = 'database_owner_password'
  ILLAPA_CLEAN_SECRET_DB_APP_PASSWORD = 'database_app_password'; ILLAPA_CLEAN_SECRET_DB_READONLY_PASSWORD = 'database_readonly_password'
  ILLAPA_CLEAN_SECRET_PAYLOAD = 'payload_secret'; ILLAPA_CLEAN_SECRET_ATTESTATION_ID = 'attestation_key_id'
  ILLAPA_CLEAN_SECRET_ATTESTATION = 'attestation_key'
}
$volumeKinds = @{ PG = 'pg'; PNPM = 'pnpm'; ROOT_MODULES = 'root_modules'; APP_MODULES = 'app_modules'; NEXT = 'next'; MEDIA = 'media' }

function New-Hex([int]$size) {
  $bytes = [byte[]]::new($size); $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
}
function Protect-Custody {
  New-Item -ItemType Directory -Force -Path $custody | Out-Null
  & icacls $custody /inheritance:r /grant:r "$($env:USERNAME):(OI)(CI)F" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not restrict the custody directory to the current user' }
}
function Save-Protected([string]$name, [string]$plain) {
  $secure = ConvertTo-SecureString $plain -AsPlainText -Force
  Set-Content -LiteralPath (Join-Path $custody "$name.dpapi") -Value (ConvertFrom-SecureString $secure) -Encoding ascii
}
function Read-Protected([string]$name) {
  $path = Join-Path $custody "$name.dpapi"
  if (-not (Test-Path -LiteralPath $path)) { throw "Missing custody item '$name'. This instance cannot be recreated without it." }
  $secure = ConvertTo-SecureString ((Get-Content -LiteralPath $path -Raw).Trim())
  [Net.NetworkCredential]::new('', $secure).Password
}
function Get-Identity { Get-Content -LiteralPath (Join-Path $custody 'identity.json') -Raw | ConvertFrom-Json }
function Set-Environment($id) {
  $suffix = $id.project.Substring('illapa-clean-'.Length)
  $env:ILLAPA_CLEAN_PROJECT = $id.project; $env:ILLAPA_CLEAN_DATABASE = $id.database; $env:ILLAPA_CLEAN_HOST_PORT = [string]$id.port
  $env:ILLAPA_GIT_SHA = [string]$id.sha
  foreach ($k in $volumeKinds.Keys) { Set-Item "Env:ILLAPA_CLEAN_${k}_VOLUME" "illapa_clean_${suffix}_$($volumeKinds[$k])" }
  $env:ILLAPA_CLEAN_PG_VOLUME = "illapa_clean_${suffix}_pg"; $env:ILLAPA_CLEAN_PNPM_VOLUME = "illapa_clean_${suffix}_pnpm"
  $env:ILLAPA_CLEAN_ROOT_MODULES_VOLUME = "illapa_clean_${suffix}_root_modules"; $env:ILLAPA_CLEAN_APP_MODULES_VOLUME = "illapa_clean_${suffix}_app_modules"
  $env:ILLAPA_CLEAN_NEXT_VOLUME = "illapa_clean_${suffix}_next"; $env:ILLAPA_CLEAN_MEDIA_VOLUME = "illapa_clean_${suffix}_media"
}
function Load-Secrets { foreach ($e in $secretNames.Keys) { Set-Item "Env:$e" (Read-Protected $secretNames[$e]) } }
function Clear-Secrets {
  foreach ($e in $secretNames.Keys) { Remove-Item "Env:$e" -ErrorAction SilentlyContinue }
  Remove-Item Env:ILLAPA_CLEAN_SECRET_ADMIN_EMAIL, Env:ILLAPA_CLEAN_SECRET_ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
function Compose([string[]]$arguments) {
  $ErrorActionPreference = 'Continue'
  & docker compose -p $Project -f $composeFile @arguments 2>&1 | ForEach-Object { $_.ToString() }
  if ($LASTEXITCODE -ne 0) { throw "docker compose $($arguments -join ' ') failed" }
}
function Wait-Admin([int]$port) {
  for ($i = 0; $i -lt 60; $i++) {
    try { $r = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$port/admin" -MaximumRedirection 0 -TimeoutSec 5 -ErrorAction Stop; if ($r.StatusCode -in 200,302,307,308) { return } }
    catch { $c = $_.Exception.Response.StatusCode.Value__; if ($c -in 200,302,307,308) { return } }
    Start-Sleep 3
  }
  throw "CMS admin did not answer on 127.0.0.1:$port"
}
function Wait-Postgres($id) {
  for ($i = 0; $i -lt 30; $i++) {
    & docker exec "$Project-postgres-1" pg_isready -h 127.0.0.1 -U illapa -d $id.database 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { return }; Start-Sleep 3
  }
  throw 'PostgreSQL did not become ready'
}
function Image-Revision {
  $labels = (& docker image inspect "$Project-cms:latest" --format '{{json .Config.Labels}}') | ConvertFrom-Json
  $v = $labels.'org.opencontainers.image.revision'; if ($v) { "$v".Trim() } else { '' }
}
function Psql($id, [string]$sql) { (& docker exec "$Project-postgres-1" psql -U illapa -d $id.database -Atc $sql).Trim() }

try {
  switch ($Action) {
    'init' {
      if (-not $Database) { throw 'init requires -Database' }
      if (-not $HostPort) { throw 'init requires -HostPort' }
      if (-not $AdminEmail) { throw 'init requires -AdminEmail' }
      if (Test-Path (Join-Path $custody 'identity.json')) { throw "Instance '$Project' already has custody; use up/recreate-cms. Nothing was changed." }
      if (@(& docker ps -a -q --filter "label=com.docker.compose.project=$Project").Count -gt 0) { throw "Containers already use identity '$Project'" }
      Push-Location (Join-Path $PSScriptRoot '..\..\..')
      try { $dirty = (& git status --porcelain); $sha = (& git rev-parse HEAD).Trim() } finally { Pop-Location }
      if ($dirty) { throw 'The working tree is not clean: the image must be built from an exact published SHA' }
      Protect-Custody
      foreach ($e in @('POSTGRES_PASSWORD', 'DB_OWNER_PASSWORD', 'DB_APP_PASSWORD', 'DB_READONLY_PASSWORD')) { Save-Protected $secretNames["ILLAPA_CLEAN_SECRET_$e"] (New-Hex 24) }
      Save-Protected 'payload_secret' (New-Hex 48); Save-Protected 'attestation_key_id' ('acceptance-' + (New-Hex 4)); Save-Protected 'attestation_key' (New-Hex 32)
      $adminPassword = New-Hex 24
      Save-Protected 'admin_password' $adminPassword
      @{ project = $Project; database = $Database; port = $HostPort; sha = $sha; adminEmail = $AdminEmail } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $custody 'identity.json') -Encoding ascii
      # The only place the first-login password is readable: a user-only file, never printed.
      Set-Content -LiteralPath (Join-Path $custody 'admin-credentials.txt') -Value "email=$AdminEmail`r`npassword=$adminPassword" -Encoding ascii
      $id = Get-Identity; Set-Environment $id; Load-Secrets
      Compose @('config', '--quiet'); Compose @('build', 'cms'); Compose @('up', '-d', 'postgres'); Wait-Postgres $id
      if ([int](Psql $id "SELECT count(*) FROM pg_tables WHERE schemaname='public'") -ne 0) { throw 'Target database is not empty' }
      Compose @('--profile', 'ops', 'run', '--rm', 'migrate')
      $env:ILLAPA_CLEAN_SECRET_ADMIN_EMAIL = $AdminEmail; $env:ILLAPA_CLEAN_SECRET_ADMIN_PASSWORD = $adminPassword
      Compose @('--profile', 'ops', 'run', '--rm', 'provision')
      Remove-Variable adminPassword
      Compose @('up', '-d', 'cms'); Wait-Admin $id.port
      if ((Image-Revision) -ne $id.sha) { throw 'Image revision label does not match the checked-out SHA' }
      Write-Output "ACCEPTANCE_URL=http://127.0.0.1:$($id.port)/admin"; Write-Output "SHA=$($id.sha)"
      Write-Output "CREDENTIALS_FILE=$(Join-Path $custody 'admin-credentials.txt') (readable only by $env:USERNAME)"
    }
    'adopt' {
      # Brings an existing installation under custody by copying its secrets out of its own containers.
      if (-not $Database -or -not $HostPort) { throw 'adopt requires -Database and -HostPort' }
      Protect-Custody
      $sources = @{ postgres_password = 'postgres'; database_owner_password = 'postgres'; database_readonly_password = 'postgres'; database_app_password = 'cms'
        payload_secret = 'cms'; attestation_key_id = 'cms'; attestation_key = 'cms' }
      foreach ($name in $sources.Keys) {
        $value = (& docker exec "$Project-$($sources[$name])-1" cat "/run/secrets/$name")
        if ($LASTEXITCODE -ne 0 -or -not $value) { throw "Could not read '$name' from the running installation (start its containers first)" }
        Save-Protected $name (($value -join '').Trim())
      }
      $sha = Image-Revision
      @{ project = $Project; database = $Database; port = $HostPort; sha = $(if ($sha) { $sha } else { 'unknown' }); adminEmail = 'unknown' } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $custody 'identity.json') -Encoding ascii
      Write-Output "ADOPTED=$Project (secrets stored with DPAPI; image revision label: $(if ($sha) { $sha } else { 'none - built before labels existed' }))"
    }
    'up' { $id = Get-Identity; Set-Environment $id; Load-Secrets; Compose @('up', '-d'); Wait-Admin $id.port; Write-Output "UP http://127.0.0.1:$($id.port)/admin" }
    'stop' { $id = Get-Identity; Set-Environment $id; Compose @('stop'); Write-Output 'STOPPED' }
    'recreate-cms' { $id = Get-Identity; Set-Environment $id; Load-Secrets; Compose @('up', '-d', '--force-recreate', '--no-deps', 'cms'); Wait-Admin $id.port; Write-Output 'CMS_RECREATED' }
    'status' {
      $id = Get-Identity; Set-Environment $id
      Compose @('ps', '-a')
      Write-Output "IDENTITY_SHA=$($id.sha)"; Write-Output "IMAGE_REVISION=$(Image-Revision)"
      Write-Output "USERS=$(Psql $id 'SELECT count(*) FROM users')"; Write-Output "SITES=$(Psql $id 'SELECT count(*) FROM sites')"
      Write-Output "PUBLISHED_PORTS=$((& docker ps --filter "label=com.docker.compose.project=$Project" --format '{{.Names}} {{.Ports}}') -join '; ')"
    }
    'backup' {
      $id = Get-Identity; Set-Environment $id
      $dir = Join-Path $custody 'backups'; New-Item -ItemType Directory -Force -Path $dir | Out-Null
      $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'; $file = Join-Path $dir "$stamp.dump"
      & docker exec "$Project-postgres-1" pg_dump -U illapa -d $id.database -Fc -f /tmp/backup.dump; if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed' }
      & docker cp "$Project-postgres-1:/tmp/backup.dump" $file | Out-Null; & docker exec "$Project-postgres-1" rm -f /tmp/backup.dump
      Write-Output "BACKUP=$file USERS=$(Psql $id 'SELECT count(*) FROM users') SITES=$(Psql $id 'SELECT count(*) FROM sites')"
    }
    'restore-check' {
      # Restores a backup into a separate, throwaway PostgreSQL container; never touches the instance.
      $id = Get-Identity
      if (-not $BackupFile) { $BackupFile = (Get-ChildItem (Join-Path $custody 'backups') -Filter *.dump | Sort-Object Name | Select-Object -Last 1).FullName }
      $name = "$Project-restorecheck"; $pw = New-Hex 12
      & docker rm -f $name 2>$null | Out-Null
      & docker run -d --name $name -e POSTGRES_PASSWORD=$pw -e POSTGRES_DB=restorecheck postgres:17-alpine | Out-Null
      try {
        for ($i = 0; $i -lt 30; $i++) { & docker exec $name pg_isready -U postgres 2>$null | Out-Null; if ($LASTEXITCODE -eq 0) { break }; Start-Sleep 2 }
        Start-Sleep 3
        & docker cp $BackupFile "${name}:/tmp/restore.dump" | Out-Null
        & docker exec $name pg_restore -U postgres -d restorecheck --no-owner --no-privileges /tmp/restore.dump 2>&1 | Out-Null
        $users = (& docker exec $name psql -U postgres -d restorecheck -Atc 'SELECT count(*) FROM users').Trim()
        $sites = (& docker exec $name psql -U postgres -d restorecheck -Atc 'SELECT count(*) FROM sites').Trim()
        $migrations = (& docker exec $name psql -U postgres -d restorecheck -Atc 'SELECT count(*) FROM payload_migrations').Trim()
        Write-Output "RESTORED_USERS=$users RESTORED_SITES=$sites MIGRATIONS=$migrations FROM=$BackupFile"
      } finally { & docker rm -f $name | Out-Null }
    }
  }
} finally { Clear-Secrets }
