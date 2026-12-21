# Run from: frontend\src   (after patch-blank-prep.ps1 was applied)
param([switch]$Apply)
$file = (Resolve-Path "core\worksheet\components\WorksheetDetails.tsx").Path
$t = [IO.File]::ReadAllText($file)
if ($t.Contains('blankOpenSignal')) { "ALREADY PATCHED"; return }
if (-not $t.Contains('BlankPreparationSection')) { throw "Run patch-blank-prep.ps1 -Apply first" }
$nl = if ($t.Contains("`r`n")) { "`r`n" } else { "`n" }

$a = 'useState<Record<number, BlankPreparationItem[]>>({});'
if (([regex]::Matches($t, [regex]::Escape($a))).Count -ne 1) { throw "state anchor" }
$t = $t.Replace($a, $a + $nl + '  const [blankOpenSignal, setBlankOpenSignal] = useState(0);')

$r1 = [regex]'<BlankPreparationSection(\s+)isLocked'
if ($r1.Matches($t).Count -ne 1) { throw "section anchor" }
$t = $r1.Replace($t, '<BlankPreparationSection${1}openSignal={blankOpenSignal}${1}isLocked')

$r2 = [regex]'<PreparationEngine(\s+)key=\{selectedParameter\.id\}'
if ($r2.Matches($t).Count -ne 1) { throw "engine anchor" }
$t = $r2.Replace($t, '<PreparationEngine${1}key={selectedParameter.id}${1}onSelectBlank={() => setBlankOpenSignal((n) => n + 1)}')

"PATCH OK (3 edits)"
if ($Apply) { Copy-Item $file ($file + '.bak6'); [IO.File]::WriteAllText($file, $t, (New-Object System.Text.UTF8Encoding($false))); "WRITTEN (backup .bak6)" } else { "DRY RUN" }
