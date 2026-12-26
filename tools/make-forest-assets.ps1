$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$root = "$PSScriptRoot\.."
$out = Join-Path $root "public\assets\dungeon"
$frames = Join-Path $root "SpriteSearch\_extract\myworld\myworld-main\public\assets\vendor\0x72_dungeon\0x72_DungeonTilesetII_v1.7\frames"
New-Item -ItemType Directory -Force -Path $out | Out-Null

function New-Bmp([int]$w, [int]$h) {
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  for ($y = 0; $y -lt $h; $y++) {
    for ($x = 0; $x -lt $w; $x++) {
      $bmp.SetPixel($x, $y, [System.Drawing.Color]::FromArgb(0, 0, 0, 0))
    }
  }
  return $bmp
}

function Set-Px($bmp, [int]$x, [int]$y, [int]$r, [int]$g, [int]$b, [int]$a = 255) {
  if ($x -lt 0 -or $y -lt 0 -or $x -ge $bmp.Width -or $y -ge $bmp.Height) { return }
  $bmp.SetPixel($x, $y, [System.Drawing.Color]::FromArgb($a, $r, $g, $b))
}

function Fill-Rect($bmp, [int]$x, [int]$y, [int]$w, [int]$h, [int]$r, [int]$g, [int]$b, [int]$a = 255) {
  for ($yy = $y; $yy -lt $y + $h; $yy++) {
    for ($xx = $x; $xx -lt $x + $w; $xx++) {
      Set-Px $bmp $xx $yy $r $g $b $a
    }
  }
}

function Save-Bmp($bmp, [string]$name) {
  $path = Join-Path $out $name
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

function Hash([int]$x, [int]$y, [int]$salt) {
  $n = ($x * 374761393 + $y * 668265263 + $salt * 1274126177)
  $n = ($n -bxor ($n -shr 13)) * 1274126177
  return [Math]::Abs($n)
}

# Forest grass variants
for ($v = 1; $v -le 4; $v++) {
  $bmp = New-Bmp 16 16
  for ($y = 0; $y -lt 16; $y++) {
    for ($x = 0; $x -lt 16; $x++) {
      $h = Hash $x $y ($v * 17)
      $g = 78 + ($h % 28) + $v * 3
      $r = 28 + ($h % 14)
      $b = 22 + ($h % 10)
      Set-Px $bmp $x $y $r $g $b
    }
  }
  if ($v -eq 2) {
    Set-Px $bmp 4 6 46 110 38
    Set-Px $bmp 5 6 52 122 42
    Set-Px $bmp 11 12 40 96 34
  }
  if ($v -eq 3) {
    Set-Px $bmp 8 3 90 70 28
    Set-Px $bmp 9 3 110 82 32
    Set-Px $bmp 3 11 70 58 24
  }
  Save-Bmp $bmp ("forest_grass_{0}.png" -f $v)
}

# Dirt road
$road = New-Bmp 16 16
for ($y = 0; $y -lt 16; $y++) {
  for ($x = 0; $x -lt 16; $x++) {
    $h = Hash $x $y 91
    Set-Px $road $x $y (118 + ($h % 18)) (86 + ($h % 14)) (48 + ($h % 10))
  }
}
Save-Bmp $road "forest_road.png"

# Village packed earth
$village = New-Bmp 16 16
for ($y = 0; $y -lt 16; $y++) {
  for ($x = 0; $x -lt 16; $x++) {
    $h = Hash $x $y 44
    Set-Px $village $x $y (132 + ($h % 16)) (108 + ($h % 12)) (70 + ($h % 10))
  }
}
Save-Bmp $village "forest_village.png"

# Forest edge wall: dense dark foliage
$wall = New-Bmp 16 16
for ($y = 0; $y -lt 16; $y++) {
  for ($x = 0; $x -lt 16; $x++) {
    $h = Hash $x $y 7
    Set-Px $wall $x $y (16 + ($h % 10)) (42 + ($h % 16)) (18 + ($h % 8))
  }
}
Save-Bmp $wall "forest_wall.png"

# Oak, 16x48, collision on bottom tile
$oak = New-Bmp 16 48
# canopy
for ($y = 2; $y -le 30; $y++) {
  for ($x = 1; $x -le 14; $x++) {
    $cx = 7.5; $cy = 16
    $dx = ($x - $cx) / 7.2
    $dy = ($y - $cy) / 14.5
    if (($dx * $dx + $dy * $dy) -le 1.0) {
      $h = Hash $x $y 3
      $shade = if ($y -lt 12) { 18 } elseif ($x -lt 6) { 8 } else { 0 }
      Set-Px $oak $x $y (28 + $shade) (92 + ($h % 22) + $shade) (32 + ($h % 10))
    }
  }
}
# trunk
for ($y = 28; $y -le 46; $y++) {
  for ($x = 6; $x -le 9; $x++) {
    $tone = if ($x -eq 6) { 78 } elseif ($x -eq 9) { 62 } else { 96 }
    Set-Px $oak $x $y $tone (52 + ($y % 3)) 28
  }
}
Set-Px $oak 5 45 70 48 26
Set-Px $oak 10 45 70 48 26
Set-Px $oak 4 46 58 40 22
Set-Px $oak 11 46 58 40 22
Save-Bmp $oak "tree_oak.png"

# Pine, 16x64
$pine = New-Bmp 16 64
function Add-PineLayer($bmp, [int]$top, [int]$height, [int]$half) {
  for ($i = 0; $i -lt $height; $i++) {
    $y = $top + $i
    $span = [Math]::Max(1, [int](($i + 1) * $half / $height))
    for ($x = 8 - $span; $x -le 7 + $span; $x++) {
      $h = Hash $x $y 11
      $edge = if ($x -le 8 - $span + 1 -or $x -ge 6 + $span) { -10 } else { 0 }
      Set-Px $bmp $x $y (18 + $edge) (78 + ($h % 20) + $edge) (36 + ($h % 8))
    }
  }
}
Add-PineLayer $pine 2 14 4
Add-PineLayer $pine 12 16 6
Add-PineLayer $pine 24 18 7
Add-PineLayer $pine 38 16 7
for ($y = 52; $y -le 62; $y++) {
  for ($x = 6; $x -le 9; $x++) {
    Set-Px $pine $x $y 86 58 32
  }
}
Save-Bmp $pine "tree_pine.png"

# Round broadleaf, 32x48
$round = New-Bmp 32 48
for ($y = 1; $y -le 32; $y++) {
  for ($x = 1; $x -le 30; $x++) {
    $dx = ($x - 15.5) / 14.2
    $dy = ($y - 16.5) / 15.2
    if (($dx * $dx + $dy * $dy) -le 1.0) {
      $h = Hash $x $y 19
      $light = if ($x -lt 12 -and $y -lt 14) { 16 } else { 0 }
      Set-Px $round $x $y (34 + $light) (108 + ($h % 24) + $light) (40 + ($h % 10))
    }
  }
}
for ($y = 30; $y -le 46; $y++) {
  for ($x = 13; $x -le 18; $x++) {
    $tone = if ($x -le 14) { 74 } elseif ($x -ge 17) { 60 } else { 92 }
    Set-Px $round $x $y $tone 50 27
  }
}
Save-Bmp $round "tree_round.png"

# Village house 32x32
$house = New-Bmp 32 32
Fill-Rect $house 4 14 24 16 118 78 46
Fill-Rect $house 3 12 26 4 92 58 34
for ($y = 4; $y -le 13; $y++) {
  $span = $y - 3
  for ($x = 16 - $span; $x -le 15 + $span; $x++) {
    Set-Px $house $x $y 148 62 42
  }
}
Fill-Rect $house 13 20 6 10 72 46 28
Fill-Rect $house 7 18 5 5 168 196 210
Fill-Rect $house 20 18 5 5 168 196 210
Save-Bmp $house "village_house.png"

# Slime trail
$trail = New-Bmp 16 16
for ($y = 0; $y -lt 16; $y++) {
  for ($x = 0; $x -lt 16; $x++) {
    $dx = $x - 7.5; $dy = $y - 7.5
    $d = [Math]::Sqrt($dx * $dx + $dy * $dy)
    if ($d -le 6.4) {
      $a = if ($d -gt 5.2) { 140 } else { 210 }
      Set-Px $trail $x $y 92 210 48 $a
    }
  }
}
Set-Px $trail 6 6 180 255 90 230
Set-Px $trail 9 8 160 240 70 220
Save-Bmp $trail "slime_trail.png"

# Fireball
$fire = New-Bmp 10 10
for ($y = 0; $y -lt 10; $y++) {
  for ($x = 0; $x -lt 10; $x++) {
    $dx = $x - 4.5; $dy = $y - 4.5
    $d = [Math]::Sqrt($dx * $dx + $dy * $dy)
    if ($d -le 4.2) {
      if ($d -lt 1.8) { Set-Px $fire $x $y 255 236 140 }
      elseif ($d -lt 3.1) { Set-Px $fire $x $y 255 140 36 }
      else { Set-Px $fire $x $y 210 52 18 }
    }
  }
}
Save-Bmp $fire "fireball.png"

# Simple shaman staff
$staff = New-Bmp 8 18
for ($y = 3; $y -le 17; $y++) {
  Set-Px $staff 3 $y 118 78 42
  Set-Px $staff 4 $y 92 58 30
}
Set-Px $staff 2 2 80 210 255
Set-Px $staff 3 1 120 230 255
Set-Px $staff 4 1 120 230 255
Set-Px $staff 5 2 80 210 255
Set-Px $staff 3 2 200 245 255
Set-Px $staff 4 2 200 245 255
Set-Px $staff 3 3 70 170 230
Set-Px $staff 4 3 70 170 230
Save-Bmp $staff "weapon_staff.png"

# Orc sword
$sword = New-Bmp 8 16
for ($y = 1; $y -le 10; $y++) {
  Set-Px $sword 3 $y 210 214 220
  Set-Px $sword 4 $y 168 174 184
}
Set-Px $sword 3 0 230 234 238
Fill-Rect $sword 2 11 4 2 120 78 36
Set-Px $sword 3 13 96 64 30
Set-Px $sword 4 13 96 64 30
Set-Px $sword 3 14 80 52 24
Set-Px $sword 4 14 80 52 24
Save-Bmp $sword "weapon_orc_sword.png"

$copy = @(
  "orc_warrior_idle_anim_f0","orc_warrior_idle_anim_f1","orc_warrior_idle_anim_f2","orc_warrior_idle_anim_f3",
  "orc_warrior_run_anim_f0","orc_warrior_run_anim_f1","orc_warrior_run_anim_f2","orc_warrior_run_anim_f3",
  "orc_shaman_idle_anim_f0","orc_shaman_idle_anim_f1","orc_shaman_idle_anim_f2","orc_shaman_idle_anim_f3",
  "orc_shaman_run_anim_f0","orc_shaman_run_anim_f1","orc_shaman_run_anim_f2","orc_shaman_run_anim_f3",
  "swampy_anim_f0","swampy_anim_f1","swampy_anim_f2","swampy_anim_f3"
)
foreach ($name in $copy) {
  Copy-Item (Join-Path $frames "$name.png") (Join-Path $out "$name.png") -Force
}

Write-Output "assets ready"
