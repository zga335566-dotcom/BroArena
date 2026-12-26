$ErrorActionPreference = "Stop"

$width = 640
$height = 400
$tiles = New-Object 'string[]' $height
$rows = New-Object 'char[][]' $height
for ($y = 0; $y -lt $height; $y++) {
  $row = New-Object 'char[]' $width
  for ($x = 0; $x -lt $width; $x++) {
    if ($x -eq 0 -or $y -eq 0 -or $x -eq $width - 1 -or $y -eq $height - 1) { $row[$x] = '#' }
    else { $row[$x] = ',' }
  }
  $rows[$y] = $row
}

function Set-Tile([int]$x, [int]$y, [char]$ch) {
  if ($x -le 0 -or $y -le 0 -or $x -ge $width - 1 -or $y -ge $height - 1) { return }
  $rows[$y][$x] = $ch
}

function Fill-Rect([int]$x0, [int]$y0, [int]$x1, [int]$y1, [char]$ch) {
  for ($y = $y0; $y -le $y1; $y++) {
    for ($x = $x0; $x -le $x1; $x++) { Set-Tile $x $y $ch }
  }
}

function Paint-RoadH([int]$x0, [int]$x1, [int]$y, [int]$half) {
  if ($x0 -gt $x1) { $tmp = $x0; $x0 = $x1; $x1 = $tmp }
  for ($x = $x0; $x -le $x1; $x++) {
    for ($dy = -$half; $dy -le $half; $dy++) { Set-Tile $x ($y + $dy) '=' }
  }
}

function Paint-RoadV([int]$y0, [int]$y1, [int]$x, [int]$half) {
  if ($y0 -gt $y1) { $tmp = $y0; $y0 = $y1; $y1 = $tmp }
  for ($y = $y0; $y -le $y1; $y++) {
    for ($dx = -$half; $dx -le $half; $dx++) { Set-Tile ($x + $dx) $y '=' }
  }
}

# Village on the left
Fill-Rect 10 158 86 242 'v'

# Main east-west road from entrance to village, 6 tiles wide
Paint-RoadH 78 628 200 3

# Wide north-south fork through the forest
Paint-RoadV 18 382 320 3
Paint-RoadV 18 382 168 2
Paint-RoadV 18 382 472 2

# Extra east-west roads so paths run along the whole forest
Paint-RoadH 18 622 80 2
Paint-RoadH 18 622 320 2
Paint-RoadH 86 622 128 2
Paint-RoadH 86 622 272 2

# Keep village connected after crossing roads
Fill-Rect 10 158 86 242 'v'
Paint-RoadH 78 96 200 3

function Is-RoadNear([int]$x, [int]$y, [int]$radius) {
  for ($yy = $y - $radius; $yy -le $y + $radius; $yy++) {
    for ($xx = $x - $radius; $xx -le $x + $radius; $xx++) {
      if ($xx -lt 0 -or $yy -lt 0 -or $xx -ge $width -or $yy -ge $height) { continue }
      if ($rows[$yy][$xx] -eq '=') { return $true }
    }
  }
  return $false
}

function In-Village([int]$x, [int]$y) {
  return $x -ge 8 -and $x -le 90 -and $y -ge 154 -and $y -le 246
}

$objects = New-Object System.Collections.Generic.List[string]
$objects.Add('    { "id": "player-1", "type": "player", "x": 618, "y": 200 }')
$objects.Add('    { "id": "door-hall", "type": "door", "x": 626, "y": 200 }')
$objects.Add('    { "id": "house-1", "type": "house", "x": 24, "y": 176 }')
$objects.Add('    { "id": "house-2", "type": "house", "x": 48, "y": 174 }')
$objects.Add('    { "id": "house-3", "type": "house", "x": 70, "y": 178 }')
$objects.Add('    { "id": "house-4", "type": "house", "x": 28, "y": 214 }')
$objects.Add('    { "id": "house-5", "type": "house", "x": 54, "y": 218 }')
$objects.Add('    { "id": "house-6", "type": "house", "x": 72, "y": 212 }')
$objects.Add('    { "id": "crate-1", "type": "crate", "x": 40, "y": 196 }')
$objects.Add('    { "id": "crate-2", "type": "crate", "x": 62, "y": 198 }')

$spawnPoints = New-Object System.Collections.Generic.List[object]
function Try-Spawn([int]$x, [int]$y) {
  if (In-Village $x $y) { return }
  if (Is-RoadNear $x $y 10) { return }
  if ($rows[$y][$x] -eq '#') { return }
  foreach ($point in $spawnPoints) {
    $dx = [Math]::Abs($point.x - $x)
    $dy = [Math]::Abs($point.y - $y)
    if ($dx -lt 50 -and $dy -lt 50 -and [Math]::Sqrt(($point.x - $x) * ($point.x - $x) + ($point.y - $y) * ($point.y - $y)) -lt 50) { return }
  }
  $spawnPoints.Add(@{ x = $x; y = $y })
}
for ($y = 24; $y -le 376; $y += 50) {
  for ($x = 24; $x -le 616; $x += 50) { Try-Spawn $x $y }
}
for ($y = 49; $y -le 351; $y += 50) {
  for ($x = 49; $x -le 591; $x += 50) { Try-Spawn $x $y }
}
$spawn = 1
foreach ($point in $spawnPoints) {
  $objects.Add(('    {{ "id": "spawn-{0}", "type": "spawn", "x": {1}, "y": {2} }}' -f $spawn, $point.x, $point.y))
  $spawn++
}

for ($y = 0; $y -lt $height; $y++) {
  $tiles[$y] = -join $rows[$y]
}

$tileJson = ($tiles | ForEach-Object { '    "' + $_ + '"' }) -join ",`n"
$objectJson = $objects -join ",`n"
$json = @"
{
  "id": "dense-forest",
  "name": "Густой лес",
  "width": $width,
  "height": $height,
  "tiles": [
$tileJson
  ],
  "objects": [
$objectJson
  ]
}
"@

$path = "$PSScriptRoot\..\public\maps\dense-forest.json"
[System.IO.File]::WriteAllText($path, $json, (New-Object System.Text.UTF8Encoding $false))
Write-Output ("wrote {0} spawns {1} bytes {2}" -f $path, ($spawn - 1), (Get-Item $path).Length)
