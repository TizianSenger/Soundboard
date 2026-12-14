# Draws the app icon - a dark key with glowing equalizer bars - and writes
#   desktop\icons\icon.png   (256 px, the window icon)
#   desktop\icon.ico         (16-256 px, the .exe and the setup)
# Run it again after changing the drawing; both files are part of the repository.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$desktop = Join-Path $root 'desktop'
New-Item -ItemType Directory -Force (Join-Path $desktop 'icons') | Out-Null

function New-RoundedPath([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.AddArc($x, $y, 2 * $r, 2 * $r, 180, 90)
    $path.AddArc($x + $w - 2 * $r, $y, 2 * $r, 2 * $r, 270, 90)
    $path.AddArc($x + $w - 2 * $r, $y + $h - 2 * $r, 2 * $r, 2 * $r, 0, 90)
    $path.AddArc($x, $y + $h - 2 * $r, 2 * $r, 2 * $r, 90, 90)
    $path.CloseFigure()
    return $path
}

function Draw-Icon([int]$size) {
    $bitmap = New-Object System.Drawing.Bitmap($size, $size)
    $g = [System.Drawing.Graphics]::FromImage($bitmap)
    $g.SmoothingMode = 'AntiAlias'
    $s = $size / 256.0
    # the key body
    $body = New-RoundedPath (8 * $s) (8 * $s) (240 * $s) (240 * $s) (56 * $s)
    $bodyBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush((New-Object System.Drawing.PointF(0, 0)), (New-Object System.Drawing.PointF(0, $size)),
        [System.Drawing.Color]::FromArgb(255, 44, 36, 82), [System.Drawing.Color]::FromArgb(255, 10, 11, 18))
    $g.FillPath($bodyBrush, $body)
    $g.DrawPath((New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(70, 255, 255, 255), [single](3 * $s))), $body)
    # the equalizer bars, violet to cyan, with a soft glow
    $heights = @(70, 130, 170, 110, 150)
    $barWidth = 26 * $s
    $gap = 14 * $s
    $left = ($size - (5 * $barWidth + 4 * $gap)) / 2
    for ($i = 0; $i -lt 5; $i++) {
        $h = $heights[$i] * $s
        $x = $left + $i * ($barWidth + $gap)
        $y = (128 * $s) - $h / 2
        foreach ($glow in 3, 2, 1) {
            $pad = $glow * 4 * $s
            $glowPath = New-RoundedPath ($x - $pad) ($y - $pad) ($barWidth + 2 * $pad) ($h + 2 * $pad) (($barWidth + 2 * $pad) / 2)
            $g.FillPath((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(28, 124, 92, 255))), $glowPath)
        }
        $bar = New-RoundedPath $x $y $barWidth $h ($barWidth / 2)
        $barBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush((New-Object System.Drawing.PointF(0, $y)), (New-Object System.Drawing.PointF(0, ($y + $h))),
            [System.Drawing.Color]::FromArgb(255, 0, 209, 255), [System.Drawing.Color]::FromArgb(255, 124, 92, 255))
        $g.FillPath($barBrush, $bar)
    }
    $g.Dispose()
    return $bitmap
}

$png = Join-Path $desktop 'icons\icon.png'
$big = Draw-Icon 256
$big.Save($png, [System.Drawing.Imaging.ImageFormat]::Png)
$big.Dispose()

# An .ico holding PNG images of each size (Windows Vista and later read these).
$sizes = @(16, 24, 32, 48, 64, 128, 256)
$images = foreach ($size in $sizes) {
    $bitmap = Draw-Icon $size
    $stream = New-Object System.IO.MemoryStream
    $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
    $bitmap.Dispose()
    , $stream.ToArray()
}
$out = New-Object System.IO.MemoryStream
$writer = New-Object System.IO.BinaryWriter($out)
$writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
    $dimension = if ($sizes[$i] -ge 256) { 0 } else { $sizes[$i] }
    $writer.Write([byte]$dimension); $writer.Write([byte]$dimension); $writer.Write([byte]0); $writer.Write([byte]0)
    $writer.Write([uint16]1); $writer.Write([uint16]32)
    $writer.Write([uint32]$images[$i].Length); $writer.Write([uint32]$offset)
    $offset += $images[$i].Length
}
foreach ($image in $images) { $writer.Write($image) }
$writer.Flush()
[IO.File]::WriteAllBytes((Join-Path $desktop 'icon.ico'), $out.ToArray())
Write-Output "Icon written: $png and desktop\icon.ico"
