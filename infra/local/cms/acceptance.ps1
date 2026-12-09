<#
 Persistent human-acceptance CMS instance (mode 3 of 3).

 Modes: (1) development: compose.yaml; (2) disposable QA: clean-install.ps1, secrets live only in the
 process; (3) acceptance: this script. Credentials are generated once, stored outside Git under
 %LOCALAPPDATA%\Illapa\acceptance\<project> protected with Windows DPAPI (current user only) and an
 ACL restricted to the current user, and reloaded for every later command. Nothing secret is printed,
 passed as a process argument or written to Git. The image is built from the exact checked-out SHA.
 Actions: init | adopt | upgrade | up | stop | recreate-cms | status | backup | restore-check
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][ValidateSet('init','adopt','upgrade','up','stop','recreate-cms','status','backup','restore-check')][string]$Action,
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

function Assert-LocalDocker {
  foreach ($name in @('DOCKER_CONTEXT', 'DOCKER_HOST', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH')) {
    if (-not [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) { throw "Unset Docker endpoint override '$name': secrets must never reach a non-local daemon" }
  }
  $context = ((& docker context show 2>&1) -join '').Trim()
  if ($LASTEXITCODE -ne 0 -or $context -notmatch '^[A-Za-z0-9][A-Za-z0-9_.-]*$') { throw 'Could not resolve the local Docker context' }
  $endpoint = ((& docker context inspect --format '{{.Endpoints.docker.Host}}' $context 2>&1) -join '').Trim()
  if ($endpoint -notmatch '^npipe:/{2,4}\./pipe/[A-Za-z0-9_.-]+$') { throw "Docker context '$context' is not a local Windows named-pipe endpoint; refusing to load secrets" }
  $script:dockerContext = $context   # every later call is pinned to this validated context
}
function Invoke-Local { & docker --context $script:dockerContext @args }
function New-Hex([int]$size) {
  $bytes = [byte[]]::new($size); $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
}
function Protect-Custody {
  New-Item -ItemType Directory -Force -Path $custody | Out-Null
  $me = [Security.Principal.WindowsIdentity]::GetCurrent().User
  # The directory and every existing item get a protected ACL with exactly one entry: this user. Nothing inherited, nothing else.
  foreach ($item in @(Get-Item -LiteralPath $custody -Force) + @(Get-ChildItem -LiteralPath $custody -Recurse -Force)) {
    # DACL only: touching the audit section would need SeSecurityPrivilege.
    $acl = $item.GetAccessControl([Security.AccessControl.AccessControlSections]::Access)
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($rule in @($acl.Access)) { [void]$acl.RemoveAccessRuleAll($rule) }
    $flags = if ($item.PSIsContainer) { 'ContainerInherit,ObjectInherit' } else { 'None' }
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($me, 'FullControl', $flags, 'None', 'Allow'))
    $item.SetAccessControl($acl)
    $check = $item.GetAccessControl([Security.AccessControl.AccessControlSections]::Access).Access
    if (@($check).Count -ne 1 -or $check[0].IdentityReference.Translate([Security.Principal.SecurityIdentifier]) -ne $me) { throw "Could not restrict '$($item.Name)' to the current user" }
  }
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
function Write-Identity($record) {
  $target = Join-Path $custody 'identity.json'; $temp = "$target.tmp"
  $record | ConvertTo-Json | Set-Content -LiteralPath $temp -Encoding ascii
  Move-Item -LiteralPath $temp -Destination $target -Force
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
  Invoke-Local compose -p $Project -f $composeFile @arguments 2>&1 | ForEach-Object { $_.ToString() }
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
    Invoke-Local exec "$Project-postgres-1" pg_isready -h 127.0.0.1 -U illapa -d $id.database 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { return }; Start-Sleep 3
  }
  throw 'PostgreSQL did not become ready'
}
function Image-Revision {
  $labels = (Invoke-Local image inspect "$Project-cms:latest" --format '{{json .Config.Labels}}') | ConvertFrom-Json
  $v = $labels.'org.opencontainers.image.revision'; if ($v) { "$v".Trim() } else { '' }
}
function Image-Id { ((Invoke-Local image inspect "$Project-cms:latest" --format '{{.Id}}' 2>$null) -join '').Trim() }
function Assert-PinnedImage($id) {
  if (-not $id.imageId) { throw "No image ID is recorded for '$Project'. Run -Action upgrade (builds from the checked-out SHA) so the code that runs is the code on record." }
  if ((Image-Id) -ne $id.imageId) { throw "The local image '$Project-cms:latest' is not the one recorded for this instance (SHA $($id.sha)); refusing to start different code" }
}
function Psql($id, [string]$sql) { (Invoke-Local exec "$Project-postgres-1" psql -U illapa -d $id.database -Atc $sql).Trim() }

try {
  Assert-LocalDocker
  switch ($Action) {
    'init' {
      if (-not $Database) { throw 'init requires -Database' }
      if (-not $HostPort) { throw 'init requires -HostPort' }
      if (-not $AdminEmail) { throw 'init requires -AdminEmail' }
      if (Test-Path (Join-Path $custody 'identity.json')) { throw "Instance '$Project' already has custody; use up/recreate-cms. Nothing was changed." }
      if (@(Invoke-Local ps -a -q --filter "label=com.docker.compose.project=$Project").Count -gt 0) { throw "Containers already use identity '$Project'" }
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
      Compose @('config', '--quiet'); Compose @('build', 'cms')
      $record = Get-Content -LiteralPath (Join-Path $custody 'identity.json') -Raw | ConvertFrom-Json
      $record | Add-Member -NotePropertyName imageId -NotePropertyValue (Image-Id) -Force
      $record | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $custody 'identity.json') -Encoding ascii
      $id = Get-Identity
      Compose @('up', '-d', 'postgres'); Wait-Postgres $id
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
        $value = (Invoke-Local exec "$Project-$($sources[$name])-1" cat "/run/secrets/$name")
        if ($LASTEXITCODE -ne 0 -or -not $value) { throw "Could not read '$name' from the running installation (start its containers first)" }
        Save-Protected $name (($value -join '').Trim())
      }
      $sha = Image-Revision
      @{ project = $Project; database = $Database; port = $HostPort; sha = $(if ($sha) { $sha } else { 'unknown' }); adminEmail = 'unknown'; imageId = ((Invoke-Local inspect "$Project-cms-1" --format '{{.Image}}') -join '').Trim() } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $custody 'identity.json') -Encoding ascii
      Write-Output "ADOPTED=$Project (secrets stored with DPAPI; image revision label: $(if ($sha) { $sha } else { 'none - built before labels existed' }))"
    }
    'upgrade' {
      # New code, same data. Order: backup, build the candidate, migrate, recreate only the CMS, verify, and only then
      # record the new SHA/image. Any failure after the build rolls the image tag and the container back; the custody
      # record (SHA, image ID) is replaced atomically at the very end. PostgreSQL, volumes and secrets are untouched.
      $id = Get-Identity
      Push-Location (Join-Path $PSScriptRoot '..\..\..')
      try { $dirty = (& git status --porcelain); $sha = (& git rev-parse HEAD).Trim() } finally { Pop-Location }
      if ($dirty) { throw 'The working tree is not clean: the image must be built from an exact published SHA' }
      $backupOut = & powershell -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath -Action backup -Project $Project 2>&1
      if ($LASTEXITCODE -ne 0) { throw "The pre-upgrade backup failed; nothing was changed: $(($backupOut | Select-Object -Last 1))" }
      Push-Location (Join-Path $PSScriptRoot '..\..\..')
      try { if ((& git status --porcelain) -or (& git rev-parse HEAD).Trim() -ne $sha) { throw 'The checkout changed during the backup; aborting before building' } } finally { Pop-Location }
      $previousImage = Image-Id
      $env:ILLAPA_GIT_SHA = $sha
      $next = [pscustomobject]@{ project = $id.project; database = $id.database; port = $id.port; sha = $sha; adminEmail = $id.adminEmail; imageId = '' }
      Set-Environment $next; Load-Secrets
      try {
        Compose @('build', 'cms')
        $next.imageId = Image-Id
        if ((Image-Revision) -ne $sha) { throw 'Image revision label does not match the checked-out SHA' }
        Compose @('up', '-d', 'postgres'); Wait-Postgres $next
        Compose @('--profile', 'ops', 'run', '--rm', 'migrate')
        Compose @('up', '-d', '--force-recreate', '--no-deps', 'cms'); Wait-Admin $next.port
        $running = ((Invoke-Local inspect "$Project-cms-1" --format '{{.Image}}') -join '').Trim()
        if ($running -ne $next.imageId) { throw 'The running CMS container does not use the image that was built' }
      } catch {
        $failure = $_
        if ($previousImage) {
          Invoke-Local tag $previousImage "$Project-cms:latest" | Out-Null
          $env:ILLAPA_GIT_SHA = [string]$id.sha
          Compose @('up', '-d', '--force-recreate', '--no-deps', 'cms') | Out-Null
        }
        throw "Upgrade failed and the previous image was restored; custody still records $($id.sha). Cause: $($failure.Exception.Message)"
      }
      Write-Identity $next
      Write-Output "UPGRADED=$Project SHA=$sha"
    }
    'up' { $id = Get-Identity; Assert-PinnedImage $id; Set-Environment $id; Load-Secrets; Compose @('up', '-d'); Wait-Admin $id.port; Write-Output "UP http://127.0.0.1:$($id.port)/admin" }
    'stop' { $id = Get-Identity; Set-Environment $id; Compose @('stop'); Write-Output 'STOPPED' }
    'recreate-cms' { $id = Get-Identity; Assert-PinnedImage $id; Set-Environment $id; Load-Secrets; Compose @('up', '-d', '--force-recreate', '--no-deps', 'cms'); Wait-Admin $id.port; Write-Output 'CMS_RECREATED' }
    'status' {
      $id = Get-Identity; Set-Environment $id
      Compose @('ps', '-a')
      Write-Output "IDENTITY_SHA=$($id.sha)"; Write-Output "IMAGE_REVISION=$(Image-Revision)"
      Write-Output "USERS=$(Psql $id 'SELECT count(*) FROM users')"; Write-Output "SITES=$(Psql $id 'SELECT count(*) FROM sites')"
      Write-Output "PUBLISHED_PORTS=$((Invoke-Local ps --filter "label=com.docker.compose.project=$Project" --format '{{.Names}} {{.Ports}}') -join '; ')"
    }
    'backup' {
      $id = Get-Identity; Set-Environment $id
      $dir = Join-Path $custody 'backups'; New-Item -ItemType Directory -Force -Path $dir | Out-Null
      $stamp = (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + (New-Hex 2); $file = Join-Path $dir "$stamp.dump"; $media = Join-Path $dir "$stamp.media.tgz"
      $tmp = "illapa-backup-$(New-Hex 4)"
      Invoke-Local volume inspect $env:ILLAPA_CLEAN_MEDIA_VOLUME | Out-Null
      if ($LASTEXITCODE -ne 0) { throw 'The media volume does not exist; refusing to take a backup that would silently omit it' }
      try {
        Invoke-Local exec "$Project-postgres-1" pg_dump -U illapa -d $id.database -Fc -f "/tmp/$tmp.dump"; if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed' }
        Invoke-Local cp "$Project-postgres-1:/tmp/$tmp.dump" "$file.partial" | Out-Null
        if ($LASTEXITCODE -ne 0 -or (Get-Item -LiteralPath "$file.partial").Length -eq 0) { throw 'The database dump could not be copied out of the container' }
        $holder = "$tmp-media"
        # The volume is mounted read-only; an existing volume is required above, so Docker cannot create an empty one.
        Invoke-Local run --name $holder -v "$($env:ILLAPA_CLEAN_MEDIA_VOLUME):/m:ro" postgres:17-alpine sh -c 'set -e; tar czf /tmp/media.tgz -C /m . ; tar tzf /tmp/media.tgz > /dev/null' | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'The media volume could not be archived' }
        Invoke-Local cp "${holder}:/tmp/media.tgz" "$media.partial" | Out-Null
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath "$media.partial")) { throw 'The media archive could not be copied out' }
        Move-Item -LiteralPath "$file.partial" -Destination $file; Move-Item -LiteralPath "$media.partial" -Destination $media
        $manifest = @{ database = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash; media = (Get-FileHash -LiteralPath $media -Algorithm SHA256).Hash
          users = (Psql $id 'SELECT count(*) FROM users'); sites = (Psql $id 'SELECT count(*) FROM sites'); sha = [string]$id.sha }
        # The manifest is written last: a backup without one is incomplete and is ignored by restore-check.
        $manifest | ConvertTo-Json | Set-Content -LiteralPath "$file.json" -Encoding ascii
        Write-Output "BACKUP=$file MEDIA=$media USERS=$($manifest.users) SITES=$($manifest.sites)"
      } finally {
        Invoke-Local rm -f "$tmp-media" 2>$null | Out-Null
        Invoke-Local exec "$Project-postgres-1" rm -f "/tmp/$tmp.dump" 2>$null | Out-Null
        Remove-Item -LiteralPath "$file.partial", "$media.partial" -ErrorAction SilentlyContinue
      }
    }
    'restore-check' {
      # Restores a backup into a separate, throwaway PostgreSQL container with no network; never touches the instance.
      $id = Get-Identity
      $backups = [IO.Path]::GetFullPath((Join-Path $custody 'backups')) + [IO.Path]::DirectorySeparatorChar
      if (-not $BackupFile) { $BackupFile = (Get-ChildItem $backups -Filter *.dump | Where-Object { Test-Path -LiteralPath "$($_.FullName).json" } | Sort-Object Name | Select-Object -Last 1).FullName }
      if (-not $BackupFile) { throw 'There is no complete backup (a dump with its manifest) to check' }
      $BackupFile = [IO.Path]::GetFullPath($BackupFile)
      if (-not $BackupFile.StartsWith($backups, [StringComparison]::OrdinalIgnoreCase)) { throw 'Only backups taken by this tool (inside the custody backups folder) can be restored' }
      $manifest = Get-Content -LiteralPath "$BackupFile.json" -Raw | ConvertFrom-Json
      if ((Get-FileHash -LiteralPath $BackupFile -Algorithm SHA256).Hash -ne $manifest.database) { throw 'The database dump does not match its recorded hash' }
      $mediaFile = $BackupFile -replace '\.dump$', '.media.tgz'
      if ((Get-FileHash -LiteralPath $mediaFile -Algorithm SHA256).Hash -ne $manifest.media) { throw 'The media archive does not match its recorded hash' }
      $name = "$Project-restorecheck"
      $ErrorActionPreference = 'Continue'; Invoke-Local rm -f $name 2>$null | Out-Null; $ErrorActionPreference = 'Stop'
      Invoke-Local run -d --name $name --network none -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=restorecheck postgres:17-alpine | Out-Null
      try {
        for ($i = 0; $i -lt 30; $i++) { Invoke-Local exec $name pg_isready -U postgres 2>$null | Out-Null; if ($LASTEXITCODE -eq 0) { break }; Start-Sleep 2 }
        Start-Sleep 3
        Invoke-Local cp $BackupFile "${name}:/tmp/restore.dump" | Out-Null
        Invoke-Local cp $mediaFile "${name}:/tmp/media.tgz" | Out-Null
        $log = Invoke-Local exec $name pg_restore -U postgres -d restorecheck --no-owner --no-privileges --exit-on-error /tmp/restore.dump 2>&1
        if ($LASTEXITCODE -ne 0) { throw "pg_restore failed: $(($log | Select-Object -First 3) -join ' ')" }
        Invoke-Local exec $name sh -c 'tar tzf /tmp/media.tgz > /dev/null'; if ($LASTEXITCODE -ne 0) { throw 'The media archive is not a valid archive' }
        $mediaFiles = ((Invoke-Local exec $name sh -c 'tar tzf /tmp/media.tgz | grep -v "/$" | wc -l') -join '').Trim()
        $users = (Invoke-Local exec $name psql -U postgres -d restorecheck -Atc 'SELECT count(*) FROM users').Trim()
        $sites = (Invoke-Local exec $name psql -U postgres -d restorecheck -Atc 'SELECT count(*) FROM sites').Trim()
        $migrations = (Invoke-Local exec $name psql -U postgres -d restorecheck -Atc 'SELECT count(*) FROM payload_migrations').Trim()
        if ($users -ne [string]$manifest.users -or $sites -ne [string]$manifest.sites) { throw "Restored counts ($users users, $sites sites) differ from the backup manifest" }
        Write-Output "RESTORED_USERS=$users RESTORED_SITES=$sites MIGRATIONS=$migrations MEDIA_FILES=$mediaFiles HASHES=verified FROM=$BackupFile"
      } finally { Invoke-Local rm -f $name | Out-Null }
    }
  }
} finally { Clear-Secrets }
