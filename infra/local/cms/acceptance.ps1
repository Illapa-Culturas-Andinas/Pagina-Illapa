<#
 Persistent human-acceptance CMS instance (mode 3 of 3: development / disposable QA / acceptance).
 Secrets live outside Git under %LOCALAPPDATA%\Illapa\acceptance\<project>: DPAPI per secret, one-user ACL,
 no reparse points. `admin-credentials.txt` is NOT encrypted: it is plain text protected only by that ACL, it
 exists to hand over the first-login password, and `-Action forget-credentials` deletes it once it was used.
 Images are immutable per SHA (<project>-cms:<sha12>) and shared by cms/migrate/provision.
 Actions: init | adopt | upgrade | reconcile | up | stop | recreate-cms | status | backup | restore-check |
          restore-instance | forget-credentials
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][ValidateSet('init', 'adopt', 'upgrade', 'reconcile', 'up', 'stop', 'recreate-cms', 'status', 'backup', 'restore-check', 'restore-instance', 'forget-credentials')][string]$Action,
  [Parameter(Mandatory = $true)][ValidatePattern('^illapa-clean-[a-z0-9][a-z0-9-]{7,63}$')][string]$Project,
  [ValidatePattern('^illapa_clean_[a-z0-9]{12,32}$')][string]$Database,
  [ValidateRange(55720, 55999)][int]$HostPort,
  [string]$AdminEmail,
  [string]$BackupFile,
  [switch]$AllowLive,
  [switch]$Force,
  [switch]$Resume,
  [ValidatePattern('^illapa-clean-[a-z0-9][a-z0-9-]{7,63}$')][string]$NewProject,
  [ValidatePattern('^illapa_clean_[a-z0-9]{12,32}$')][string]$NewDatabase,
  [ValidateRange(55720, 55999)][int]$NewHostPort
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'acceptance.lib.ps1')
$script:Project = $Project
$composeFile = Join-Path $PSScriptRoot 'clean-install.compose.yaml'
$overrideFile = Join-Path $PSScriptRoot 'acceptance.override.yaml'
$script:ComposeFiles = @($composeFile, $overrideFile)
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..'))
$custodyRoot = Join-Path $env:LOCALAPPDATA 'Illapa\acceptance'
$custody = Join-Path $custodyRoot $Project
$secretNames = [ordered]@{
  ILLAPA_CLEAN_SECRET_POSTGRES_PASSWORD = 'postgres_password'; ILLAPA_CLEAN_SECRET_DB_OWNER_PASSWORD = 'database_owner_password'
  ILLAPA_CLEAN_SECRET_DB_APP_PASSWORD = 'database_app_password'; ILLAPA_CLEAN_SECRET_DB_READONLY_PASSWORD = 'database_readonly_password'
  ILLAPA_CLEAN_SECRET_PAYLOAD = 'payload_secret'; ILLAPA_CLEAN_SECRET_ATTESTATION_ID = 'attestation_key_id'; ILLAPA_CLEAN_SECRET_ATTESTATION = 'attestation_key' }

function New-Hex([int]$size) {
  $bytes = [byte[]]::new($size); $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
}
function Save-Protected([string]$dir, [string]$name, [string]$plain) {
  $secure = ConvertTo-SecureString $plain -AsPlainText -Force
  Set-Content -LiteralPath (Join-Path $dir "$name.dpapi") -Value (ConvertFrom-SecureString $secure) -Encoding ascii
}
function Read-Protected([string]$dir, [string]$name) {
  $path = Join-Path $dir "$name.dpapi"
  Assert-NoReparsePath $path
  if (-not (Test-Path -LiteralPath $path)) { throw "Missing custody item '$name' in '$dir'. This instance cannot be recreated without it." }
  $secure = ConvertTo-SecureString ((Get-Content -LiteralPath $path -Raw).Trim())
  [Net.NetworkCredential]::new('', $secure).Password
}
function Get-Identity { Assert-InsideCustody $custody (Join-Path $custody 'identity.json'); Read-Json (Join-Path $custody 'identity.json') }
function Get-ImageTag([string]$project, [string]$sha) { "$project-cms:$($sha.Substring(0, 12))" }

function Set-Environment($id) {
  $suffix = $id.project.Substring('illapa-clean-'.Length)
  $env:ILLAPA_CLEAN_PROJECT = $id.project; $env:ILLAPA_CLEAN_DATABASE = $id.database; $env:ILLAPA_CLEAN_HOST_PORT = [string]$id.port
  $env:ILLAPA_GIT_SHA = [string]$id.sha
  $tag = if ($id.PSObject.Properties.Name -contains 'imageTag' -and $id.imageTag) { [string]$id.imageTag } else { "$($id.project)-cms:latest" }
  $env:ILLAPA_CMS_IMAGE = $tag
  $env:ILLAPA_CLEAN_PG_VOLUME = "illapa_clean_${suffix}_pg"; $env:ILLAPA_CLEAN_PNPM_VOLUME = "illapa_clean_${suffix}_pnpm"
  $env:ILLAPA_CLEAN_ROOT_MODULES_VOLUME = "illapa_clean_${suffix}_root_modules"; $env:ILLAPA_CLEAN_APP_MODULES_VOLUME = "illapa_clean_${suffix}_app_modules"
  $env:ILLAPA_CLEAN_NEXT_VOLUME = "illapa_clean_${suffix}_next"; $env:ILLAPA_CLEAN_MEDIA_VOLUME = "illapa_clean_${suffix}_media"
}
function Load-Secrets([string]$dir) { foreach ($e in $secretNames.Keys) { Set-Item "Env:$e" (Read-Protected $dir $secretNames[$e]) } }
function Clear-Secrets {
  foreach ($e in $secretNames.Keys) { Remove-Item "Env:$e" -ErrorAction SilentlyContinue }
  Remove-Item Env:ILLAPA_CLEAN_SECRET_ADMIN_EMAIL, Env:ILLAPA_CLEAN_SECRET_ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
function Psql([string]$container, [string]$database, [string]$sql, [string]$user = 'illapa') { Docker-Text @('exec', $container, 'psql', '-U', $user, '-d', $database, '-Atc', $sql) }
function Get-Applied($id) { @((Psql "$Project-postgres-1" $id.database 'SELECT name FROM payload_migrations ORDER BY name') -split "`n" | Where-Object { $_ }) }
function Image-IdOf([string]$ref) { $r = Invoke-Docker -Arguments @('image', 'inspect', '--format', '{{.Id}}', $ref) -AllowFail; if ($r.Exit -eq 0) { ($r.Out -join '').Trim() } else { '' } }
function Image-Sha([string]$ref) {
  $r = Invoke-Docker -Arguments @('image', 'inspect', '--format', '{{json .Config.Labels}}', $ref) -AllowFail
  if ($r.Exit -ne 0) { return '' }
  $l = ($r.Out -join '') | ConvertFrom-Json
  if ($l -and $l.PSObject.Properties.Name -contains 'org.opencontainers.image.revision') { $l.'org.opencontainers.image.revision' } else { '' }
}
function Container-Image([string]$name) { $r = Invoke-Docker -Arguments @('inspect', '--format', '{{.Image}}', $name) -AllowFail; if ($r.Exit -eq 0) { ($r.Out -join '').Trim() } else { '' } }
function Container-Running([string]$name) { $r = Invoke-Docker -Arguments @('inspect', '--format', '{{.State.Running}}', $name) -AllowFail; ($r.Exit -eq 0) -and (($r.Out -join '').Trim() -eq 'true') }
function Assert-CleanCheckout {
  Push-Location $repoRoot
  try { $dirty = (& git status --porcelain); $sha = (& git rev-parse HEAD).Trim() } finally { Pop-Location }
  if ($dirty) { throw 'The working tree is not clean: the image must be built from an exact published SHA' }
  $sha
}

# ---------- Backup (consistent: PostgreSQL and media are captured with no writer running) ----------
function Invoke-Backup($id, [switch]$Quiesce) {
  Set-Environment $id
  $cms = "$Project-cms-1"; $db = "$Project-postgres-1"
  $wasRunning = Container-Running $cms
  if ($wasRunning -and -not $Quiesce -and -not $AllowLive) { throw 'The CMS is running: a backup now would capture PostgreSQL and media at different moments. Stop it, or use -AllowLive for a crash-consistent copy.' }
  if (-not (Container-Running $db)) { throw 'PostgreSQL is not running; start the instance first' }
  Wait-Postgres $db $id.database
  $mediaVolume = $env:ILLAPA_CLEAN_MEDIA_VOLUME
  if ((Invoke-Docker -Arguments @('volume', 'inspect', $mediaVolume) -AllowFail).Exit -ne 0) { throw 'The media volume does not exist; refusing a backup that would silently omit it' }
  $dir = Join-Path $custody 'backups'; New-Item -ItemType Directory -Force -Path $dir | Out-Null; Assert-NoReparsePath $dir
  $run = (New-Hex 4); $stamp = (Get-Date -Format 'yyyyMMdd-HHmmss') + "-$run"
  $dump = Join-Path $dir "$stamp.dump"; $media = Join-Path $dir "$stamp.media.tgz"; $sums = Join-Path $dir "$stamp.media.sums"
  $holder = "illapa-bk-$run"; $tmpDump = "/tmp/$stamp.dump"; $stopped = $false
  try {
    if ($wasRunning) { Invoke-Compose -Arguments @('stop', 'cms') | Out-Null; $stopped = $true }   # suspend writes for the whole capture
    Invoke-Docker -Arguments @('exec', $db, 'pg_dump', '-U', 'illapa', '-d', $id.database, '-Fc', '-f', $tmpDump) | Out-Null
    Invoke-Docker -Arguments @('cp', "${db}:$tmpDump", "$dump.partial") | Out-Null
    if (-not (Test-Path -LiteralPath "$dump.partial") -or (Get-Item -LiteralPath "$dump.partial").Length -eq 0) { throw 'The database dump is empty or was not copied out' }
    $shell = 'set -e; cd /m; tar czf /tmp/media.tgz .; tar tzf /tmp/media.tgz > /dev/null; find . -type f -print0 | sort -z | xargs -0 -r sha256sum > /tmp/media.sums'
    Invoke-Docker -Arguments (@('create', '--name', $holder) + (Get-OwnedLabels 'media-backup' $run) + @('-v', "${mediaVolume}:/m:ro", 'postgres:17-alpine', 'sh', '-c', $shell)) | Out-Null
    Invoke-Docker -Arguments @('start', '-a', $holder) | Out-Null
    Invoke-Docker -Arguments @('cp', "${holder}:/tmp/media.tgz", "$media.partial") | Out-Null
    Invoke-Docker -Arguments @('cp', "${holder}:/tmp/media.sums", "$sums.partial") | Out-Null
    Move-Item -LiteralPath "$dump.partial" -Destination $dump; Move-Item -LiteralPath "$media.partial" -Destination $media; Move-Item -LiteralPath "$sums.partial" -Destination $sums
    $applied = Get-Applied $id
    $manifest = [ordered]@{ project = $Project; sha = [string]$id.sha; createdAt = (Get-Date).ToUniversalTime().ToString('o')
      database = (Get-FileHash -LiteralPath $dump -Algorithm SHA256).Hash; media = (Get-FileHash -LiteralPath $media -Algorithm SHA256).Hash
      mediaSums = (Get-FileHash -LiteralPath $sums -Algorithm SHA256).Hash; mediaFiles = @(Get-Content -LiteralPath $sums).Count
      users = [int](Psql $db $id.database 'SELECT count(*) FROM users'); sites = [int](Psql $db $id.database 'SELECT count(*) FROM sites')
      editorial = [int](Psql $db $id.database 'SELECT count(*) FROM editorial_resources'); migrations = $applied }
    Write-Json "$dump.json" $manifest     # last: a dump without a valid manifest is incomplete and ignored
    [pscustomobject]@{ Dump = $dump; Media = $media; Manifest = $manifest }
  } finally {
    foreach ($leftover in @("$dump.partial", "$media.partial", "$sums.partial")) { Remove-Item -LiteralPath $leftover -ErrorAction SilentlyContinue }
    Invoke-Docker -Arguments @('exec', $db, 'rm', '-f', $tmpDump) -AllowFail | Out-Null
    Remove-Owned -Type container -Name $holder -Kind 'media-backup' -Run $run
    if ($stopped) { Invoke-Compose -Arguments @('up', '-d', '--no-deps', 'cms') | Out-Null; Wait-Admin $id.port }
  }
}
function Resolve-Backup {
  $file = $BackupFile
  if (-not $file) {
    if (-not (Test-Path -LiteralPath (Join-Path $custody 'backups'))) { throw 'There is no complete backup (a dump with its manifest) to use' }
    $complete = @(Get-ChildItem (Join-Path $custody 'backups') -Filter *.dump | Where-Object { Test-Path -LiteralPath "$($_.FullName).json" } | Sort-Object Name)
    if (-not $complete.Count) { throw 'There is no complete backup (a dump with its manifest) to use' }
    $file = $complete[-1].FullName
  }
  Assert-InsideCustody $custody $file
  $manifest = Read-Json "$file.json"
  foreach ($field in 'project', 'sha', 'database', 'media', 'mediaSums', 'mediaFiles', 'users', 'sites', 'editorial', 'migrations') { if ($manifest.PSObject.Properties.Name -notcontains $field) { throw "The backup manifest lacks '$field'" } }
  if ($manifest.project -ne $Project) { throw "The backup belongs to '$($manifest.project)', not to '$Project'" }
  $media = $file -replace '\.dump$', '.media.tgz'; $sums = $file -replace '\.dump$', '.media.sums'
  foreach ($pair in @(@($file, $manifest.database), @($media, $manifest.media), @($sums, $manifest.mediaSums))) {
    Assert-InsideCustody $custody $pair[0]
    if ((Get-FileHash -LiteralPath $pair[0] -Algorithm SHA256).Hash -ne $pair[1]) { throw "'$(Split-Path $pair[0] -Leaf)' does not match the hash in its manifest" }
  }
  [pscustomobject]@{ Dump = $file; Media = $media; Sums = $sums; Manifest = $manifest }
}
function Restore-MediaIntoVolume($backup, [string]$volume, [string]$run) {
  # Extract into an isolated volume and recompute every file hash there: proof that the media really restores.
  $holder = "illapa-rm-$run"
  Invoke-Docker -Arguments (@('volume', 'create') + (Get-OwnedLabels 'restore-media' $run) + @($volume)) | Out-Null
  try {
    $shell = 'set -e; cd /m; tar xzf /tmp/media.tgz; find . -type f -print0 | sort -z | xargs -0 -r sha256sum'
    Invoke-Docker -Arguments (@('create', '--name', $holder, '--network', 'none') + (Get-OwnedLabels 'restore-media' $run) + @('-v', "${volume}:/m", 'postgres:17-alpine', 'sh', '-c', $shell)) | Out-Null
    Invoke-Docker -Arguments @('cp', $backup.Media, "${holder}:/tmp/media.tgz") | Out-Null
    $out = (Invoke-Docker -Arguments @('start', '-a', $holder)).Out
    $expected = @(Get-Content -LiteralPath $backup.Sums)
    $actual = @($out | Where-Object { $_ })
    if ($actual.Count -ne $expected.Count -or (Compare-Object $expected $actual)) { throw 'The restored media files do not match the backed-up file hashes' }
    $actual.Count
  } finally { Remove-Owned -Type container -Name $holder -Kind 'restore-media' -Run $run }
}

# ---------- Upgrade: image rollback only before the schema is touched, forward-only afterwards ----------
function Do-Upgrade {
  $id = Get-Identity; $sha = Assert-CleanCheckout
  if (Get-Journal $custody) { throw 'A previous upgrade did not finish. Run -Action reconcile (add -Resume to continue forward once the schema may have changed).' }
  # 1. Validate the previous image before anything starts: the running container must be exactly what the record says.
  $cms = "$Project-cms-1"; $runningImage = Container-Image $cms
  $hasId = ($id.PSObject.Properties.Name -contains 'imageId') -and $id.imageId
  if (-not $runningImage) { throw 'There is no CMS container to upgrade; use -Action up for a stopped instance first' }
  if ($hasId -and $runningImage -ne $id.imageId) { throw 'The running CMS container does not use the image recorded for this instance; reconcile manually before upgrading' }
  $previousTag = "$Project-cms:prev-$($runningImage.Substring(7, 12))"
  Invoke-Docker -Arguments @('tag', $runningImage, $previousTag) | Out-Null          # keep the previous image under an immutable tag
  $candidateTag = Get-ImageTag $Project $sha
  $journal = [pscustomobject]@{ phase = 'planned'; fromSha = [string]$id.sha; toSha = $sha; previousTag = $previousTag; previousImageId = $runningImage
    candidateTag = $candidateTag; candidateImageId = ''; backup = ''; startedAt = (Get-Date).ToUniversalTime().ToString('o') }
  Write-Json (Join-Path $custody 'upgrade-journal.json') $journal
  $previousEnv = $id.PSObject.Copy(); $previousEnv | Add-Member -NotePropertyName imageTag -NotePropertyValue $previousTag -Force
  $next = [pscustomobject]@{ project = $id.project; database = $id.database; port = $id.port; sha = $sha; adminEmail = $id.adminEmail; imageTag = $candidateTag; imageId = ''; migrations = @() }
  Load-Secrets $custody
  try {
    # 2. Build the candidate under its own tag; verify the label and record its ID.
    Set-Environment $next
    Invoke-Compose -Arguments @('build', 'cms') | Out-Null
    $journal.candidateImageId = Image-IdOf $candidateTag
    if (-not $journal.candidateImageId -or (Image-Sha $candidateTag) -ne $sha) { throw 'The built image is missing or its revision label does not match the checked-out SHA' }
    $next.imageId = $journal.candidateImageId; Set-Phase $custody $journal 'built'
    # 3. Suspend writes, then take a consistent backup.
    Set-Environment $previousEnv
    Invoke-Compose -Arguments @('stop', 'cms') | Out-Null; Set-Phase $custody $journal 'quiesced'
    $backup = Invoke-Backup $id; $journal.backup = $backup.Dump; Set-Phase $custody $journal 'backed-up'
  } catch {
    $failure = $_.Exception.Message
    $rollback = Do-RollbackImage $id $journal $previousEnv
    throw "Upgrade failed before any schema change: $failure. $rollback"
  }
  Do-Forward $id $next $journal
}
function Do-RollbackImage($id, $journal, $previousEnv) {
  # Only valid while PostgreSQL is untouched. Verified, not assumed.
  if (Test-SchemaMayHaveChanged $journal.phase) { throw 'Internal error: an image rollback was requested after the schema may have changed' }
  Set-Environment $previousEnv; Load-Secrets $custody
  Invoke-Compose -Arguments @('up', '-d', '--no-deps', 'cms') | Out-Null
  Wait-Admin $id.port
  if ((Container-Image "$Project-cms-1") -ne $journal.previousImageId) { throw 'ROLLBACK_UNVERIFIED: the running CMS is not the previous image. Custody still records the previous SHA; inspect before continuing.' }
  Remove-Item -LiteralPath (Join-Path $custody 'upgrade-journal.json') -ErrorAction SilentlyContinue
  "ROLLED_BACK_IMAGE_ONLY: the previous image runs again (verified); PostgreSQL was not touched (phase reached: $($journal.phase))."
}
function Do-Forward($id, $next, $journal) {
  # From 'migrating' on, only forward: the previous image is NEVER started automatically on a possibly changed schema.
  $candidateId = $journal.candidateImageId
  try {
    Set-Environment $next; Load-Secrets $custody
    if ((Image-IdOf $journal.candidateTag) -ne $candidateId) { throw 'The candidate image tag no longer points to the image that was built' }
    if ($journal.phase -in @('backed-up', 'migrating')) {
      Set-Phase $custody $journal 'migrating'
      Invoke-Compose -Arguments @('up', '-d', 'postgres') | Out-Null; Wait-Postgres "$Project-postgres-1" $id.database
      Invoke-Compose -Arguments @('--profile', 'ops', 'run', '--rm', 'migrate') | Out-Null     # same SHA-tagged image (override file)
      $applied = Get-Applied $id
      Assert-SchemaMatches $applied (Get-ExpectedMigrations $repoRoot)
      $next.migrations = $applied; Set-Phase $custody $journal 'migrated'
    }
    if ($journal.phase -eq 'migrated') {
      Invoke-Compose -Arguments @('up', '-d', '--force-recreate', '--no-deps', 'cms') | Out-Null; Wait-Admin $id.port
      if (-not (Container-Running "$Project-cms-1")) { throw 'The CMS container is not running' }
      if ((Container-Image "$Project-cms-1") -ne $candidateId) { throw 'The running CMS container does not use the candidate image' }
      Set-Phase $custody $journal 'recreated'
    }
    if ($journal.phase -in @('recreated', 'committed')) {
      # Always re-verified, also when resuming and also when only the archiving step was left: the candidate is (re)started if it
      # stopped, and success is never declared for a CMS that is not answering on the candidate image.
      Invoke-Compose -Arguments @('up', '-d', '--no-deps', 'cms') | Out-Null
      Wait-Admin $id.port
      if (-not (Container-Running "$Project-cms-1")) { throw 'The CMS container is not running' }
      if ((Container-Image "$Project-cms-1") -ne $candidateId) { throw 'The running CMS container does not use the candidate image' }
      # Both phases re-check the schema against the database itself and the custody record against what actually runs.
      $applied = Get-Applied $id
      Assert-SchemaMatches $applied (Get-ExpectedMigrations $repoRoot)
      $next.migrations = $applied
      if ($journal.phase -eq 'recreated') {
        Write-Json (Join-Path $custody 'identity.json') $next            # atomic; the journal is closed only after this succeeds
        Set-Phase $custody $journal 'committed'
      }
      $recorded = Get-Identity
      if ([string]$recorded.sha -ne [string]$next.sha -or [string]$recorded.imageId -ne $candidateId -or [string]$recorded.imageTag -ne [string]$next.imageTag -or (Compare-Object @($recorded.migrations) @($applied))) {
        throw "The custody record does not match the verified running state (sha/image/migrations); the journal was kept"
      }
    }
    Move-Item -LiteralPath (Join-Path $custody 'upgrade-journal.json') -Destination (Join-Path $custody 'upgrade-last.json') -Force
    Write-Output "UPGRADED=$Project SHA=$($next.sha) IMAGE=$($next.imageTag)"
  } catch {
    $failure = $_.Exception.Message
    if (-not (Test-SchemaMayHaveChanged $journal.phase)) {
      # The migration command never started: PostgreSQL is untouched, so an image rollback is legitimate (and verified).
      $previousEnv = $id.PSObject.Copy(); $previousEnv | Add-Member -NotePropertyName imageTag -NotePropertyValue $journal.previousTag -Force
      $rollback = Do-RollbackImage $id $journal $previousEnv
      throw "Upgrade aborted before the migration: $failure. $rollback"
    }
    throw "BLOCKED_SCHEMA_MAY_HAVE_CHANGED at phase '$($journal.phase)': $failure. The previous image was NOT started. Backup: $($journal.backup). Options: -Action reconcile -Resume (forward) or restore-instance from that backup into a new instance."
  }
}
function Do-Reconcile {
  $journal = Get-Journal $custody
  if (-not $journal) { Write-Output 'RECONCILE: no upgrade in progress; nothing to do'; return }
  $id = Get-Identity
  $previousEnv = $id.PSObject.Copy(); $previousEnv | Add-Member -NotePropertyName imageTag -NotePropertyValue $journal.previousTag -Force
  if (-not (Test-SchemaMayHaveChanged $journal.phase)) { Load-Secrets $custody; Write-Output (Do-RollbackImage $id $journal $previousEnv); return }
  if (-not $Resume) { throw "The upgrade reached '$($journal.phase)': the schema may have changed, so the previous image is not started. Re-run with -Resume to continue forward." }
  $next = [pscustomobject]@{ project = $id.project; database = $id.database; port = $id.port; sha = $journal.toSha; adminEmail = $id.adminEmail; imageTag = $journal.candidateTag; imageId = $journal.candidateImageId; migrations = @() }
  # The migration list that must be applied comes from THIS checkout: it has to be the candidate's SHA, not whatever is checked out now.
  $head = Assert-CleanCheckout
  if ($head -ne $journal.toSha) { throw "The checkout is at $head but the interrupted upgrade targets $($journal.toSha); check out that SHA before resuming" }
  # Phase stays as recorded ('migrating' is re-entered by Do-Forward, which is idempotent): a failure here can never turn into an image rollback.
  Do-Forward $id $next $journal
}
function Do-RestoreCheck {
  $id = Get-Identity; $backup = Resolve-Backup; $run = New-Hex 4
  $name = "illapa-rc-$run"; $volume = "illapa-rc-$run-media"
  try {
    Invoke-Docker -Arguments (@('run', '-d', '--name', $name, '--network', 'none') + (Get-OwnedLabels 'restore-check' $run) + @('-e', 'POSTGRES_HOST_AUTH_METHOD=trust', '-e', 'POSTGRES_DB=restorecheck', 'postgres:17-alpine')) | Out-Null
    Wait-Postgres $name 'restorecheck'
    Invoke-Docker -Arguments @('cp', $backup.Dump, "${name}:/tmp/restore.dump") | Out-Null
    Invoke-Docker -Arguments @('exec', $name, 'pg_restore', '-U', 'postgres', '-d', 'restorecheck', '--no-owner', '--no-privileges', '--exit-on-error', '/tmp/restore.dump') | Out-Null
    $m = $backup.Manifest
    $counts = @{ users = [int](Psql $name 'restorecheck' 'SELECT count(*) FROM users' 'postgres'); sites = [int](Psql $name 'restorecheck' 'SELECT count(*) FROM sites' 'postgres'); editorial = [int](Psql $name 'restorecheck' 'SELECT count(*) FROM editorial_resources' 'postgres') }
    foreach ($k in 'users', 'sites', 'editorial') { if ($counts[$k] -ne [int]$m.$k) { throw "Restored $k ($($counts[$k])) differs from the manifest ($($m.$k))" } }
    $applied = @((Psql $name 'restorecheck' 'SELECT name FROM payload_migrations ORDER BY name' 'postgres') -split "`n" | Where-Object { $_ })
    if (Compare-Object @($m.migrations) $applied) { throw 'The restored migration list differs from the manifest' }
    $files = Restore-MediaIntoVolume $backup $volume $run
    Write-Output "RESTORE_CHECK=ok USERS=$($counts.users) SITES=$($counts.sites) EDITORIAL=$($counts.editorial) MIGRATIONS=$($applied.Count) MEDIA_FILES_RESTORED_AND_HASHED=$files FROM=$($backup.Dump)"
  } finally {
    Remove-Owned -Type container -Name $name -Kind 'restore-check' -Run $run
    Remove-Owned -Type volume -Name $volume -Kind 'restore-media' -Run $run
  }
}
function Do-RestoreInstance {
  $script:restoreLock = $null
  try { Invoke-RestoreInstance } finally { if ($script:restoreLock) { $script:restoreLock.Dispose(); $script:restoreLock = $null } }   # released on EVERY exit path, early failures included
}
function Invoke-RestoreInstance {
  # Functional recovery drill: a NEW instance (own identity, own volumes) from a backup, with login and reads checked.
  if (-not $NewProject -or -not $NewDatabase -or -not $NewHostPort) { throw 'restore-instance requires -NewProject, -NewDatabase and -NewHostPort' }
  if ($NewProject -eq $Project) { throw 'The recovered instance must be a different project' }
  $src = Get-Identity; $backup = Resolve-Backup; $manifestSha = [string]$backup.Manifest.sha
  $newCustody = Join-Path $custodyRoot $NewProject
  if (Test-Path -LiteralPath $newCustody) { throw "Custody for '$NewProject' already exists; refusing to overwrite it" }
  $script:restoreLock = Enter-IdentityLock $NewProject
  Assert-NoProjectResources $NewProject
  # Nothing pre-existing may be written to: every volume of the new project must be absent.
  $suffix = $NewProject.Substring('illapa-clean-'.Length)
  foreach ($kind in 'pg', 'pnpm', 'root_modules', 'app_modules', 'next', 'media') {
    $probe = Invoke-Docker -Arguments @('volume', 'inspect', "illapa_clean_${suffix}_$kind") -AllowFail
    if ($probe.Exit -eq 0) { throw "Volume 'illapa_clean_${suffix}_$kind' already exists; refusing to restore into it" }
    if (($probe.Out -join ' ') -notmatch '(?i)no such volume') { throw "Could not tell whether volume 'illapa_clean_${suffix}_$kind' exists ($(($probe.Out | Select-Object -First 1))); refusing to continue" }
  }
  # The code must be the one the backup was taken with, not whatever the source runs today.
  $srcTag = $null
  if ($manifestSha -match '^[0-9a-f]{40}$' -and (Image-IdOf (Get-ImageTag $Project $manifestSha)) -and (Image-Sha (Get-ImageTag $Project $manifestSha)) -eq $manifestSha) { $srcTag = Get-ImageTag $Project $manifestSha }
  elseif ($manifestSha -eq [string]$src.sha -and $src.PSObject.Properties.Name -contains 'imageTag' -and $src.imageTag -and
         (Image-IdOf ([string]$src.imageTag)) -eq [string]$src.imageId -and (Image-Sha ([string]$src.imageTag)) -eq $manifestSha) { $srcTag = [string]$src.imageTag }
  if (-not $srcTag) { throw "No local image carries the backup's SHA ($manifestSha) as its revision label; refusing to open the data with different code" }
  $newTag = Get-ImageTag $NewProject $manifestSha
  $email = if ($AdminEmail) { $AdminEmail } else { [string]$src.adminEmail }
  $password = $env:ILLAPA_RECOVERY_ADMIN_PASSWORD
  if (-not $password -and (Test-Path -LiteralPath (Join-Path $custody 'admin_password.dpapi'))) { $password = Read-Protected $custody 'admin_password' }
  $created = $false; $previousProject = $script:Project
  try {
    Assert-NoReparsePath $newCustody   # every ancestor is checked BEFORE the folder is created
    New-Item -ItemType Directory -Path $newCustody -ErrorAction Stop | Out-Null; $created = $true   # exclusive reservation: it fails if anyone created it meanwhile
    Protect-Custody $newCustody
    foreach ($n in 'postgres_password', 'database_owner_password', 'database_app_password', 'database_readonly_password') { Save-Protected $newCustody $n (New-Hex 24) }
    foreach ($n in 'payload_secret', 'attestation_key_id', 'attestation_key') { Save-Protected $newCustody $n (Read-Protected $custody $n) }   # the data is bound to these
    Invoke-Docker -Arguments @('tag', $srcTag, $newTag) | Out-Null
    $new = [pscustomobject]@{ project = $NewProject; database = $NewDatabase; port = $NewHostPort; sha = $manifestSha; adminEmail = $email; imageTag = $newTag
      imageId = (Image-IdOf $newTag); migrations = @($backup.Manifest.migrations) }
    $script:Project = $NewProject; Set-Environment $new; Load-Secrets $newCustody
    $run = New-Hex 4
    Invoke-Compose -Arguments @('up', '-d', 'postgres') | Out-Null
    $db = "$NewProject-postgres-1"; Wait-Postgres $db $NewDatabase
    Invoke-Docker -Arguments @('cp', $backup.Dump, "${db}:/tmp/restore.dump") | Out-Null
    Invoke-Docker -Arguments @('exec', $db, 'pg_restore', '-U', 'illapa', '-d', $NewDatabase, '--exit-on-error', '/tmp/restore.dump') | Out-Null
    Invoke-Docker -Arguments @('exec', $db, 'rm', '-f', '/tmp/restore.dump') -AllowFail | Out-Null
    $files = Restore-MediaIntoVolume $backup $env:ILLAPA_CLEAN_MEDIA_VOLUME $run   # the new instance's own media volume, hashed
    Invoke-Compose -Arguments @('up', '-d', '--no-deps', 'cms') | Out-Null; Wait-Admin $NewHostPort
    $editorial = [int](Psql $db $NewDatabase 'SELECT count(*) FROM editorial_resources')
    if ($editorial -ne [int]$backup.Manifest.editorial) { throw 'RECOVERY_FAILED: editorial content count differs' }
    $base = "http://127.0.0.1:$NewHostPort"
    Assert-ContainerIdentity "$NewProject-cms-1" $new.imageId $manifestSha $NewHostPort   # no credential is sent to whatever else answers on that port
    $verdict = 'DATA_RECOVERED_LOGIN_NOT_VERIFIED (no credentials: set ILLAPA_RECOVERY_ADMIN_PASSWORD and pass -AdminEmail to verify a login)'
    $apiSites = 'n/a'
    if ($password -and $email -and $email -ne 'unknown') {
      Assert-ContainerIdentity "$NewProject-cms-1" $new.imageId $manifestSha $NewHostPort   # again, immediately before the credential is sent
      $login = Invoke-RestMethod -Method Post -Uri "$base/api/users/login" -ContentType 'application/json' -Body (@{ email = $email; password = $password } | ConvertTo-Json) -SessionVariable web
      if (-not $login.token) { throw 'FUNCTIONAL_RECOVERY_FAILED: login did not succeed' }
      $sites = Invoke-RestMethod -Uri "$base/api/sites?limit=1" -WebSession $web -Headers @{ authorization = "JWT $($login.token)" }
      if ([int]$sites.totalDocs -ne [int]$backup.Manifest.sites) { throw "FUNCTIONAL_RECOVERY_FAILED: the API sees $($sites.totalDocs) sites, expected $($backup.Manifest.sites)" }
      $apiSites = $sites.totalDocs; $verdict = 'FUNCTIONAL_RECOVERY=ok LOGIN=ok'
    }
    Write-Json (Join-Path $newCustody 'identity.json') $new      # recorded only after everything was verified
    Write-Output "$verdict URL=$base/admin API_SITES=$apiSites EDITORIAL=$editorial MEDIA_FILES=$files"
  } catch {
    $failure = $_.Exception.Message
    # Failure policy: PRESERVE. Nothing persistent is deleted automatically (no volume, no custody, no data): the evidence of the
    # failed attempt stays for inspection. Only containers whose compose-project label is verified as this run's are STOPPED.
    $stopped = @(); $kept = @()
    if ($created) {
      foreach ($container in "$NewProject-cms-1", "$NewProject-postgres-1") {
        $labels = (Invoke-Docker -Arguments @('inspect', '--format', '{{json .Config.Labels}}', $container) -AllowFail)
        if ($labels.Exit -ne 0) { continue }
        $owner = (($labels.Out -join '') | ConvertFrom-Json).'com.docker.compose.project'
        if ($owner -eq $NewProject -and (Invoke-Docker -Arguments @('stop', $container) -AllowFail).Exit -eq 0) { $stopped += $container } else { $kept += $container }
      }
    }
    throw "restore-instance failed: $failure. Preserved for inspection (nothing was deleted): custody '$newCustody', volumes 'illapa_clean_$($NewProject.Substring('illapa-clean-'.Length))_*'. Stopped: $($stopped -join ', '). Still running or unverified: $($kept -join ', '). Remove them by hand only after you have looked."  } finally { $script:Project = $previousProject; Remove-Variable password -ErrorAction SilentlyContinue }
}

function Enter-IdentityLock([string]$project) {
  # The lock file clean-install.ps1 uses for the same identity, so the two tools exclude each other.
  $dir = Join-Path $env:LOCALAPPDATA 'Illapa\clean-install-locks'
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  try { [IO.File]::Open((Join-Path $dir "$project.lock"), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None) }
  catch { throw "Another operation already holds the identity lock for '$project'" }
}
function Assert-NoProjectResources([string]$project) {
  if (@((Invoke-Docker -Arguments @('ps', '-a', '-q', '--no-trunc', '--filter', "label=com.docker.compose.project=$project")).Out | Where-Object { $_ }).Count) { throw "Containers already use identity '$project'" }
  # A container with the same NAME but without the Compose label would only fail at the last 'up', after secrets and PostgreSQL exist.
  if (@((Invoke-Docker -Arguments @('ps', '-a', '-q', '--no-trunc', '--filter', "name=^/$project-")).Out | Where-Object { $_ }).Count) { throw "A container named '$project-*' already exists" }
  if (@((Invoke-Docker -Arguments @('network', 'ls', '--quiet', '--no-trunc', '--filter', "label=com.docker.compose.project=$project")).Out | Where-Object { $_ }).Count) { throw "Networks already use identity '$project'" }
  if (@((Invoke-Docker -Arguments @('network', 'ls', '--format', '{{.Name}}')).Out) -contains "${project}_backend") { throw "Network name already exists for identity '$project'" }
  $suffix = $project.Substring('illapa-clean-'.Length)
  $volumes = @((Invoke-Docker -Arguments @('volume', 'ls', '--format', '{{.Name}}')).Out | ForEach-Object { "$_".Trim() })
  foreach ($kind in 'pg', 'pnpm', 'root_modules', 'app_modules', 'next', 'media') { if ($volumes -contains "illapa_clean_${suffix}_$kind") { throw "Volume 'illapa_clean_${suffix}_$kind' already exists for this identity" } }
}
function Assert-InitPreflight([string]$project) {
  if (Test-Path -LiteralPath $custody) { throw "Custody for '$project' already exists (complete or partial); init never reuses it. Nothing was changed." }
  Assert-NoProjectResources $project
}

$operationLock = $null; $initLock = $null
try {
  Assert-LocalDocker
  # One mutating operation per project at a time (an exclusive lock file in the custody).
  if ($Action -in 'upgrade', 'reconcile', 'up', 'stop', 'recreate-cms', 'backup', 'restore-check', 'restore-instance', 'forget-credentials') {
    Assert-NoReparsePath $custody
    if (-not (Test-Path -LiteralPath $custody)) { throw "There is no custody for '$Project'" }
    $operationLock = Enter-Operation $custody
  }
  switch ($Action) {
    'init' {
      if (-not $Database -or -not $HostPort -or -not $AdminEmail) { throw 'init requires -Database, -HostPort and -AdminEmail' }
      $sha = Assert-CleanCheckout; $tag = Get-ImageTag $Project $sha
      # Same identity rules as clean-install.ps1, checked BEFORE any secret exists or PostgreSQL starts: nothing pre-existing
      # (custody, containers, network, named volumes) is ever reused, and the identity is reserved exclusively (the same lock
      # file clean-install uses, plus an exclusive creation of the custody directory).
      $initLock = Enter-IdentityLock $Project
      Assert-InitPreflight $Project
      Assert-NoReparsePath $custody   # every ancestor is checked BEFORE the folder is created
      New-Item -ItemType Directory -Path $custody -ErrorAction Stop | Out-Null
      Protect-Custody $custody
      foreach ($n in 'postgres_password', 'database_owner_password', 'database_app_password', 'database_readonly_password') { Save-Protected $custody $n (New-Hex 24) }
      Save-Protected $custody 'payload_secret' (New-Hex 48); Save-Protected $custody 'attestation_key_id' ('acceptance-' + (New-Hex 4)); Save-Protected $custody 'attestation_key' (New-Hex 32)
      $adminPassword = New-Hex 24; Save-Protected $custody 'admin_password' $adminPassword
      $id = [pscustomobject]@{ project = $Project; database = $Database; port = $HostPort; sha = $sha; adminEmail = $AdminEmail; imageTag = $tag; imageId = ''; migrations = @() }
      Set-Environment $id; Load-Secrets $custody
      Invoke-Compose -Arguments @('config', '--quiet') | Out-Null
      Invoke-Compose -Arguments @('build', 'cms') | Out-Null
      $id.imageId = Image-IdOf $tag
      if (-not $id.imageId -or (Image-Sha $tag) -ne $sha) { throw 'Image revision label does not match the checked-out SHA' }
      Write-Json (Join-Path $custody 'identity.json') $id
      # Plain-text hand-over file, protected only by the ACL (see header). Not printed anywhere.
      Set-Content -LiteralPath (Join-Path $custody 'admin-credentials.txt') -Value "email=$AdminEmail`r`npassword=$adminPassword" -Encoding ascii
      Invoke-Compose -Arguments @('up', '-d', 'postgres') | Out-Null; Wait-Postgres "$Project-postgres-1" $Database
      if ([int](Psql "$Project-postgres-1" $Database "SELECT count(*) FROM pg_tables WHERE schemaname='public'") -ne 0) { throw 'Target database is not empty' }
      Invoke-Compose -Arguments @('--profile', 'ops', 'run', '--rm', 'migrate') | Out-Null
      $env:ILLAPA_CLEAN_SECRET_ADMIN_EMAIL = $AdminEmail; $env:ILLAPA_CLEAN_SECRET_ADMIN_PASSWORD = $adminPassword
      Invoke-Compose -Arguments @('--profile', 'ops', 'run', '--rm', 'provision') | Out-Null
      Remove-Variable adminPassword
      $id.migrations = Get-Applied $id; Write-Json (Join-Path $custody 'identity.json') $id
      Invoke-Compose -Arguments @('up', '-d', 'cms') | Out-Null; Wait-Admin $HostPort
      Write-Output "ACCEPTANCE_URL=http://127.0.0.1:$HostPort/admin"; Write-Output "SHA=$sha IMAGE=$tag"
      Write-Output "CREDENTIALS_FILE=$(Join-Path $custody 'admin-credentials.txt') (plain text, ACL-protected for $env:USERNAME). Change the password at first login, then run -Action forget-credentials."
    }
    'adopt' {
      # Brings an existing installation under custody. Never overwrites an existing custody without -Force.
      if (-not $Database -or -not $HostPort) { throw 'adopt requires -Database and -HostPort' }
      # Any custody directory (even a partial one) counts as existing: it may hold secrets that cannot be regenerated.
      if ((Test-Path -LiteralPath $custody) -and -not $Force) { throw "Custody for '$Project' already exists. Refusing to overwrite it; use -Force only if you know the running installation is the right one." }
      foreach ($container in "$Project-cms-1", "$Project-postgres-1") {
        # No quoted template keys: Windows PowerShell 5.1 strips inner quotes from native arguments.
        $labels = (Docker-Text @('inspect', '--format', '{{json .Config.Labels}}', $container)) | ConvertFrom-Json
        $owner = if ($labels.PSObject.Properties.Name -contains 'com.docker.compose.project') { $labels.'com.docker.compose.project' } else { '' }
        if ($owner -ne $Project) { throw "Container '$container' does not belong to compose project '$Project'; refusing to adopt" }
      }
      $dbName = ((Docker-Text @('inspect', '--format', '{{range .Config.Env}}{{println .}}{{end}}', "$Project-cms-1")) -split "`n" | Where-Object { $_ -like 'ILLAPA_CLEAN_DATABASE=*' }) -replace '^ILLAPA_CLEAN_DATABASE=', ''
      if ($dbName -ne $Database) { throw "The installation uses database '$dbName', not '$Database'" }
      Protect-Custody $custody
      $sources = @{ postgres_password = 'postgres'; database_owner_password = 'postgres'; database_readonly_password = 'postgres'; database_app_password = 'cms'; payload_secret = 'cms'; attestation_key_id = 'cms'; attestation_key = 'cms' }
      foreach ($name in $sources.Keys) {
        $value = (Invoke-Docker -Arguments @('exec', "$Project-$($sources[$name])-1", 'cat', "/run/secrets/$name")).Out
        if (-not $value) { throw "Could not read '$name' from the running installation (start its containers first)" }
        Save-Protected $custody $name (($value -join '').Trim())
      }
      $image = Container-Image "$Project-cms-1"
      Write-Json (Join-Path $custody 'identity.json') ([pscustomobject]@{ project = $Project; database = $Database; port = $HostPort; sha = 'unknown'; adminEmail = 'unknown'; imageTag = "$Project-cms:latest"; imageId = $image; migrations = @() })
      Write-Output "ADOPTED=$Project (secrets stored with DPAPI; the image has no SHA label: run -Action upgrade from a clean checkout to give it one)"
    }
    'upgrade' { Do-Upgrade }
    'reconcile' { Do-Reconcile }
    'up' {
      $id = Get-Identity; Set-Environment $id
      if (Get-Journal $custody) { throw 'An upgrade is in progress or was interrupted: run -Action reconcile first' }
      if (-not ($id.PSObject.Properties.Name -contains 'imageId') -or -not $id.imageId) { throw "No image ID is recorded for '$Project'. Run -Action upgrade so the code that runs is the code on record." }
      if ((Image-IdOf $env:ILLAPA_CMS_IMAGE) -ne $id.imageId) { throw "The image '$($env:ILLAPA_CMS_IMAGE)' is not the one recorded for this instance; refusing to start different code" }
      Load-Secrets $custody; Invoke-Compose -Arguments @('up', '-d') | Out-Null; Wait-Admin $id.port; Write-Output "UP http://127.0.0.1:$($id.port)/admin"
    }
    'stop' { $id = Get-Identity; Set-Environment $id; Invoke-Compose -Arguments @('stop') | Out-Null; Write-Output 'STOPPED' }
    'recreate-cms' {
      $id = Get-Identity; Set-Environment $id
      if (Get-Journal $custody) { throw 'An upgrade is in progress or was interrupted: run -Action reconcile first' }
      if ((Image-IdOf $env:ILLAPA_CMS_IMAGE) -ne $id.imageId) { throw 'The recorded image is not the one the tag points to; refusing to start different code' }
      Load-Secrets $custody; Invoke-Compose -Arguments @('up', '-d', '--force-recreate', '--no-deps', 'cms') | Out-Null; Wait-Admin $id.port; Write-Output 'CMS_RECREATED'
    }
    'status' {
      $id = Get-Identity; Set-Environment $id
      Write-Output "IDENTITY_SHA=$($id.sha)"; Write-Output "RECORDED_IMAGE=$($id.imageId)"
      Write-Output "RUNNING_CMS_IMAGE=$(Container-Image "$Project-cms-1")"
      Write-Output "IMAGE_REVISION_LABEL=$(Image-Sha $env:ILLAPA_CMS_IMAGE)"
      $journal = Get-Journal $custody
      Write-Output "JOURNAL=$(if ($journal) { $journal.phase } else { 'none' })"
      if (Container-Running "$Project-postgres-1") {
        $applied = Get-Applied $id
        Write-Output "USERS=$(Psql "$Project-postgres-1" $id.database 'SELECT count(*) FROM users') SITES=$(Psql "$Project-postgres-1" $id.database 'SELECT count(*) FROM sites') MIGRATIONS_APPLIED=$($applied.Count)"
        $expected = Get-ExpectedMigrations $repoRoot
        Write-Output "SCHEMA_VS_THIS_CHECKOUT=$(if (@($expected | Where-Object { $applied -notcontains $_ }).Count) { 'BEHIND' } else { 'current' })"
      }
      Write-Output "PUBLISHED_PORTS=$((Invoke-Docker -Arguments @('ps', '--filter', "label=com.docker.compose.project=$Project", '--format', '{{.Names}} {{.Ports}}')).Out -join '; ')"
    }
    'backup' {
      # A pending upgrade means the CMS/image/schema may not match the record: a copy now could capture a half-state and
      # would be preferred over the pre-upgrade one.
      if (Get-Journal $custody) { throw 'An upgrade is in progress or was interrupted: run -Action reconcile before taking a backup' }
      $id = Get-Identity; Load-Secrets $custody; $b = Invoke-Backup $id -Quiesce; Write-Output "BACKUP=$($b.Dump) MEDIA=$($b.Media) USERS=$($b.Manifest.users) SITES=$($b.Manifest.sites) EDITORIAL=$($b.Manifest.editorial) MEDIA_FILES=$($b.Manifest.mediaFiles)" }
    'restore-check' { Do-RestoreCheck }
    'restore-instance' { Do-RestoreInstance }
    'forget-credentials' {
      $file = Join-Path $custody 'admin-credentials.txt'; Assert-InsideCustody $custody $file
      if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force; Write-Output 'The plain-text credentials file was deleted. Change the password at first login; recovery drills use the DPAPI item.' } else { Write-Output 'No credentials file present.' }
    }
  }
} finally { Clear-Secrets; if ($operationLock) { $operationLock.Dispose() }; if ($initLock) { $initLock.Dispose() } }

