# Run one configuration (A, B or Best) on every id in heldout_ids.txt through Harbor.
# Keys come from YOUR environment, never from the repo.
#
# Harbor 0.28 resolves a single registry task with `-t <dataset>/<task>`; the official
# held-out references are therefore `swe-rebench/<id>`. We invoke Harbor once per id so
# each finished trial folder lands in runs/<Config>/ immediately and a failure stops
# the config instead of looping.
param(
    [Parameter(Mandatory = $true)][ValidateSet("A", "B", "Best")]$Config,
    [int]$MaxTurns = 60,
    [string]$Harbor = $(if ($env:HARBOR) { $env:HARBOR } else { "harbor" })
)
$ErrorActionPreference = "Stop"

$cheap  = "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free"
$strong = "google/gemini-4-hydrogen"
$root   = Split-Path -Parent $PSScriptRoot
$ids    = Get-Content (Join-Path $root "heldout_ids.txt") |
    ForEach-Object { $_.Trim() } | Where-Object { $_ }

switch ($Config) {
    "A"    { $model = $strong; $off = "1" }
    "B"    { $model = $cheap;  $off = "1" }
    "Best" { $model = $cheap;  $off = "0" }
}

# The adapter lives in this repo; Harbor imports it from PYTHONPATH.
$env:PYTHONPATH = $root
$env:ROUTER_OFF = $off
$jobsDir = Join-Path $root "runs/$Config"
New-Item -ItemType Directory -Force -Path $jobsDir | Out-Null

Push-Location $root
try {
    foreach ($id in $ids) {
        $task = "swe-rebench/$id"
        "=== config=$Config id=$id start=$([DateTime]::UtcNow.ToString('HH:mm:ss')) ==="
        & $Harbor run -t $task --agent "harbor.routed_pi:RoutedPi" -m $model `
            --ak "max_turns=$MaxTurns" `
            --ae "GEMINI_API_KEY=$env:GEMINI_API_KEY" `
            --ae "OPENROUTER_API_KEY=$env:OPENROUTER_API_KEY" `
            --ae "ROUTER_OFF=$off" `
            --ae "ROUTER_ENGINE=rules" `
            -o $jobsDir -n 1
        $code = $LASTEXITCODE
        "=== config=$Config id=$id exit=$code end=$([DateTime]::UtcNow.ToString('HH:mm:ss')) ==="
        if ($code -ne 0) {
            "STOP config=$Config at id=$id (exit $code); later ids not run"
            break
        }
    }
}
finally {
    Pop-Location
}
