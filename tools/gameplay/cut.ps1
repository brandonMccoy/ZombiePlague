# Puts the filmed seconds in order as edit.json says, fades in and out, and adds the credits for the movement data.
#   powershell -File tools/gameplay/cut.ps1 <out folder> <folder with frames> [more folders]
$out,$from=$args; $edit=Get-Content "$PSScriptRoot/edit.json" -Raw | ConvertFrom-Json
Add-Type -AssemblyName System.Drawing
if(Test-Path $out){Remove-Item "$out/*.jpg"}else{New-Item -ItemType Directory $out | Out-Null}
$list=@(); foreach($c in $edit.clips){for($f=[math]::Round($c[0]*60);$f -lt [math]::Round($c[1]*60);$f++){$name='{0:00000}.jpg' -f $f;$file=$from|ForEach-Object{"$_/$name"}|Where-Object{Test-Path $_}|Select-Object -First 1;if(!$file){throw "Not filmed: $name"};$list+=$file}}
$n=$list.Count; $jpg=[Drawing.Imaging.ImageCodecInfo]::GetImageEncoders()|Where-Object MimeType -eq 'image/jpeg'
$q=New-Object Drawing.Imaging.EncoderParameters 1; $q.Param[0]=New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality),([long]96)
$font=New-Object Drawing.Font 'Segoe UI',16,([Drawing.FontStyle]::Regular),([Drawing.GraphicsUnit]::Pixel); $mid=New-Object Drawing.StringFormat; $mid.Alignment='Center'
$words="Movement adapted from 100STYLE by Ian Mason, Sebastian Starke and Taku Komura, CC BY 4.0 (creativecommons.org/licenses/by/4.0), changed,`nand from the CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu), created with funding from NSF EIA-0196217"
for($i=0;$i -lt $n;$i++){
  $t=$i/60; $to='{0}/{1:0000}.jpg' -f $out,$i
  $black=[math]::Max(0,[math]::Max(1-$t/0.2,1-($n-1-$i)/60/0.5)); $a=[math]::Min(1,[math]::Max(0,($t-$edit.credit)/0.3))
  if($black -le 0 -and $a -le 0){Copy-Item $list[$i] $to;continue}
  $p=[Drawing.Image]::FromFile($list[$i]); $b=New-Object Drawing.Bitmap $p; $p.Dispose(); $g=[Drawing.Graphics]::FromImage($b); $g.TextRenderingHint='AntiAlias'
  if($a -gt 0){$g.FillRectangle((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb([int](150*$a),0,0,0))),350,976,1190,62);$g.DrawString($words,$font,(New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb([int](235*$a),240,232,216))),(New-Object Drawing.RectangleF 350,981,1190,56),$mid)}
  if($black -gt 0){$g.FillRectangle((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb([int](255*[math]::Min(1,$black)),0,0,0))),0,0,1920,1080)}
  $b.Save($to,$jpg,$q); $g.Dispose(); $b.Dispose()
}
"$n frames, $($n/60) s"
