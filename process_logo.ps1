Add-Type -AssemblyName System.Drawing
$imgPath = "$PSScriptRoot\public\logo.png"
$outPath = "$PSScriptRoot\public\logo_transparent.png"
$outWhitePath = "$PSScriptRoot\public\logo_transparent_white.png"

$bmp = [System.Drawing.Bitmap]::FromFile($imgPath)
$bmpTransparent = new-object System.Drawing.Bitmap($bmp.Width, $bmp.Height)
$bmpWhite = new-object System.Drawing.Bitmap($bmp.Width, $bmp.Height)

for ($y = 0; $y -lt $bmp.Height; $y++) {
    for ($x = 0; $x -lt $bmp.Width; $x++) {
        $pixel = $bmp.GetPixel($x, $y)
        
        # If white or close to white, make transparent
        if ($pixel.R -gt 230 -and $pixel.G -gt 230 -and $pixel.B -gt 230) {
            $transparent = [System.Drawing.Color]::FromArgb(0, 255, 255, 255)
            $bmpTransparent.SetPixel($x, $y, $transparent)
            $bmpWhite.SetPixel($x, $y, $transparent)
        } else {
            $bmpTransparent.SetPixel($x, $y, $pixel)
            
            # For white version, if it's dark text, make it white
            $brightness = ($pixel.R + $pixel.G + $pixel.B) / 3
            if ($brightness -lt 100) {
                $white = [System.Drawing.Color]::FromArgb($pixel.A, 255, 255, 255)
                $bmpWhite.SetPixel($x, $y, $white)
            } else {
                $bmpWhite.SetPixel($x, $y, $pixel)
            }
        }
    }
}

$bmpTransparent.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
$bmpWhite.Save($outWhitePath, [System.Drawing.Imaging.ImageFormat]::Png)

$bmp.Dispose()
$bmpTransparent.Dispose()
$bmpWhite.Dispose()

Write-Host "Logos processed successfully using PowerShell!"
