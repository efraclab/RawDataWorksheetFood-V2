# Run from: frontend\src    Dry run: powershell -ExecutionPolicy Bypass -File .\patch-save-refresh.ps1    Apply: add -Apply
param([switch]$Apply)
$utf8 = New-Object System.Text.UTF8Encoding($false)
$f = (Resolve-Path "core\worksheet\components\WorksheetDetails.tsx").Path
$t = [IO.File]::ReadAllText($f)
if ($t.Contains('preparationEngineWorksheet')) { "ALREADY PATCHED"; exit }
$nl = if ($t.Contains("`r`n")) { "`r`n" } else { "`n" }

# 1) after Save Draft, refresh the page's copy of each parameter's saved data
$a = 'if (refreshed) setWorksheet(refreshed);'
if (([regex]::Matches($t, [regex]::Escape($a))).Count -ne 1) { throw "anchor 1 not found exactly once" }
$aNew = @'
if (refreshed) {
        setWorksheet(refreshed);
        // Keep the page's copy of the saved child data in sync with the database.
        // Without this, the screen re-reads the copy taken at page load and
        // overwrites what was just saved (and the next Save Draft would send it back).
        const freshById = new Map(((refreshed as any).parameters ?? []).map((p: any) => [p.id, p]));
        setAddedParameters((current) =>
          current.map((p: any) => {
            const fresh: any = freshById.get(p.id);
            return fresh
              ? {
                  ...p,
                  preparations: fresh.preparations ?? p.preparations,
                  calculations: fresh.calculations ?? p.calculations,
                  files: fresh.files ?? p.files,
                }
              : p;
          })
        );
      }
'@
$aNew = $aNew -replace "`r?`n", $nl
$t = $t.Replace($a, $aNew.TrimEnd())

# 2) give the preparation engine a stable object instead of a new one on every render
$b = 'worksheet={{ ...selectedParameter, preparationCompletedAt: null }}'
if (([regex]::Matches($t, [regex]::Escape($b))).Count -ne 1) { throw "anchor 2 not found exactly once" }
$t = $t.Replace($b, 'worksheet={preparationEngineWorksheet}')

$rx = [regex]'(const selectedParameter =\s+expandedParameterId === null\s+\? null\s+: addedParameters\.find\(\s+\(parameter\) => parameter\.id === expandedParameterId\s+\) \?\? null;)'
if ($rx.Matches($t).Count -ne 1) { throw "anchor 3 (selectedParameter) not found exactly once" }
$memo = "$nl$nl  const preparationEngineWorksheet = useMemo(() => (selectedParameter ? { ...selectedParameter, preparationCompletedAt: null } : null), [selectedParameter]);"
$t = $rx.Replace($t, '$1' + $memo)

"PATCH OK"
if ($Apply) { Copy-Item $f ($f + '.bak10'); [IO.File]::WriteAllText($f, $t, $utf8); "written (backup .bak10)" } else { "DRY RUN - nothing written" }
