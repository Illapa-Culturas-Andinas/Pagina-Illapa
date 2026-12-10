# Targeted tests for acceptance.ps1 / acceptance.lib.ps1 (Windows PowerShell 5.1, no Docker needed).
# Part 1 exercises the library with a mocked Docker hook and real temporary directories (junctions, ACLs).
# Part 2 runs the real tool against a fake `docker` executable that logs every call and answers from rules,
# to drive failure paths: failed Docker commands, PostgreSQL unavailable, wrong migrator image, foreign resources,
# interrupted upgrades and their recovery. Nothing here touches real instances, volumes or credentials.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$cmsDir = Split-Path -Parent $here
$failures = New-Object System.Collections.ArrayList
$passed = 0
function Check([string]$name, [scriptblock]$body) {
  try { & $body; $script:passed++; Write-Host "  ok   $name" }
  catch { [void]$failures.Add("$name :: $($_.Exception.Message)"); Write-Host "  FAIL $name :: $($_.Exception.Message)" }
}
function Assert-True($cond, [string]$message = 'assertion failed') { if (-not $cond) { throw $message } }
function Assert-Throws([scriptblock]$body, [string]$pattern) {
  $threw = $null
  try { & $body } catch { $threw = $_.Exception.Message }
  if ($null -eq $threw) { throw "expected an error matching '$pattern' but nothing was thrown" }
  if ($threw -notmatch $pattern) { throw "error '$threw' does not match '$pattern'" }
}

$work = Join-Path ([IO.Path]::GetTempPath()) ("illapa-acc-tests-" + [Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force $work | Out-Null
try {
  # ================= Part 1: library =================
  . (Join-Path $cmsDir 'acceptance.lib.ps1')
  $script:Project = 'illapa-clean-unittest01'
  Write-Host 'Part 1: library'

  Check 'a failing Docker command is an exception carrying its exit code' {
    $script:Docker = { param($a) @{ Exit = 3; Out = @('boom') } }
    Assert-Throws { Invoke-Docker -Arguments @('ps') } 'failed \(exit 3\)'
    $r = Invoke-Docker -Arguments @('ps') -AllowFail; Assert-True ($r.Exit -eq 3) 'AllowFail returns the result'
  }
  Check 'removing a resource with foreign or missing labels is refused, and nothing is removed' {
    $script:calls = New-Object System.Collections.ArrayList
    $script:Docker = { param($a)
      [void]$script:calls.Add(($a -join ' '))
      if ($a[0] -eq 'inspect') { return @{ Exit = 0; Out = @('{"illapa.acceptance.owner":"someone-else","illapa.acceptance.kind":"restore-check","illapa.acceptance.run":"r1"}') } }
      @{ Exit = 0; Out = @() } }
    Assert-Throws { Remove-Owned -Type container -Name 'illapa-rc-r1' -Kind 'restore-check' -Run 'r1' } 'not owned'
    Assert-True (-not ($script:calls | Where-Object { $_ -like 'rm *' })) 'docker rm must not be called'
    $script:Docker = { param($a) [void]$script:calls.Add(($a -join ' ')); if ($a[0] -eq 'inspect') { return @{ Exit = 1; Out = @('none') } }; @{ Exit = 0; Out = @() } }
    $script:calls.Clear(); Remove-Owned -Type container -Name 'ghost' -Kind 'restore-check' -Run 'r1'
    Assert-True (-not ($script:calls | Where-Object { $_ -like 'rm *' })) 'a missing resource is not removed'
  }
  Check 'a resource that carries this tool run labels is removed' {
    $script:calls = New-Object System.Collections.ArrayList
    $script:Docker = { param($a) [void]$script:calls.Add(($a -join ' '))
      if ($a[0] -eq 'inspect') { return @{ Exit = 0; Out = @('{"illapa.acceptance.owner":"illapa-clean-unittest01","illapa.acceptance.kind":"restore-check","illapa.acceptance.run":"r1"}') } }
      @{ Exit = 0; Out = @() } }
    Remove-Owned -Type container -Name 'illapa-rc-r1' -Kind 'restore-check' -Run 'r1'
    Assert-True ($script:calls | Where-Object { $_ -like 'rm -f -v illapa-rc-r1' }) 'docker rm was expected'
  }
  Check 'the restored container identity is checked (running, image ID, revision label, published port) before credentials are sent' {
    $img = 'sha256:' + ('c' * 64); $sha40 = 'e' * 40
    function Mock([string]$running = 'true', [string]$imageId = $img, [string]$revision = $sha40, [string]$port = '127.0.0.1:55743', [int]$portExit = 0) {
      $script:Docker = { param($a)
        if ($a[0] -eq 'inspect') { return @{ Exit = 0; Out = @("$($script:m.running)|$($script:m.imageId)") } }
        if ($a[0] -eq 'image') { return @{ Exit = 0; Out = @('{"org.opencontainers.image.revision":"' + $script:m.revision + '"}') } }
        if ($a[0] -eq 'port') { return @{ Exit = $script:m.portExit; Out = @($script:m.port) } }
        @{ Exit = 0; Out = @() } }
      $script:m = @{ running = $running; imageId = $imageId; revision = $revision; port = $port; portExit = $portExit }
    }
    Mock; Assert-ContainerIdentity 'c' $img $sha40 55743
    Mock 'false'; Assert-Throws { Assert-ContainerIdentity 'c' $img $sha40 55743 } 'not running'
    Mock 'true' ('sha256:' + ('d' * 64)); Assert-Throws { Assert-ContainerIdentity 'c' $img $sha40 55743 } 'expected image'
    Mock 'true' $img ('9' * 40); Assert-Throws { Assert-ContainerIdentity 'c' $img $sha40 55743 } 'revision'
    Mock 'true' $img $sha40 '127.0.0.1:55999'; Assert-Throws { Assert-ContainerIdentity 'c' $img $sha40 55743 } 'does not publish'
    Mock 'true' $img $sha40 '0.0.0.0:55743'; Assert-Throws { Assert-ContainerIdentity 'c' $img $sha40 55743 } 'does not publish'
    $script:Docker = $null
  }  $script:Docker = $null

  $real = Join-Path $work 'real'; $target = Join-Path $work 'target'
  New-Item -ItemType Directory -Force $real, $target | Out-Null
  Set-Content (Join-Path $target 'outside.txt') 'outside'
  $junction = Join-Path $work 'link'; & cmd /c mklink /J $junction $target | Out-Null
  Check 'a junction anywhere in the path is rejected before anything is touched' {
    Assert-Throws { Assert-NoReparsePath (Join-Path $junction 'custody') } 'reparse point'
    Assert-Throws { Protect-Custody (Join-Path $junction 'custody') } 'reparse point'
    Assert-True (-not (Test-Path (Join-Path $target 'custody'))) 'nothing was created through the junction'
  }
  Check 'a junction inside the custody is rejected and the ACL of its target is left alone' {
    $custody = Join-Path $work 'custody1'; New-Item -ItemType Directory -Force $custody | Out-Null
    $before = (Get-Acl (Join-Path $target 'outside.txt')).Sddl
    & cmd /c mklink /J (Join-Path $custody 'evil') $target | Out-Null
    Assert-Throws { Protect-Custody $custody } 'reparse point'
    Assert-True ((Get-Acl (Join-Path $target 'outside.txt')).Sddl -eq $before) 'the target was not modified'
    & cmd /c rmdir (Join-Path $custody 'evil') | Out-Null
  }
  Check 'a custody ends with exactly one explicit, non-inherited full-control entry for the current user' {
    $custody = Join-Path $work 'custody2'; New-Item -ItemType Directory -Force $custody | Out-Null
    Set-Content (Join-Path $custody 'secret.dpapi') 'x'
    Protect-Custody $custody
    foreach ($item in @(Get-Item $custody) + @(Get-ChildItem $custody)) {
      $rules = @($item.GetAccessControl([Security.AccessControl.AccessControlSections]::Access).Access)
      Assert-True ($rules.Count -eq 1 -and $rules[0].FileSystemRights -eq 'FullControl' -and -not $rules[0].IsInherited) "ACL of $($item.Name)"
    }
  }
  Check 'paths outside the custody are refused' {
    $custody = Join-Path $work 'custody2'
    Assert-Throws { Assert-InsideCustody $custody (Join-Path $work 'elsewhere.txt') } 'outside the custody'
  }
  Check 'the schema must contain every migration of the candidate' {
    Assert-Throws { Assert-SchemaMatches @('a') @('a', 'b') } 'Expected migrations are not applied'
    Assert-SchemaMatches @('a', 'b', 'c') @('a', 'b')
  }
  Check 'image rollback is only allowed before the migration phase' {
    foreach ($p in 'planned', 'built', 'quiesced', 'backed-up') { Assert-True (-not (Test-SchemaMayHaveChanged $p)) $p }
    foreach ($p in 'migrating', 'migrated', 'recreated', 'committed') { Assert-True (Test-SchemaMayHaveChanged $p) $p }
  }
  Check 'JSON records are written atomically (no temporary file is left)' {
    $f = Join-Path $work 'rec.json'; Write-Json $f ([pscustomobject]@{ a = 1 })
    Assert-True ((Read-Json $f).a -eq 1 -and -not (Test-Path "$f.tmp")) 'atomic write'
  }

  # ================= Part 2: the tool against a fake docker =================
  Write-Host 'Part 2: tool with a fake docker'
  $localAppData = Join-Path $work 'localappdata'; New-Item -ItemType Directory -Force $localAppData | Out-Null
  $repo = Join-Path $work 'repo'; $toolDir = Join-Path $repo 'infra\local\cms'
  New-Item -ItemType Directory -Force $toolDir, (Join-Path $repo 'apps\cms\src\migrations') | Out-Null
  Copy-Item (Join-Path $cmsDir '*') $toolDir -Include 'acceptance.ps1', 'acceptance.lib.ps1', 'acceptance.override.yaml', 'clean-install.compose.yaml' -Force
  foreach ($m in '20260101_000000_first', '20260102_000000_second') { Set-Content (Join-Path $repo "apps\cms\src\migrations\$m.ts") '// migration' }
  Push-Location $repo
  try { & git init -q; & git config user.email t@t; & git config user.name t; & git add -A; & git commit -q -m init; $sha = (& git rev-parse HEAD).Trim() } finally { Pop-Location }
  $sha12 = $sha.Substring(0, 12)
  $bin = Join-Path $work 'bin'; New-Item -ItemType Directory -Force $bin | Out-Null
  Set-Content (Join-Path $bin 'docker.cmd') ('@powershell -NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $here 'fake-docker.ps1') + '" %*') -Encoding ascii
  $env:PATH = "$bin;$env:PATH"; $env:LOCALAPPDATA = $localAppData; $env:ILLAPA_ACCEPTANCE_NOSLEEP = '1'
  $env:FAKE_DOCKER_LOG = Join-Path $work 'docker.log'; $env:FAKE_DOCKER_RULES = Join-Path $work 'rules.json'

  $listener = [Net.HttpListener]::new(); $port = 55791; $listener.Prefixes.Add("http://127.0.0.1:$port/"); $listener.Start()
  $ps = [PowerShell]::Create(); [void]$ps.AddScript({ param($l) while ($l.IsListening) { try { $c = $l.GetContext(); $c.Response.StatusCode = 200; $c.Response.Close() } catch { break } } }).AddArgument($listener); [void]$ps.BeginInvoke()

  $OLD = 'sha256:' + ('a' * 64); $NEW = 'sha256:' + ('b' * 64); $env:FAKE_OLD_IMAGE = $OLD; $env:FAKE_NEW_IMAGE = $NEW; $projName = 'illapa-clean-fakeproj1'; $database = 'illapa_clean_fakeproj0001'
  $custody = Join-Path $localAppData "Illapa\acceptance\$projName"
  $std = {
    param($extra)
    $q = '\{\{\.Id\}\}'
    $rules = @($extra) + @(
      @{ match = '^context show$'; exit = 0; out = @('default') },
      @{ match = '^context inspect'; exit = 0; out = @('npipe:////./pipe/docker_engine') },
      @{ match = "^image inspect --format $q .*:prev-"; exit = 0; out = @($OLD) },
      @{ match = "^image inspect --format $q .*-cms:$sha12$"; exit = 0; out = @($NEW) },
      @{ match = "^image inspect --format \{\{json \.Config\.Labels\}\} .*-cms:$sha12$"; exit = 0; out = @("{`"org.opencontainers.image.revision`":`"$sha`"}") },
      @{ match = '^volume inspect [^-]'; exit = 0; out = @('{}') },
      @{ match = 'pg_isready'; exit = 0; out = @() },
      @{ match = 'payload_migrations'; exit = 0; out = @('20260101_000000_first', '20260102_000000_second') },
      @{ match = 'count\(\*\)'; exit = 0; out = @('1') })
    ConvertTo-Json -InputObject $rules -Depth 5 | Set-Content $env:FAKE_DOCKER_RULES
    Remove-Item "$($env:FAKE_DOCKER_LOG)*" -Recurse -Force -ErrorAction SilentlyContinue
  }
  function New-Instance {
    Remove-Item $custody -Recurse -Force -ErrorAction SilentlyContinue
    . (Join-Path $toolDir 'acceptance.lib.ps1'); $script:Project = $projName
    Protect-Custody $custody
    foreach ($n in 'postgres_password', 'database_owner_password', 'database_app_password', 'database_readonly_password', 'payload_secret', 'attestation_key_id', 'attestation_key', 'admin_password') {
      Set-Content (Join-Path $custody "$n.dpapi") (ConvertFrom-SecureString (ConvertTo-SecureString "value-$n" -AsPlainText -Force)) -Encoding ascii }
    Write-Json (Join-Path $custody 'identity.json') ([pscustomobject]@{ project = $projName; database = $database; port = $port; sha = 'f' * 40; adminEmail = 'a@example.test'; imageTag = "$projName-cms:latest"; imageId = $OLD; migrations = @() })
  }
  function Run-Tool([string[]]$toolArgs) {
    $ErrorActionPreference = 'Continue'   # the tool's own errors arrive on stderr and must not abort the test
    $out = & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $toolDir 'acceptance.ps1') @toolArgs -Project $projName 2>&1 | ForEach-Object { $_.ToString() }
    @{ Exit = $LASTEXITCODE; Text = ($out -join "`n") }
  }
  function Calls { if (Test-Path $env:FAKE_DOCKER_LOG) { @(Get-Content $env:FAKE_DOCKER_LOG) } else { @() } }
  function Index-Of([string[]]$lines, [string]$pattern, [int]$from = 0) { for ($i = $from; $i -lt $lines.Count; $i++) { if ($lines[$i] -match $pattern) { return $i } }; -1 }
  function Identity { Read-Json (Join-Path $custody 'identity.json') }

  Check 'upgrade, happy path: one image for build/migrate/cms, schema verified, identity written last' {
    New-Instance; & $std @()
    $r = Run-Tool @('-Action', 'upgrade'); Assert-True ($r.Exit -eq 0 -and $r.Text -match 'UPGRADED') $r.Text
    $c = Calls; $build = Index-Of $c 'build cms'; $migrate = Index-Of $c 'run --rm migrate'; $recreate = Index-Of $c 'force-recreate --no-deps cms'
    Assert-True ($build -ge 0 -and $migrate -gt $build -and $recreate -gt $migrate) 'order: build, migrate, recreate'
    $id = Identity; Assert-True ($id.sha -eq $sha -and $id.imageId -eq $NEW -and $id.imageTag -eq "$projName-cms:$sha12") 'identity points at the candidate'
    Assert-True ((Test-Path (Join-Path $custody 'upgrade-last.json')) -and -not (Test-Path (Join-Path $custody 'upgrade-journal.json'))) 'journal closed'
  }
  Check 'upgrade stops writes, then backs up, before touching the schema' {
    New-Instance; & $std @(); $r = Run-Tool @('-Action', 'upgrade')
    $c = Calls; $stop = Index-Of $c 'stop cms'; $dump = Index-Of $c 'pg_dump'; $migrate = Index-Of $c 'run --rm migrate'
    Assert-True ($stop -ge 0 -and $dump -gt $stop -and $migrate -gt $dump) "quiesce, dump, migrate :: $($r.Text)"
  }
  Check 'a failed build rolls the image back (verified) and never reaches the migration' {
    New-Instance; & $std @(@{ match = 'build cms'; exit = 1; out = @('build error') })
    $r = Run-Tool @('-Action', 'upgrade'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'ROLLED_BACK_IMAGE_ONLY') $r.Text
    Assert-True ((Index-Of (Calls) 'run --rm migrate') -eq -1) 'migrate must not run'
    Assert-True ((Identity).sha -eq ('f' * 40) -and -not (Test-Path (Join-Path $custody 'upgrade-journal.json'))) 'custody untouched, journal cleared'
  }
  Check 'a candidate tag that moves between build and migration aborts before migrating' {
    New-Instance
    # 1st Image-IdOf (after build) -> NEW; later ones -> a different image
    & $std @(@{ match = "^image inspect --format \{\{\.Id\}\} .*-cms:$sha12$"; exit = 0; out = @($NEW); once = $true })
    $rules = @(foreach ($x in (Get-Content $env:FAKE_DOCKER_RULES -Raw | ConvertFrom-Json)) { $x })
    $rules = @($rules[0]) + @([pscustomobject]@{ match = "^image inspect --format \{\{\.Id\}\} .*-cms:$sha12$"; exit = 0; out = @('sha256:' + ('d' * 64)) }) + @($rules | Select-Object -Skip 1)
    ConvertTo-Json -InputObject $rules -Depth 5 | Set-Content $env:FAKE_DOCKER_RULES
    $r = Run-Tool @('-Action', 'upgrade'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'no longer points') $r.Text
    Assert-True ($r.Text -match 'ROLLED_BACK_IMAGE_ONLY') 'rolled back because the schema was untouched'
    Assert-True ((Index-Of (Calls) 'run --rm migrate') -eq -1) 'migrate must not run with a different image'
  }
  Check 'a failed migration blocks: the previous image is NOT started, reconcile needs -Resume' {
    New-Instance; & $std @(@{ match = 'run --rm migrate'; exit = 1; out = @('migration failed'); once = $true })
    $r = Run-Tool @('-Action', 'upgrade'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'BLOCKED_SCHEMA_MAY_HAVE_CHANGED') $r.Text
    $c = Calls; $migrate = Index-Of $c 'run --rm migrate'
    Assert-True ((Index-Of $c 'up -d --no-deps cms' $migrate) -eq -1) 'no CMS may be started after the migration began'
    Assert-True ((Read-Json (Join-Path $custody 'upgrade-journal.json')).phase -eq 'migrating') 'journal records the phase'
    $r2 = Run-Tool @('-Action', 'reconcile'); Assert-True ($r2.Exit -ne 0 -and $r2.Text -match 'Resume') $r2.Text
    Assert-True ((Run-Tool @('-Action', 'up')).Text -match 'reconcile') 'up refuses while an upgrade is unfinished'
    $r3 = Run-Tool @('-Action', 'reconcile', '-Resume'); Assert-True ($r3.Exit -eq 0 -and $r3.Text -match 'UPGRADED') $r3.Text
    Assert-True ((Identity).sha -eq $sha) 'forward recovery committed the new identity'
  }
  Check 'a failure while recording the identity leaves a recoverable state, not a false success' {
    New-Instance; & $std @()
    $blocker = Join-Path $custody 'identity.json.tmp'; New-Item -ItemType Directory $blocker | Out-Null   # the atomic write cannot create its temporary file
    try { $r = Run-Tool @('-Action', 'upgrade') } finally { Remove-Item $blocker -Recurse -Force -ErrorAction SilentlyContinue }
    Assert-True ($r.Exit -ne 0 -and $r.Text -notmatch 'UPGRADED=') $r.Text
    Assert-True ((Read-Json (Join-Path $custody 'upgrade-journal.json')).phase -eq 'recreated') 'journal says the candidate is running but unrecorded'
    Assert-True ((Identity).sha -eq ('f' * 40)) 'the record still holds the previous SHA until it is committed'
    $r2 = Run-Tool @('-Action', 'reconcile', '-Resume'); Assert-True ($r2.Exit -eq 0 -and $r2.Text -match 'UPGRADED') $r2.Text
    Assert-True ((Identity).sha -eq $sha) 'reconcile committed it'
  }
  Check 'an interrupted upgrade before the migration is reconciled by a verified image rollback' {
    New-Instance; & $std @()
    Write-Json (Join-Path $custody 'upgrade-journal.json') ([pscustomobject]@{ phase = 'backed-up'; fromSha = 'f' * 40; toSha = $sha; previousTag = "$projName-cms:prev-aaaaaaaaaaaa"; previousImageId = $OLD
      candidateTag = "$projName-cms:$sha12"; candidateImageId = $NEW; backup = ''; startedAt = 'x' })
    $r = Run-Tool @('-Action', 'reconcile'); Assert-True ($r.Exit -eq 0 -and $r.Text -match 'ROLLED_BACK_IMAGE_ONLY') $r.Text
    Assert-True ((Index-Of (Calls) 'run --rm migrate') -eq -1) 'no migration during an image rollback'
  }
  Check 'a rollback that cannot be verified says so instead of claiming recovery' {
    New-Instance; & $std @(@{ match = 'build cms'; exit = 1; out = @('x') }, @{ match = '^inspect --format \{\{\.Image\}\} .*-cms-1$'; exit = 0; out = @($OLD); once = $true })
    $rules = @(foreach ($x in (Get-Content $env:FAKE_DOCKER_RULES -Raw | ConvertFrom-Json)) { $x })
    $rules = @($rules[0], $rules[1]) + @([pscustomobject]@{ match = '^inspect --format \{\{\.Image\}\} .*-cms-1$'; exit = 0; out = @('sha256:' + ('e' * 64)) }) + @($rules | Select-Object -Skip 2)
    ConvertTo-Json -InputObject $rules -Depth 5 | Set-Content $env:FAKE_DOCKER_RULES
    $r = Run-Tool @('-Action', 'upgrade'); Assert-True ($r.Exit -ne 0 -and ($r.Text -match 'ROLLBACK_UNVERIFIED' -or $r.Text -match 'does not use the image recorded')) $r.Text
  }
  Check 'a backup fails loudly when pg_dump fails, removes partial files and restarts the CMS it stopped' {
    New-Instance; & $std @(@{ match = 'pg_dump'; exit = 1; out = @('dump failed') })
    $r = Run-Tool @('-Action', 'backup'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'pg_dump') $r.Text
    $c = Calls; Assert-True ((Index-Of $c 'up -d --no-deps cms' (Index-Of $c 'stop cms')) -gt 0) 'the CMS was restarted'
    Assert-True (@(Get-ChildItem (Join-Path $custody 'backups') -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch '^$' }).Count -eq 0) 'no partial backup left'
  }
  Check 'PostgreSQL that never becomes ready is an error, not availability' {
    New-Instance; & $std @(@{ match = 'pg_isready'; exit = 1; out = @('no response') })
    $r = Run-Tool @('-Action', 'backup'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'did not become ready') $r.Text
  }
  Check 'a backup refuses a missing media volume instead of silently omitting it' {
    New-Instance; & $std @(@{ match = '^volume inspect [^-]'; exit = 1; out = @('no such volume') })
    $r = Run-Tool @('-Action', 'backup'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'media volume does not exist') $r.Text
  }
  Check 'a failed docker cp of the dump is an error and no manifest is written' {
    New-Instance; & $std @(@{ match = '^cp .*illapa-clean-fakeproj1-postgres-1:'; exit = 1; out = @('cp failed') })
    $r = Run-Tool @('-Action', 'backup'); Assert-True ($r.Exit -ne 0) $r.Text
    Assert-True (@(Get-ChildItem (Join-Path $custody 'backups') -Filter *.json -ErrorAction SilentlyContinue).Count -eq 0) 'no manifest without a complete backup'
  }
  Check 'restore-check without a complete backup, or with a path outside the custody, is refused' {
    New-Instance; & $std @()
    $r = Run-Tool @('-Action', 'restore-check'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'no complete backup|Cannot find') $r.Text
    $r = Run-Tool @('-Action', 'restore-check', '-BackupFile', (Join-Path $work 'evil.dump')); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'outside the custody|reparse|Cannot find') $r.Text
  }
  Check 'a restore failure (pg_restore) fails the check and only owned resources are removed' {
    New-Instance; & $std @()
    $null = Run-Tool @('-Action', 'backup')
    $dump = @(Get-ChildItem (Join-Path $custody 'backups') -Filter *.dump | Sort-Object Name)[-1]
    Assert-True ($dump -ne $null) 'a fake backup exists'
    Write-Json "$($dump.FullName).json" ([pscustomobject]@{ project = $projName; sha = $sha; database = (Get-FileHash $dump.FullName -Algorithm SHA256).Hash
      media = (Get-FileHash ($dump.FullName -replace '\.dump$', '.media.tgz') -Algorithm SHA256).Hash; mediaSums = (Get-FileHash ($dump.FullName -replace '\.dump$', '.media.sums') -Algorithm SHA256).Hash
      mediaFiles = 0; users = 1; sites = 1; editorial = 1; migrations = @('20260101_000000_first', '20260102_000000_second') })
    & $std @(@{ match = 'pg_restore'; exit = 1; out = @('restore failed') })
    $r = Run-Tool @('-Action', 'restore-check'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'pg_restore') $r.Text
    $removals = @(Calls | Where-Object { $_ -match '^(rm -f -v|volume rm)' })
    Assert-True ($removals.Count -ge 1 -and -not ($removals | Where-Object { $_ -match 'fakeproj1-(cms|postgres)-1' })) 'instance containers were never removed'
  }
  Check 'restore-check queries its throwaway PostgreSQL as that container superuser, never as the instance role' {
    New-Instance; & $std @(); $null = Run-Tool @('-Action', 'backup'); & $std @()
    $null = Run-Tool @('-Action', 'restore-check')      # it may still fail later on the fake media; the queries must already be right
    $queries = @(Calls | Where-Object { $_ -match 'psql .*-d restorecheck' })
    Assert-True ($queries.Count -ge 1) 'the restored database was queried'
    Assert-True (-not ($queries | Where-Object { $_ -notmatch 'psql -U postgres ' })) 'every query uses -U postgres'
  }
  Check 'a manifest that does not match its files is refused' {
    New-Instance; & $std @(); $null = Run-Tool @('-Action', 'backup')
    $dump = @(Get-ChildItem (Join-Path $custody 'backups') -Filter *.dump)[-1]
    $m = Read-Json "$($dump.FullName).json"; $m.database = 'DEADBEEF'; Write-Json "$($dump.FullName).json" $m
    $r = Run-Tool @('-Action', 'restore-check'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'does not match the hash') $r.Text
  }
  Check 'a custody reached through a junction is rejected by every action' {
    New-Instance
    $real = Join-Path $work 'realcustody'; Remove-Item $real -Recurse -Force -ErrorAction SilentlyContinue; Move-Item $custody $real
    & cmd /c mklink /J $custody $real | Out-Null
    try { & $std @(); $r = Run-Tool @('-Action', 'status'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'reparse point') $r.Text }
    finally { & cmd /c rmdir $custody | Out-Null; Move-Item $real $custody }
  }
  Check 'adopt never overwrites an existing custody without -Force' {
    New-Instance; & $std @()
    $r = Run-Tool @('-Action', 'adopt', '-Database', $database, '-HostPort', "$port"); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'already exists') $r.Text
  }
  Check 'up and recreate-cms refuse an image that is not the recorded one' {
    New-Instance; & $std @(@{ match = "^image inspect --format \{\{\.Id\}\} $projName-cms:latest$"; exit = 0; out = @('sha256:' + ('9' * 64)) })
    $r = Run-Tool @('-Action', 'up'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'not the one recorded') $r.Text
    $r = Run-Tool @('-Action', 'recreate-cms'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'not the one') $r.Text
  }
  Check 'a remote Docker context is refused before any secret is loaded' {
    New-Instance; & $std @(@{ match = '^context inspect'; exit = 0; out = @('tcp://203.0.113.5:2376') })
    $r = Run-Tool @('-Action', 'up'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'not a local Windows named-pipe') $r.Text
    Assert-True ((Index-Of (Calls) 'compose') -eq -1) 'no compose call was made'
  }
  # ---- Round 3: findings of the final independent review ----
  function New-Journal([string]$phase) {
    Write-Json (Join-Path $custody 'upgrade-journal.json') ([pscustomobject]@{ phase = $phase; fromSha = 'f' * 40; toSha = $sha; previousTag = "$projName-cms:prev-aaaaaaaaaaaa"; previousImageId = $OLD
      candidateTag = "$projName-cms:$sha12"; candidateImageId = $NEW; backup = 'x'; startedAt = 'x' })
  }
  Check 'a resume from "migrating" that fails early is blocked, never turned into an image rollback' {
    New-Instance; & $std @(@{ match = "^image inspect --format \{\{\.Id\}\} .*-cms:$sha12$"; exit = 1; out = @('no such image') }); New-Journal 'migrating'
    $r = Run-Tool @('-Action', 'reconcile', '-Resume'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'BLOCKED_SCHEMA_MAY_HAVE_CHANGED' -and $r.Text -notmatch 'ROLLED_BACK') $r.Text
    Assert-True ((Index-Of (Calls) 'up -d --no-deps cms') -eq -1) 'the previous image must not be started'
    Assert-True ((Read-Json (Join-Path $custody 'upgrade-journal.json')).phase -eq 'migrating') 'the journal still says migrating'
  }
  Check 'a resume from "recreated" re-verifies the running image instead of declaring success' {
    New-Instance; & $std @(); New-Journal 'recreated'      # the fake CMS still reports the OLD image
    $r = Run-Tool @('-Action', 'reconcile', '-Resume'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'does not use the candidate image' -and $r.Text -notmatch 'UPGRADED=') $r.Text
    Assert-True ((Identity).sha -eq ('f' * 40)) 'the identity was not written'
  }
  Check 'a resume refuses a checkout that is not the upgrade target' {
    New-Instance; & $std @(); Write-Json (Join-Path $custody 'upgrade-journal.json') ([pscustomobject]@{ phase = 'migrating'; fromSha = 'f' * 40; toSha = ('1' * 40); previousTag = 'x'; previousImageId = $OLD
      candidateTag = "$projName-cms:111111111111"; candidateImageId = $NEW; backup = 'x'; startedAt = 'x' })
    $r = Run-Tool @('-Action', 'reconcile', '-Resume'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'targets') $r.Text
  }
  Check 'a JSON record survives a failed replacement (the old content is never lost)' {
    $f = Join-Path $work 'keep.json'; Write-Json $f ([pscustomobject]@{ v = 1 })
    $lockedTemp = [IO.File]::Open("$f.tmp", 'OpenOrCreate', 'ReadWrite', 'None')
    try { Assert-Throws { Write-Json $f ([pscustomobject]@{ v = 2 }) } '.' } finally { $lockedTemp.Dispose(); Remove-Item "$f.tmp" -ErrorAction SilentlyContinue }
    Assert-True ((Read-Json $f).v -eq 1) 'the destination still holds the previous record'
  }
  Check 'a backup is refused while an upgrade is unfinished' {
    New-Instance; & $std @(); New-Journal 'recreated'
    $r = Run-Tool @('-Action', 'backup'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'reconcile') $r.Text
    Assert-True ((Index-Of (Calls) 'pg_dump') -eq -1) 'nothing was captured'
  }
  Check 'two operations on the same project cannot run at once' {
    New-Instance; & $std @()
    $held = [IO.File]::Open((Join-Path $custody 'operation.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    try { $r = Run-Tool @('-Action', 'status') ; $r2 = Run-Tool @('-Action', 'backup') } finally { $held.Dispose() }
    Assert-True ($r2.Exit -ne 0 -and $r2.Text -match 'Another acceptance operation') $r2.Text
  }
  Check 'restore-instance refuses to write into a pre-existing volume of the new project' {
    New-Instance; & $std @(); $null = Run-Tool @('-Action', 'backup')
    & $std @(@{ match = '^volume inspect illapa_clean_fakeproj2_pg$'; exit = 0; out = @('{}') })
    $r = Run-Tool @('-Action', 'restore-instance', '-NewProject', 'illapa-clean-fakeproj2', '-NewDatabase', 'illapa_clean_fakeproj0002', '-NewHostPort', '55792')
    Assert-True ($r.Exit -ne 0 -and $r.Text -match 'already exists; refusing to restore into it') $r.Text
    Assert-True (-not (Test-Path (Join-Path $localAppData 'Illapa\acceptance\illapa-clean-fakeproj2'))) 'no custody was created'
  }
  Check 'restore-instance refuses to open a backup with code that is not the one it was taken with' {
    New-Instance; & $std @(); $null = Run-Tool @('-Action', 'backup')
    $dump = @(Get-ChildItem (Join-Path $custody 'backups') -Filter *.dump)[-1]
    $m = Read-Json "$($dump.FullName).json"; $m.sha = ('2' * 40); Write-Json "$($dump.FullName).json" $m
    & $std @(@{ match = '^volume inspect illapa_clean_fakeproj3_'; exit = 1; out = @('no such volume') }, @{ match = "^image inspect --format \{\{\.Id\}\} $projName-cms:222222222222$"; exit = 1; out = @('no such image') })
    $r = Run-Tool @('-Action', 'restore-instance', '-NewProject', 'illapa-clean-fakeproj3', '-NewDatabase', 'illapa_clean_fakeproj0003', '-NewHostPort', '55793')
    Assert-True ($r.Exit -ne 0 -and $r.Text -match "backup's SHA") $r.Text
  }
  Check 'a failed restore-instance preserves volumes, custody and evidence; it only stops verified containers' {
    New-Instance; & $std @(); $null = Run-Tool @('-Action', 'backup')
    $tag12 = ('f' * 12)
    & $std @(@{ match = 'pg_restore'; exit = 1; out = @('restore failed') },
             @{ match = '^volume inspect illapa_clean_fakeproj4_'; exit = 1; out = @('Error response from daemon: get illapa_clean_fakeproj4_pg: no such volume') },
             @{ match = "^image inspect --format \{\{\.Id\}\} $projName-cms:$tag12$"; exit = 0; out = @($OLD) },
             @{ match = "^image inspect --format \{\{json \.Config\.Labels\}\} $projName-cms:$tag12$"; exit = 0; out = @('{"org.opencontainers.image.revision":"' + ('f' * 40) + '"}') },
             @{ match = '^inspect --format \{\{json \.Config\.Labels\}\} illapa-clean-fakeproj4-'; exit = 0; out = @('{"com.docker.compose.project":"illapa-clean-fakeproj4"}') })
    $r = Run-Tool @('-Action', 'restore-instance', '-NewProject', 'illapa-clean-fakeproj4', '-NewDatabase', 'illapa_clean_fakeproj0004', '-NewHostPort', '55794')
    Assert-True ($r.Exit -ne 0 -and $r.Text -match 'pg_restore|restore failed') $r.Text
    $c = Calls
    Assert-True (-not ($c | Where-Object { $_ -match ' down ' })) 'compose down must never be used for cleanup'
    Assert-True (-not ($c | Where-Object { $_ -match '^(volume rm|volume prune|system prune|rm ) ?' })) 'nothing persistent or removable is deleted automatically'
    Assert-True ($c | Where-Object { $_ -match '^stop illapa-clean-fakeproj4-' }) 'only verified containers of that project are stopped'
    Assert-True (Test-Path (Join-Path $localAppData 'Illapa\acceptance\illapa-clean-fakeproj4')) 'the custody of the failed attempt is kept as evidence'
    Assert-True ($r.Text -match 'nothing was deleted') $r.Text
  }
  Check 'restore-instance refuses a tagged image whose revision label is another SHA' {
    New-Instance; & $std @(); $null = Run-Tool @('-Action', 'backup')
    $tag12 = ('f' * 12)
    & $std @(@{ match = '^volume inspect illapa_clean_fakeproj5_'; exit = 1; out = @('no such volume') },
             @{ match = "^image inspect --format \{\{\.Id\}\} $projName-cms:$tag12$"; exit = 0; out = @($OLD) },
             @{ match = "^image inspect --format \{\{json \.Config\.Labels\}\} $projName-cms:$tag12$"; exit = 0; out = @('{"org.opencontainers.image.revision":"' + ('9' * 40) + '"}') })
    $r = Run-Tool @('-Action', 'restore-instance', '-NewProject', 'illapa-clean-fakeproj5', '-NewDatabase', 'illapa_clean_fakeproj0005', '-NewHostPort', '55795')
    Assert-True ($r.Exit -ne 0 -and $r.Text -match 'carries the backup') $r.Text
  }
  Check 'an unreadable volume probe is not mistaken for absence' {
    New-Instance; & $std @(); $null = Run-Tool @('-Action', 'backup')
    & $std @(@{ match = '^volume inspect illapa_clean_fakeproj6_'; exit = 1; out = @('Cannot connect to the Docker daemon') })
    $r = Run-Tool @('-Action', 'restore-instance', '-NewProject', 'illapa-clean-fakeproj6', '-NewDatabase', 'illapa_clean_fakeproj0006', '-NewHostPort', '55796')
    Assert-True ($r.Exit -ne 0 -and $r.Text -match 'Could not tell whether volume') $r.Text
  }
  Check 'a resume from "committed" still verifies the candidate before reporting success' {
    New-Instance; & $std @(); New-Journal 'committed'      # the fake CMS reports the OLD image
    $r = Run-Tool @('-Action', 'reconcile', '-Resume'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'does not use the candidate image' -and $r.Text -notmatch 'UPGRADED=') $r.Text
  }
  Check 'a resume from "recreated" restarts a stopped candidate instead of waiting for it' {
    New-Instance; & $std @(); New-Journal 'recreated'
    & $std @(@{ match = '^inspect --format \{\{\.Image\}\} .*-cms-1$'; exit = 0; out = @($NEW) })      # the restarted candidate runs the candidate image
    $r = Run-Tool @('-Action', 'reconcile', '-Resume')
    Assert-True ((Index-Of (Calls) 'up -d --no-deps cms') -ge 0) 'the candidate was started again'
    Assert-True ($r.Exit -eq 0 -and $r.Text -match 'UPGRADED=') $r.Text
  }
  Check 'a resume from "committed" re-checks the schema against the database before reporting success' {
    New-Instance; & $std @(@{ match = '^inspect --format \{\{\.Image\}\} .*-cms-1$'; exit = 0; out = @($NEW) }, @{ match = 'payload_migrations'; exit = 0; out = @('20260101_000000_first') }); New-Journal 'committed'
    Write-Json (Join-Path $custody 'identity.json') ([pscustomobject]@{ project = $projName; database = $database; port = $port; sha = $sha; adminEmail = 'a@example.test'; imageTag = "$projName-cms:$sha12"; imageId = $NEW; migrations = @('20260101_000000_first') })   # the record matches: only the schema check can fail
    $r = Run-Tool @('-Action', 'reconcile', '-Resume'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'Schema|migration' -and $r.Text -notmatch 'UPGRADED=') $r.Text
  }
  Check 'a resume from "committed" refuses a custody record that does not match the running state, and accepts a matching one' {
    New-Instance; & $std @(@{ match = '^inspect --format \{\{\.Image\}\} .*-cms-1$'; exit = 0; out = @($NEW) }); New-Journal 'committed'      # identity still says the old image
    $r = Run-Tool @('-Action', 'reconcile', '-Resume'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'custody record does not match' -and $r.Text -notmatch 'UPGRADED=') $r.Text
    New-Instance; & $std @(@{ match = '^inspect --format \{\{\.Image\}\} .*-cms-1$'; exit = 0; out = @($NEW) }); New-Journal 'committed'
    Write-Json (Join-Path $custody 'identity.json') ([pscustomobject]@{ project = $projName; database = $database; port = $port; sha = $sha; adminEmail = 'a@example.test'; imageTag = "$projName-cms:$sha12"; imageId = $NEW; migrations = @('20260101_000000_first', '20260102_000000_second') })
    $r = Run-Tool @('-Action', 'reconcile', '-Resume'); Assert-True ($r.Exit -eq 0 -and $r.Text -match 'UPGRADED=') $r.Text
  }
  Check 'init refuses a partial custody before any secret exists or any container starts' {
    New-Instance; Remove-Item (Join-Path $custody 'identity.json') -Force; & $std @(); $before = @(Get-ChildItem $custody).Count
    $r = Run-Tool @('-Action', 'init', '-Database', $database, '-HostPort', "$port", '-AdminEmail', 'a@example.test')
    Assert-True ($r.Exit -ne 0 -and $r.Text -match 'already exists') $r.Text
    Assert-True (@(Get-ChildItem $custody).Count -eq $before) 'no secret was added'
    Assert-True ((Index-Of (Calls) '^compose') -eq -1) 'no compose call was made'
  }
  Check 'init refuses a pre-existing named volume of the identity and creates no custody' {
    New-Instance; Remove-Item $custody -Recurse -Force; & $std @(@{ match = '^volume ls --format'; exit = 0; out = @('illapa_clean_fakeproj1_pg') })
    $r = Run-Tool @('-Action', 'init', '-Database', $database, '-HostPort', "$port", '-AdminEmail', 'a@example.test')
    Assert-True ($r.Exit -ne 0 -and $r.Text -match "Volume 'illapa_clean_fakeproj1_pg' already exists") $r.Text
    Assert-True (-not (Test-Path $custody)) 'no custody was created'
    Assert-True ((Index-Of (Calls) '^compose') -eq -1) 'no compose call was made'
  }
  Check 'a resume does not report success while the CMS container is not running' {
    New-Instance; & $std @(@{ match = '^inspect --format \{\{\.State\.Running\}\} .*-cms-1$'; exit = 0; out = @('false') }, @{ match = '^inspect --format \{\{\.Image\}\} .*-cms-1$'; exit = 0; out = @($NEW) }); New-Journal 'recreated'
    $r = Run-Tool @('-Action', 'reconcile', '-Resume'); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'not running' -and $r.Text -notmatch 'UPGRADED=') $r.Text
  }
  Check 'init refuses a container with the identity name even without the Compose label' {
    New-Instance; Remove-Item $custody -Recurse -Force; & $std @(@{ match = '^ps -a -q --no-trunc --filter name='; exit = 0; out = @(('a' * 64)) })
    $r = Run-Tool @('-Action', 'init', '-Database', $database, '-HostPort', "$port", '-AdminEmail', 'a@example.test')
    Assert-True ($r.Exit -ne 0 -and $r.Text -match 'already exists') $r.Text
    Assert-True (-not (Test-Path $custody)) 'no custody was created'
  }
  Check 'a failed restore-instance does not stop a container whose project label is not its own' {
    New-Instance; & $std @(); $null = Run-Tool @('-Action', 'backup')
    $tag12 = ('f' * 12)
    & $std @(@{ match = 'pg_restore'; exit = 1; out = @('restore failed') },
             @{ match = '^volume inspect illapa_clean_fakeproj7_'; exit = 1; out = @('Error response from daemon: no such volume') },
             @{ match = "^image inspect --format \{\{\.Id\}\} $projName-cms:$tag12$"; exit = 0; out = @($OLD) },
             @{ match = "^image inspect --format \{\{json \.Config\.Labels\}\} $projName-cms:$tag12$"; exit = 0; out = @('{"org.opencontainers.image.revision":"' + ('f' * 40) + '"}') },
             @{ match = '^inspect --format \{\{json \.Config\.Labels\}\} illapa-clean-fakeproj7-'; exit = 0; out = @('{"com.docker.compose.project":"somebody-else"}') })
    $r = Run-Tool @('-Action', 'restore-instance', '-NewProject', 'illapa-clean-fakeproj7', '-NewDatabase', 'illapa_clean_fakeproj0007', '-NewHostPort', '55797')
    Assert-True ($r.Exit -ne 0 -and $r.Text -match 'restore failed') $r.Text
    Assert-True ((Index-Of (Calls) 'pg_restore') -ge 0) 'the failure happened after resources existed, so the ownership inspection was reached'
    Assert-True ((Index-Of (Calls) '^inspect --format \{\{json \.Config\.Labels\}\} illapa-clean-fakeproj7-') -ge 0) 'ownership was inspected'
    Assert-True (-not (Calls | Where-Object { $_ -match '^stop illapa-clean-fakeproj7-' })) 'a container labelled for another project is never stopped'
  }
  Check 'init refuses a custody root reached through a junction before it creates any folder' {
    New-Instance; Remove-Item $custody -Recurse -Force
    $acceptanceRoot = Join-Path $localAppData 'Illapa\acceptance'; $aside = Join-Path $work 'acceptance-aside'; $elsewhere = Join-Path $work 'elsewhere'
    New-Item -ItemType Directory -Force $elsewhere | Out-Null; Move-Item $acceptanceRoot $aside; & cmd /c mklink /J $acceptanceRoot $elsewhere | Out-Null
    try {
      & $std @(); $r = Run-Tool @('-Action', 'init', '-Database', $database, '-HostPort', "$port", '-AdminEmail', 'a@example.test')
      Assert-True ($r.Exit -ne 0 -and $r.Text -match 'reparse point') $r.Text
      Assert-True (@(Get-ChildItem $elsewhere -Force).Count -eq 0) 'nothing was created behind the junction'
      Assert-True ((Index-Of (Calls) '^compose') -eq -1) 'no compose call was made'
    } finally { & cmd /c rmdir $acceptanceRoot | Out-Null; Move-Item $aside $acceptanceRoot }
  }
  Check 'restore-instance verifies the container identity before it sends any credential (order in the source)' {
    $src = [IO.File]::ReadAllText((Join-Path $toolDir 'acceptance.ps1'))
    $identity = $src.IndexOf('Assert-ContainerIdentity "$NewProject-cms-1"'); $post = $src.IndexOf('Invoke-RestMethod -Method Post -Uri "$base/api/users/login"')
    $last = $src.LastIndexOf('Assert-ContainerIdentity "$NewProject-cms-1"')
    Assert-True ($identity -ge 0 -and $post -gt $identity) 'the identity check precedes the first use of a credential'
    Assert-True ($last -gt $identity -and $last -lt $post) 'and it is repeated immediately before the login request'
  }
  Check 'restore-instance releases its identity lock on an early failure' {
    New-Instance; & $std @(); $null = Run-Tool @('-Action', 'backup')
    & $std @(@{ match = '^volume inspect illapa_clean_fakeproj8_'; exit = 1; out = @('Cannot connect to the Docker daemon') })
    $r1 = Run-Tool @('-Action', 'restore-instance', '-NewProject', 'illapa-clean-fakeproj8', '-NewDatabase', 'illapa_clean_fakeproj0008', '-NewHostPort', '55798')
    Assert-True ($r1.Exit -ne 0) $r1.Text
    $lock = Join-Path $localAppData 'Illapa\clean-install-locks\illapa-clean-fakeproj8.lock'
    $h = [IO.File]::Open($lock, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None); $h.Dispose()   # fails if the failed run left the lock held
  }
  Check 'adopt validates ownership with an unquoted template and never reaches a quoted key' {
    New-Instance; Remove-Item $custody -Recurse -Force
    & $std @(@{ match = '^inspect --format \{\{json \.Config\.Labels\}\} '; exit = 0; out = @('{"com.docker.compose.project":"illapa-clean-fakeproj1"}') },
             @{ match = 'range \.Config\.Env'; exit = 0; out = @("ILLAPA_CLEAN_DATABASE=$database") })
    $r = Run-Tool @('-Action', 'adopt', '-Database', $database, '-HostPort', "$port")
    Assert-True ($r.Text -match 'Could not read') "adopt should pass the ownership checks and stop at the missing secrets: $($r.Text)"
    Assert-True (-not (Calls | Where-Object { $_ -match 'index \.Config' })) 'no quoted template key may be sent'
  }
  Check 'adopt refuses a partial custody directory' {
    New-Instance; Remove-Item (Join-Path $custody 'identity.json') -Force; & $std @()
    $r = Run-Tool @('-Action', 'adopt', '-Database', $database, '-HostPort', "$port"); Assert-True ($r.Exit -ne 0 -and $r.Text -match 'already exists') $r.Text
  }
  $listener.Stop()
} finally {
  Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item Env:FAKE_DOCKER_LOG, Env:FAKE_DOCKER_RULES, Env:ILLAPA_ACCEPTANCE_NOSLEEP -ErrorAction SilentlyContinue
}
Write-Host ""
Write-Host "$passed passed, $($failures.Count) failed"
if ($failures.Count) { $failures | ForEach-Object { Write-Host "FAILED: $_" }; exit 1 }


