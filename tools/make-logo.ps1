# Draws the Intern logo (an ID badge on a dark rounded tile) and writes logo.png + app.ico.
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot -Parent

function New-Logo([int]$size) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'; $g.PixelOffsetMode = 'HighQuality'; $g.Clear([System.Drawing.Color]::Transparent)
    $s = $size / 256.0
    function RoundRect($x, $y, $w, $h, $r) {
        $p = New-Object System.Drawing.Drawing2D.GraphicsPath
        $p.AddArc($x, $y, 2*$r, 2*$r, 180, 90); $p.AddArc($x+$w-2*$r, $y, 2*$r, 2*$r, 270, 90)
        $p.AddArc($x+$w-2*$r, $y+$h-2*$r, 2*$r, 2*$r, 0, 90); $p.AddArc($x, $y+$h-2*$r, 2*$r, 2*$r, 90, 90); $p.CloseFigure(); $p
    }
    # tile
    $tile = RoundRect (8*$s) (8*$s) (240*$s) (240*$s) (56*$s)
    $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush ([System.Drawing.PointF]::new(0,0)), ([System.Drawing.PointF]::new(0,$size)), ([System.Drawing.Color]::FromArgb(255,44,44,41)), ([System.Drawing.Color]::FromArgb(255,26,26,24))
    $g.FillPath($bg, $tile)
    $teal = [System.Drawing.Color]::FromArgb(255,92,191,165)
    $cream = [System.Drawing.Color]::FromArgb(255,236,235,231)
    # lanyard strap + clip
    $pen = New-Object System.Drawing.Pen $teal, ([float](10*$s)); $pen.StartCap = 'Round'; $pen.EndCap = 'Round'
    $g.DrawLine($pen, [float](128*$s), [float](40*$s), [float](128*$s), [float](70*$s))
    $clip = RoundRect (106*$s) (62*$s) (44*$s) (22*$s) (8*$s); $g.FillPath((New-Object System.Drawing.SolidBrush $teal), $clip)
    # badge card
    $card = RoundRect (66*$s) (76*$s) (124*$s) (148*$s) (22*$s)
    $g.FillPath((New-Object System.Drawing.SolidBrush $cream), $card)
    # slot
    $slot = RoundRect (110*$s) (90*$s) (36*$s) (9*$s) (4.5*$s); $g.FillPath((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255,200,197,190))), $slot)
    # person (head + shoulders) in teal
    $tb = New-Object System.Drawing.SolidBrush $teal
    $g.FillEllipse($tb, [float](106*$s), [float](112*$s), [float](44*$s), [float](44*$s))
    $sh = New-Object System.Drawing.Drawing2D.GraphicsPath
    $sh.AddArc([float](92*$s), [float](160*$s), [float](72*$s), [float](56*$s), 180, 180); $sh.CloseFigure()
    $g.FillPath($tb, $sh)
    # name line
    if ($size -ge 48) {
        $lp = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255,160,157,150)), ([float](7*$s)); $lp.StartCap='Round'; $lp.EndCap='Round'
        $g.DrawLine($lp, [float](100*$s), [float](204*$s), [float](156*$s), [float](204*$s))
    }
    $g.Dispose(); $bmp
}

$big = New-Logo 512; $big.Save("$root\logo.png", [System.Drawing.Imaging.ImageFormat]::Png)
# ICO with PNG-compressed entries
$sizes = 16, 24, 32, 48, 64, 128, 256
$pngs = foreach ($sz in $sizes) { $b = New-Logo $sz; $ms = New-Object System.IO.MemoryStream; $b.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); ,$ms.ToArray() }
$out = New-Object System.IO.MemoryStream; $w = New-Object System.IO.BinaryWriter $out
$w.Write([UInt16]0); $w.Write([UInt16]1); $w.Write([UInt16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
    $sz = $sizes[$i]; $len = $pngs[$i].Length
    $w.Write([byte]($(if ($sz -ge 256) { 0 } else { $sz }))); $w.Write([byte]($(if ($sz -ge 256) { 0 } else { $sz })))
    $w.Write([byte]0); $w.Write([byte]0); $w.Write([UInt16]1); $w.Write([UInt16]32); $w.Write([UInt32]$len); $w.Write([UInt32]$offset)
    $offset += $len
}
foreach ($p in $pngs) { $w.Write($p) }
[System.IO.File]::WriteAllBytes("$root\app.ico", $out.ToArray())
"logo.png and app.ico written"
