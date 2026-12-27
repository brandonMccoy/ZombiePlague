param($out)
Add-Type -AssemblyName System.Speech
$lines = [ordered]@{
 welcome='<prosody rate="-18%" pitch="+6%">Welcome! <break time="250ms"/> One and all! <break time="350ms"/> To the <emphasis level="strong">happiest</emphasis> night, <break time="150ms"/> of your life!</prosody>'
 midway='<prosody rate="-15%" pitch="+4%">Step right up! <break time="250ms"/> Everybody wins! <break time="500ms"/></prosody><prosody rate="-30%" pitch="-4%">Everybody stays.</prosody>'
 carousel='<prosody rate="-18%" pitch="+3%">Please remain seated, until the ride comes to a complete stop. <break time="600ms"/></prosody><prosody rate="-32%" pitch="-6%">It never has.</prosody>'
 mirrors='<prosody rate="-22%" pitch="+1%">Take a good look at yourself. <break time="500ms"/></prosody><prosody rate="-32%" pitch="-6%">One of you, is about to leave.</prosody>'
 coaster='<prosody rate="-20%" pitch="+1%">Keep your arms, and legs! <break time="500ms"/></prosody><prosody rate="-30%" pitch="-5%">You are going to need them.</prosody>'
 haunted='<prosody rate="-34%" pitch="-6%">You are still here. <break time="700ms"/> How, wonderful.</prosody>'
 leaving='<prosody rate="-24%" pitch="-2%">Leaving so soon? <break time="450ms"/> The big wheel, would like a word.</prosody>'
 bigtop='<prosody rate="-36%" pitch="-8%">He has kept a seat for you. <break time="600ms"/> Front row.</prosody>'
}
foreach ($k in $lines.Keys) {
 $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
 $s.SelectVoice('Microsoft David Desktop'); $s.SetOutputToWaveFile((Join-Path $out "$k.wav"))
 $s.SpeakSsml('<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">' + $lines[$k] + '</speak>'); $s.Dispose()
}
