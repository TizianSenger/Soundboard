# Fills library\ with the sounds made on this PC - no downloads, nothing of others:
#   library\Effects\      synthesized effects (Java: com.soundboard.audio.DemoSounds)
#   library\Voice Lines\  spoken phrases (the Windows voices: German "Hedda", English "Zira" if installed)
# and writes their names, emojis, colors and tags into library\library.json. Files already in library\ and their
# entries stay as they are - run it again any time (generate-library.bat).
#
# Your own sounds (downloads etc.) don't need this script: put them into library\<Category>\ and they are part of the
# next release (release.bat). See docs\library.md.
param(
    [switch]$SkipEffects,
    [switch]$SkipSpeech
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$library = Join-Path $root 'library'
$manifestFile = Join-Path $library 'library.json'
New-Item -ItemType Directory -Force $library | Out-Null

# ---- 1. effects, from the backend's generator ----
if (-not $SkipEffects) {
    Write-Output 'Building the backend (mvn package) for the effect generator...'
    Push-Location $root
    try {
        & mvn -q -DskipTests package
        if ($LASTEXITCODE -ne 0) { throw 'mvn package failed - see the output above.' }
    } finally {
        Pop-Location
    }
    [xml]$pom = Get-Content (Join-Path $root 'pom.xml')
    $jar = Join-Path $root "target\soundboard-backend-$($pom.project.version).jar"
    # Spring Boot's launcher runs another main class of the jar, with the jar's dependencies.
    & java "-Dloader.main=com.soundboard.audio.LibraryGenerator" -cp $jar org.springframework.boot.loader.launch.PropertiesLauncher $library
    if ($LASTEXITCODE -ne 0) { throw 'The effect generator failed.' }
}

# ---- 2. spoken phrases, with the Windows voices ----
if (-not $SkipSpeech) {
    Add-Type -AssemblyName System.Speech
    $voices = @{}
    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    foreach ($voice in $synth.GetInstalledVoices()) {
        $culture = $voice.VoiceInfo.Culture.TwoLetterISOLanguageName
        if (-not $voices.ContainsKey($culture)) { $voices[$culture] = $voice.VoiceInfo.Name }
    }
    # file, language, text, rate (-10..10), key name, emoji, color, tags
    $phrases = @(
        @('bruh', 'en', 'Bruh.', -3, 'Bruh', '😐', '#d4a373', 'meme,reaction'),
        @('sheesh', 'en', 'Sheeeeesh!', -2, 'Sheesh', '🥶', '#ff9f43', 'meme,hype'),
        @('emotional-damage', 'en', 'Emotional damage!', 0, 'Emotional Damage', '💔', '#ff3d6e', 'meme,roast'),
        @('lets-go', 'en', "Let's go!", 1, "Let's Go", '🚀', '#2ee6a6', 'hype'),
        @('skill-issue', 'en', 'Skill issue.', -1, 'Skill Issue', '🎮', '#c86bfa', 'gaming,roast'),
        @('gg-easy', 'en', 'G G, easy.', -1, 'GG Easy', '🏁', '#ffcf5c', 'gaming'),
        @('nice', 'en', 'Nice.', -2, 'Nice', '👌', '#2ee6a6', 'reaction'),
        @('sus', 'en', 'That is kinda sus.', -1, 'Sus', '🤨', '#ff6b4a', 'meme,reaction'),
        @('oh-nein', 'de', 'Oh nein. Oh nein, nein, nein, nein, nein.', 1, 'Oh nein', '😬', '#ff3d6e', 'meme,fail'),
        @('laeuft-bei-dir', 'de', 'Läuft bei dir.', 0, 'Läuft bei dir', '😎', '#2ee6a6', 'jugendwort,reaction'),
        @('digga-was', 'de', 'Digga, was?', 0, 'Digga, was?', '😳', '#ffcf5c', 'reaction'),
        @('ehrenmann', 'de', 'Ehrenmann!', -1, 'Ehrenmann', '🫡', '#9b5de5', 'jugendwort'),
        @('ich-bin-raus', 'de', 'Okay. Ich bin raus.', 0, 'Ich bin raus', '🚪', '#a8a29e', 'reaction'),
        @('was-ist-hier-los', 'de', 'Was ist denn hier los?', 0, 'Was ist hier los', '🤯', '#e84a8a', 'reaction'),
        @('mega', 'de', 'Das ist ja mal mega!', 1, 'Mega', '🤩', '#f9f871', 'hype'),
        @('kein-plan', 'de', 'Ich hab absolut keinen Plan.', 0, 'Kein Plan', '🤷', '#d4a373', 'reaction')
    )
    $folder = Join-Path $library 'Voice Lines'
    New-Item -ItemType Directory -Force $folder | Out-Null
    $manifest = if (Test-Path $manifestFile) { Get-Content $manifestFile -Raw -Encoding UTF8 | ConvertFrom-Json } else { [pscustomobject]@{ sounds = [pscustomobject]@{} } }
    $made = 0
    foreach ($p in $phrases) {
        $voice = $voices[$p[1]]
        if (-not $voice) { Write-Output "No $($p[1]) voice installed - skipping '$($p[2])'"; continue }
        $file = Join-Path $folder "$($p[0]).wav"
        $synth.SelectVoice($voice)
        $synth.Rate = $p[3]
        $synth.SetOutputToWaveFile($file, (New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(44100, 'Sixteen', 'Mono')))
        $synth.Speak($p[2])
        $synth.SetOutputToNull()
        $entry = [pscustomobject]@{ name = $p[4]; icon = $p[5]; color = $p[6]; tags = @($p[7] -split ',') }
        $manifest.sounds | Add-Member -NotePropertyName "Voice Lines/$($p[0]).wav" -NotePropertyValue $entry -Force
        $made++
    }
    $synth.Dispose()
    # UTF-8 without BOM: the backend reads it with Jackson.
    [IO.File]::WriteAllText($manifestFile, ($manifest | ConvertTo-Json -Depth 5), (New-Object Text.UTF8Encoding($false)))
    Write-Output "$made phrases written to $folder"
}
