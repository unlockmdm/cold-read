# Cold Read: generates the fortune teller's 18 voice lines with ElevenLabs.
# Run it by double-clicking "Make Cold Read voice.bat" (keep both files in the same folder).
# It asks for your ElevenLabs API key, which is only sent to api.elevenlabs.io and is never saved.

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$VoiceId = 'KCExatSD9BiwkOnmmO8m'
$ModelId = 'eleven_multilingual_v2'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$OutDir = Join-Path $Here 'cold-read-voice'
$ZipPath = Join-Path $Here 'cold-read-voice.zip'

$Lines = @(
  @('consent_intro', 'Welcome. I''m glad you came. We''ll go through a few questions, then you''ll pull three cards and I''ll tell you what they mean. While we talk, I''ll be watching through your camera and listening through your microphone, just to notice how you move and speak. Nothing is recorded, and it''s gone the moment we finish. Do I have your permission?')
  @('name_intro', 'Let''s get to know you, shall we? What''s your name?')
  @('q1', 'You are catching up with a close friend. What do you notice?')
  @('q2', 'You are going out for lunch. What will you wear?')
  @('q3', 'You tell your close friend exciting news. What happens?')
  @('q4', 'You tell a funny story at a social event. How does it go?')
  @('q5', 'You spent hours at the bar. What is next?')
  @('q6', 'Your friends can''t decide on where to eat. What do you do?')
  @('q7', 'You are picking a gift for a loved one. What is important?')
  @('q8', 'You have a trip coming up. What do you do?')
  @('draw_instruction', 'Draw a card from the deck and lay it face up under the camera.')
  @('thanks_1', 'Thank you for sharing with me. I can see you clearly now.')
  @('thanks_2', 'Now, see what I see.')
  @('reveal_wildcard', 'The stars are telling me you are The Wild Card.')
  @('reveal_wandering', 'The stars are telling me you are The Wandering Mind.')
  @('reveal_curious', 'The stars are telling me you are The Curious Soul.')
  @('reveal_planner', 'The stars are telling me you are The Game Planner.')
  @('reveal_comfort', 'The stars are telling me you are The Comfort Person.')
)

Write-Host ''
Write-Host 'Cold Read voice generator' -ForegroundColor Yellow
Write-Host 'Paste your ElevenLabs API key and press Enter (it will not be shown):'
$secure = Read-Host -AsSecureString
$key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
if ([string]::IsNullOrWhiteSpace($key)) { Write-Host 'No key entered.' -ForegroundColor Red; exit 1 }
$key = $key.Trim()

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$uri = "https://api.elevenlabs.io/v1/text-to-speech/$VoiceId/with-timestamps?output_format=mp3_44100_128"
$i = 0
foreach ($line in $Lines) {
  $i++
  $id = $line[0]; $text = $line[1]
  $mp3 = Join-Path $OutDir "$id.mp3"; $jsonPath = Join-Path $OutDir "$id.json"
  if ((Test-Path $mp3) -and (Test-Path $jsonPath)) { Write-Host "[$i/$($Lines.Count)] $id already done"; continue }
  $body = @{
    text = $text; model_id = $ModelId
    voice_settings = @{ stability = 0.5; similarity_boost = 0.8; style = 0.3; use_speaker_boost = $true }
  } | ConvertTo-Json -Depth 5
  $bytes = [Text.Encoding]::UTF8.GetBytes($body)
  $res = $null
  for ($try = 1; $try -le 3; $try++) {
    try {
      $res = Invoke-RestMethod -Uri $uri -Method Post -Headers @{ 'xi-api-key' = $key; 'Accept' = 'application/json' } -ContentType 'application/json' -Body $bytes -TimeoutSec 120
      break
    } catch {
      $code = $null; try { $code = [int]$_.Exception.Response.StatusCode } catch {}
      if ($code -eq 401 -or $code -eq 403) { Write-Host "ElevenLabs refused the key ($code). Check it and run again." -ForegroundColor Red; exit 1 }
      if ($try -eq 3) { Write-Host "$id failed: $($_.Exception.Message)" -ForegroundColor Red; exit 1 }
      Start-Sleep -Seconds 3
    }
  }
  [IO.File]::WriteAllBytes($mp3, [Convert]::FromBase64String($res.audio_base64))
  $a = $res.alignment; if (-not $a) { $a = $res.normalized_alignment }
  $words = New-Object System.Collections.ArrayList
  $cur = ''; $cs = $null; $ce = $null
  if ($a) {
    for ($k = 0; $k -lt $a.characters.Count; $k++) {
      $ch = [string]$a.characters[$k]
      if ($ch -match '^\s$') {
        if ($cur) { [void]$words.Add([ordered]@{ word = $cur; start = [math]::Round($cs,3); end = [math]::Round($ce,3) }) }
        $cur = ''; $cs = $null; continue
      }
      if ($cs -eq $null) { $cs = [double]$a.character_start_times_seconds[$k] }
      $cur += $ch; $ce = [double]$a.character_end_times_seconds[$k]
    }
    if ($cur) { [void]$words.Add([ordered]@{ word = $cur; start = [math]::Round($cs,3); end = [math]::Round($ce,3) }) }
  }
  $out = [ordered]@{ id = $id; text = $text; words = $words } | ConvertTo-Json -Depth 5
  [IO.File]::WriteAllText($jsonPath, $out, (New-Object Text.UTF8Encoding($false)))
  Write-Host "[$i/$($Lines.Count)] $id saved" -ForegroundColor Green
}

if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
Compress-Archive -Path (Join-Path $OutDir '*') -DestinationPath $ZipPath
Write-Host ''
Write-Host "Done. Upload this file into the chat:" -ForegroundColor Yellow
Write-Host $ZipPath
Start-Process explorer.exe "/select,`"$ZipPath`""
