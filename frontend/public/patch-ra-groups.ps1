# Run from: frontend\src      Dry run: powershell -ExecutionPolicy Bypass -File .\patch-ra-groups.ps1      Apply: add -Apply
param([switch]$Apply)
$utf8 = New-Object System.Text.UTF8Encoding($false)

# ---- 1) WorksheetDetails.tsx: tell the engine which group the selected parameter belongs to
$f1 = (Resolve-Path "core\worksheet\components\WorksheetDetails.tsx").Path
$t = [IO.File]::ReadAllText($f1)
if ($t.Contains('defaultGroupId')) { "WorksheetDetails: ALREADY PATCHED" }
else {
  $rx = [regex]'<PreparationEngine(\s+)key=\{selectedParameter\.id\}'
  if ($rx.Matches($t).Count -ne 1) { throw "WorksheetDetails: PreparationEngine anchor not found exactly once" }
  $attr = 'defaultGroupId={(() => { const code = String(availableParameters.find((p) => p.paraCode === selectedParameter.paraCode)?.groupCode ?? "").trim(); return code ? activePreparationRegistry.find((d) => d.groupCodes?.includes(code))?.id : undefined; })()}'
  $t = $rx.Replace($t, '<PreparationEngine${1}key={selectedParameter.id}${1}' + $attr)
  "WorksheetDetails: PATCH OK"
  if ($Apply) { Copy-Item $f1 ($f1 + '.bak7'); [IO.File]::WriteAllText($f1, $t, $utf8); "  written (backup .bak7)" }
}

# ---- 2) SampleData.ts: add groupCode
$f2 = Get-ChildItem -Recurse -Filter SampleData.ts | Where-Object { $_.FullName -match 'models' } | Select-Object -First 1
$s = [IO.File]::ReadAllText($f2.FullName)
if ($s.Contains('groupCode')) { "SampleData: ALREADY PATCHED" }
else {
  if (([regex]::Matches($s, 'paraCode: string;')).Count -ne 1) { throw "SampleData: anchor not found exactly once" }
  $s = $s.Replace('paraCode: string;', 'paraCode: string;' + $(if ($s.Contains("`r`n")) {"`r`n"} else {"`n"}) + '    groupCode?: string | null;')
  "SampleData: PATCH OK ($($f2.FullName.Substring($f2.FullName.IndexOf('src')+4)))"
  if ($Apply) { Copy-Item $f2.FullName ($f2.FullName + '.bak7'); [IO.File]::WriteAllText($f2.FullName, $s, $utf8); "  written (backup .bak7)" }
}
if (-not $Apply) { "DRY RUN - nothing written" }
