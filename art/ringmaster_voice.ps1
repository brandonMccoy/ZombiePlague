param($out)
# The lines of the Ringmaster and of the small face under his hat, read by Windows' own speech. art/ringmaster_sounds.py makes the voices out of them.
Add-Type -AssemblyName System.Speech
$lines = [ordered]@{
 opening='<prosody rate="-14%" pitch="-4%">Welcome! <break time="120ms"/> To your <emphasis level="strong">last</emphasis> show!</prosody>'
 watch='<prosody rate="-12%">Watch closely.</prosody>'
 still='<prosody rate="-12%">Hold still.</prosody>'
 blink='<prosody rate="-8%">Do not blink.</prosody>'
 again='<prosody rate="-12%">Again.</prosody>'
 closer='<prosody rate="-16%">Closer.</prosody>'
 bow='<prosody rate="-10%">Take a bow.</prosody>'
 thanks='<prosody rate="-24%" pitch="-2%">Thank you.</prosody>'
 night='<prosody rate="-20%" pitch="-2%">Good night.</prosody>'
}
foreach ($k in $lines.Keys) {
 $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
 $s.SelectVoice('Microsoft David Desktop'); $s.SetOutputToWaveFile((Join-Path $out "$k.wav"))
 $s.SpeakSsml('<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">' + $lines[$k] + '</speak>'); $s.Dispose()
}
