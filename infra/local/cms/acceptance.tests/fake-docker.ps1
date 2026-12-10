# Test double for `docker`: logs every call and answers from a rules file plus a few stateful built-ins.
# Rules: [{ match: <regex over the joined arguments>, exit: n, out: [..], once: true|false }], evaluated first.
$all = @($args)
if ($all.Count -ge 2 -and $all[0] -eq '--context') { $all = @($all | Select-Object -Skip 2) }   # the tool pins the context explicitly
$line = ($all -join ' ')
Add-Content -LiteralPath $env:FAKE_DOCKER_LOG -Value $line
$used = $env:FAKE_DOCKER_LOG + '.used'
$rules = @(foreach ($x in (Get-Content -LiteralPath $env:FAKE_DOCKER_RULES -Raw | ConvertFrom-Json)) { $x })   # 5.1 wraps a JSON array in one object
for ($i = 0; $i -lt $rules.Count; $i++) {
  $r = $rules[$i]
  if ($line -match $r.match) {
    $once = ($r.PSObject.Properties.Name -contains 'once') -and $r.once
    if ($once -and (Test-Path $used) -and ((Get-Content $used) -contains "$i")) { continue }
    if ($once) { Add-Content $used "$i" }
    if ($r.PSObject.Properties.Name -contains 'out') { $r.out | ForEach-Object { Write-Output $_ } }
    exit ([int]$r.exit)
  }
}
$state = $env:FAKE_DOCKER_LOG + '.state'; New-Item -ItemType Directory -Force $state | Out-Null
$a = $all
function Labels-From($list) { $h = @{}; for ($i = 0; $i -lt $list.Count - 1; $i++) { if ($list[$i] -eq '--label') { $k, $v = $list[$i + 1] -split '=', 2; $h[$k] = $v } }; $h }
# Container state the tool depends on: `compose ... stop` stops the CMS, `compose ... up ... cms` starts it again.
if ($a[0] -eq 'compose' -and $line -match ' stop cms$') { Set-Content (Join-Path $state 'cms-stopped') '1'; exit 0 }
if ($a[0] -eq 'compose' -and $line -match ' up .*cms') {
  Remove-Item (Join-Path $state 'cms-stopped') -ErrorAction SilentlyContinue
  $imageFile = Join-Path $state 'cms-image'   # a recreated container runs the image its tag points to; a plain start keeps the container's image
  if ($line -match 'force-recreate') { Set-Content $imageFile $env:FAKE_NEW_IMAGE } elseif (-not (Test-Path $imageFile)) { Set-Content $imageFile $env:FAKE_OLD_IMAGE }
  exit 0
}
if ($a[0] -eq 'inspect' -and $line -match '\{\{\.Image\}\} (\S+)$') { $f = Join-Path $state 'cms-image'; if (Test-Path $f) { (Get-Content $f -Raw).Trim() } else { $env:FAKE_OLD_IMAGE }; exit 0 }
if ($a[0] -eq 'inspect' -and $line -match '\{\{\.State\.Running\}\} (\S+)$') { if ($Matches[1] -match 'cms-1$' -and (Test-Path (Join-Path $state 'cms-stopped'))) { 'false' } else { 'true' }; exit 0 }
if ($a[0] -in 'create', 'run') {
  $n = $a.IndexOf('--name'); if ($n -ge 0) { (Labels-From $a) | ConvertTo-Json | Set-Content (Join-Path $state "c-$($a[$n + 1])") }
  exit 0
}
if ($a[0] -eq 'volume' -and $a[1] -eq 'create') { (Labels-From $a) | ConvertTo-Json | Set-Content (Join-Path $state "v-$($a[-1])"); exit 0 }
if ($a[0] -eq 'inspect' -and $line -match 'json \.Config\.Labels\}\} (\S+)$') { $f = Join-Path $state "c-$($Matches[1])"; if (Test-Path $f) { Get-Content $f -Raw; exit 0 }; exit 1 }
if ($a[0] -eq 'volume' -and $a[1] -eq 'inspect' -and $line -match 'json \.Labels\}\} (\S+)$') { $f = Join-Path $state "v-$($Matches[1])"; if (Test-Path $f) { Get-Content $f -Raw; exit 0 }; exit 1 }
if ($a[0] -eq 'cp') { $dest = $a[-1]; if ($dest -match '^[A-Za-z]:\\') { Set-Content -LiteralPath $dest -Value 'fake' }; exit 0 }
exit 0


