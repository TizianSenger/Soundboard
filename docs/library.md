# Sound-Bibliothek

Die Bibliothek besteht aus zwei Teilen, die in der App als eine Liste erscheinen:

| | Mitgeliefert | Eigene |
|---|---|---|
| Wo | `library/` im Repository → `resources\library` im Installer | `%APPDATA%\Soundboard\library` |
| Wer fügt hinzu | du, vor einem Release | jeder Benutzer in der App |
| Ändern | nur Favorit | umbenennen, Kategorie, Tags, Favorit, löschen |
| Lebensdauer | pro Version | dauerhaft, pro Windows-Benutzer, übersteht Updates |

## Eigene Sounds in den Installer packen

1. Dateien in `library/<Kategorie>/` legen, z. B. `library/Memes/vine-boom.mp3`.
   Der erste Ordner ist die Kategorie; Dateien direkt in `library/` landen in „General“. (Imports in der App landen
   standardmäßig in „My Sounds“.)
2. Optional in `library/library.json` einen schöneren Namen, ein Emoji, eine Farbe und Tags eintragen:

   ```json
   {
     "sounds": {
       "Memes/vine-boom.mp3": { "name": "Vine Boom", "icon": "💥", "color": "#ff6b4a", "tags": ["meme", "boom"] }
     }
   }
   ```

   Ohne Eintrag heißt der Sound wie die Datei.
3. `release.bat` – der neue Installer enthält die Sounds.

Unterstützte Formate: MP3, WAV, OGG, FLAC, M4A, AAC, Opus, WebM.

> Achte darauf, dass du die Dateien weitergeben darfst – sie stecken in jedem Installer.

## Die mitgelieferten Sounds neu erzeugen

`generate-library.bat` schreibt

- `library/Effects/*.wav` – synthetisiert in Java (`src/main/java/com/soundboard/audio/DemoSounds.java`): Air Horn,
  Boom, Ba Dum Tss, Sad Trombone, Victory, Dun Dun Dunnn, Bonk, Record Scratch, Crickets, Drumroll, Ding, Error, Laser,
  Whoosh, Bass Drop, Coin, Pop
- `library/Voice Lines/*.wav` – mit den Windows-Stimmen gesprochen (Deutsch „Hedda“, Englisch „Zira“): Bruh, Sheesh,
  Emotional Damage, Let's Go, Skill Issue, GG Easy, Oh nein, Läuft bei dir, Digga was, Ehrenmann, …

und trägt sie in `library.json` ein. Andere Einträge und Dateien bleiben unberührt. Optionen:
`generate-library.bat -SkipEffects` bzw. `-SkipSpeech`.

Einen neuen synthetisierten Effekt hinzufügen: in `DemoSounds.all()` eine Zeile, eine Methode, die die Samples
erzeugt – `DemoSoundsTest` prüft automatisch, dass er gültig und laut genug ist.

## IDs und Tasten

Tasten merken sich die ID ihres Sounds. Mitgelieferte Sounds haben die ID `b-` + Hash ihres Pfads in `library/` – wer
eine Datei umbenennt oder verschiebt, nimmt sie den Tasten weg, die sie benutzen. Eigene Sounds haben eine UUID.
