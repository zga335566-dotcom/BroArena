$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$out = "$PSScriptRoot\..\public\assets\dungeon"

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

function Paint-Noise($bmp, [int]$salt, [int]$r0, [int]$g0, [int]$b0, [int]$span) {
  for ($y = 0; $y -lt $bmp.Height; $y++) {
    for ($x = 0; $x -lt $bmp.Width; $x++) {
      $h = Hash $x $y $salt
      Set-Px $bmp $x $y ($r0 + ($h % $span)) ($g0 + (($h / 3) % $span)) ($b0 + (($h / 7) % [Math]::Max(4, [int]($span / 2))))
    }
  }
}

# Extra forest grass
for ($v = 5; $v -le 8; $v++) {
  $bmp = New-Bmp 16 16
  Paint-Noise $bmp ($v * 19) 26 74 20 22
  if ($v -eq 5) {
    Set-Px $bmp 3 4 18 58 16
    Set-Px $bmp 4 5 22 66 18
    Set-Px $bmp 12 11 20 62 17
  }
  if ($v -eq 6) {
    Set-Px $bmp 6 2 48 128 42
    Set-Px $bmp 6 3 42 118 38
    Set-Px $bmp 11 9 52 134 46
    Set-Px $bmp 11 10 44 120 40
  }
  if ($v -eq 7) {
    Set-Px $bmp 5 6 214 92 118
    Set-Px $bmp 6 6 232 118 142
    Set-Px $bmp 5 7 48 120 40
    Set-Px $bmp 12 12 236 206 78
    Set-Px $bmp 12 13 48 118 38
  }
  if ($v -eq 8) {
    Set-Px $bmp 2 8 96 74 40
    Set-Px $bmp 3 8 108 82 44
    Set-Px $bmp 9 3 88 68 36
    Set-Px $bmp 13 13 102 78 42
  }
  Save-Bmp $bmp ("forest_grass_{0}.png" -f $v)
}

# Meadow clearings
for ($v = 1; $v -le 4; $v++) {
  $bmp = New-Bmp 16 16
  Paint-Noise $bmp (40 + $v * 11) 42 108 28 20
  if ($v -eq 2) {
    Set-Px $bmp 4 5 236 214 86
    Set-Px $bmp 5 5 244 226 104
    Set-Px $bmp 4 6 56 132 42
    Set-Px $bmp 11 10 228 96 132
    Set-Px $bmp 12 10 240 120 150
  }
  if ($v -eq 3) {
    Set-Px $bmp 8 3 70 150 52
    Set-Px $bmp 8 4 62 138 46
    Set-Px $bmp 3 12 74 154 54
    Set-Px $bmp 13 8 220 188 70
  }
  if ($v -eq 4) {
    Set-Px $bmp 6 7 92 78 42
    Set-Px $bmp 7 7 104 86 46
    Set-Px $bmp 10 12 86 74 40
  }
  Save-Bmp $bmp ("forest_meadow_{0}.png" -f $v)
}

# Road variants
$roadMakers = @(
  @{ name = "forest_road_1.png"; salt = 91; r = 118; g = 86; b = 48; span = 16 },
  @{ name = "forest_road_2.png"; salt = 104; r = 112; g = 80; b = 44; span = 14 },
  @{ name = "forest_road_3.png"; salt = 117; r = 124; g = 90; b = 50; span = 15 },
  @{ name = "forest_road_4.png"; salt = 130; r = 108; g = 78; b = 42; span = 13 },
  @{ name = "forest_road_5.png"; salt = 143; r = 120; g = 88; b = 46; span = 17 }
)
foreach ($spec in $roadMakers) {
  $bmp = New-Bmp 16 16
  Paint-Noise $bmp $spec.salt $spec.r $spec.g $spec.b $spec.span
  if ($spec.name -eq "forest_road_2.png") {
    Set-Px $bmp 4 5 92 88 78
    Set-Px $bmp 5 5 108 102 90
    Set-Px $bmp 11 10 86 82 74
    Set-Px $bmp 12 11 100 96 84
  }
  if ($spec.name -eq "forest_road_3.png") {
    for ($y = 0; $y -lt 16; $y++) {
      Set-Px $bmp 5 $y 96 70 38
      Set-Px $bmp 10 $y 98 72 40
    }
  }
  if ($spec.name -eq "forest_road_4.png") {
    Set-Px $bmp 3 3 78 60 34
    Set-Px $bmp 8 9 74 56 32
    Set-Px $bmp 13 6 80 62 36
  }
  if ($spec.name -eq "forest_road_5.png") {
    Set-Px $bmp 2 12 46 108 36
    Set-Px $bmp 3 12 52 118 40
    Set-Px $bmp 13 4 42 100 34
    Set-Px $bmp 9 8 90 86 76
  }
  Save-Bmp $bmp $spec.name
}

function Paint-RoadEdge([string]$name, [string]$side) {
  $bmp = New-Bmp 16 16
  Paint-Noise $bmp 160 116 84 46 15
  for ($i = 0; $i -lt 16; $i++) {
    $h = Hash $i 1 22
    $gr = 36 + ($h % 16)
    $gg = 96 + ($h % 24)
    $gb = 28 + ($h % 10)
    if ($side -eq "n") {
      Set-Px $bmp $i 0 $gr $gg $gb
      if ($h % 2 -eq 0) { Set-Px $bmp $i 1 (40 + ($h % 10)) (88 + ($h % 16)) 26 }
    }
    if ($side -eq "s") {
      Set-Px $bmp $i 15 $gr $gg $gb
      if ($h % 2 -eq 0) { Set-Px $bmp $i 14 (40 + ($h % 10)) (88 + ($h % 16)) 26 }
    }
    if ($side -eq "w") {
      Set-Px $bmp 0 $i $gr $gg $gb
      if ($h % 2 -eq 0) { Set-Px $bmp 1 $i (40 + ($h % 10)) (88 + ($h % 16)) 26 }
    }
    if ($side -eq "e") {
      Set-Px $bmp 15 $i $gr $gg $gb
      if ($h % 2 -eq 0) { Set-Px $bmp 14 $i (40 + ($h % 10)) (88 + ($h % 16)) 26 }
    }
  }
  Save-Bmp $bmp $name
}

Paint-RoadEdge "forest_road_edge_n.png" "n"
Paint-RoadEdge "forest_road_edge_s.png" "s"
Paint-RoadEdge "forest_road_edge_w.png" "w"
Paint-RoadEdge "forest_road_edge_e.png" "e"

# Small field and roadside details
$bush = New-Bmp 16 16
for ($y = 6; $y -le 13; $y++) {
  for ($x = 3; $x -le 12; $x++) {
    $dx = ($x - 7.5) / 5.2
    $dy = ($y - 10) / 4.2
    if (($dx * $dx + $dy * $dy) -le 1) {
      $h = Hash $x $y 8
      Set-Px $bush $x $y (28 + ($h % 10)) (96 + ($h % 22)) (30 + ($h % 8))
    }
  }
}
Set-Px $bush 7 13 78 52 28
Set-Px $bush 8 13 70 46 24
Save-Bmp $bush "forest_bush.png"

$flower = New-Bmp 16 16
Set-Px $flower 7 10 48 120 40
Set-Px $flower 7 11 42 108 36
Set-Px $flower 7 12 40 96 32
Set-Px $flower 6 8 228 92 124
Set-Px $flower 7 8 242 120 148
Set-Px $flower 8 8 228 92 124
Set-Px $flower 7 7 236 206 78
Set-Px $flower 7 9 214 78 108
Save-Bmp $flower "forest_flower.png"

$rock = New-Bmp 16 16
for ($y = 9; $y -le 13; $y++) {
  for ($x = 4; $x -le 11; $x++) {
    $h = Hash $x $y 5
    Set-Px $rock $x $y (108 + ($h % 16)) (104 + ($h % 12)) (92 + ($h % 10))
  }
}
Set-Px $rock 5 9 132 128 114
Set-Px $rock 10 12 86 82 74
Save-Bmp $rock "forest_rock.png"

$mushroom = New-Bmp 16 16
Set-Px $mushroom 7 11 214 206 186
Set-Px $mushroom 8 11 198 190 170
Set-Px $mushroom 7 12 186 178 158
Set-Px $mushroom 8 12 176 168 150
for ($x = 5; $x -le 10; $x++) {
  Set-Px $mushroom $x 9 176 52 42
  Set-Px $mushroom $x 10 156 42 36
}
Set-Px $mushroom 6 8 196 64 50
Set-Px $mushroom 7 8 210 78 58
Set-Px $mushroom 8 8 196 64 50
Set-Px $mushroom 9 8 176 52 42
Set-Px $mushroom 7 9 232 214 196
Save-Bmp $mushroom "forest_mushroom.png"

Write-Output "forest variety sprites written"
