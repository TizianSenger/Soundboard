# Sound-Bibliothek

Die Bibliothek besteht aus zwei Teilen, die in der App als eine Liste erscheinen:

| | Mitgeliefert | Eigene |
|---|---|---|
| Wo | `library/` im Repository → `resources\library` im Installer | `%APPDATA%\Soundboard\library` |
| Wer fügt hinzu | du, vor einem Release | jeder Benutzer in der App (Datei, Drag & Drop oder Link) |
| Ändern | nur Favorit | umbenennen, Kategorie, Tags, Favorit, löschen |
| Lebensdauer | pro Version | dauerhaft, pro Windows-Benutzer, übersteht Updates |

## Die mitgelieferten Sounds

Echte Aufnahmen von [Wikimedia Commons](https://commons.wikimedia.org) unter freien Lizenzen (CC0, Public Domain,
CC BY) in drei Kategorien: **Reactions** (Applaus, Buhrufe, Lacher, Sad Trombone, Ba Dum Tss, Wilhelm Scream …),
**Effects** (Trommelwirbel, Explosion, Gong, Kasse, Buzzer, Sirene, Pfiff …) und **Animals**. Sie sind auf wenige
Sekunden gekürzt, am Anfang von Stille befreit, in der Lautstärke angeglichen und als MP3 gespeichert.

Wer welchen Sound aufgenommen hat und unter welcher Lizenz er steht, steht in [`library/CREDITS.md`](../library/CREDITS.md).
Die Namensnennung dort ist für die CC-BY-Sounds Pflicht – bitte beim Austauschen mitpflegen.

## Sounds per Link (in der App)

„Per Link“ unter der Bibliothek, oder einen Link aus dem Browser auf die Bibliothek oder eine Taste ziehen:

- ein Link direkt auf eine Audiodatei (`…/bruh.mp3`), oder
- ein Link auf eine Seite mit einem Sound (z. B. eine Soundbutton-Seite) – das Backend lädt die Seite und nimmt die
  erste Audiodatei, die sie verlinkt (`UrlImporter.java`).

Der Sound landet in der **eigenen** Bibliothek des Benutzers – nicht im Installer und nicht im Repository. So kann
jeder Meme- und TikTok-Sounds für sich selbst holen, ohne dass das Projekt fremde Aufnahmen weiterverbreitet. Der
Download geht über die Windows-Proxy-Einstellungen (`java.net.useSystemProxies`).

## Eigene Sounds in den Installer packen

1. Dateien in `library/<Kategorie>/` legen, z. B. `library/Memes/vine-boom.mp3`.
   Der erste Ordner ist die Kategorie; Dateien direkt in `library/` landen in „General“.
2. Optional in `library/library.json` einen schöneren Namen, ein Emoji, eine Farbe und Tags eintragen;
   `"featured": true` legt den Sound beim allerersten Start auf die erste Seite:

   ```json
   {
     "sounds": {
       "Memes/vine-boom.mp3": { "name": "Vine Boom", "icon": "💥", "color": "#ff6b4a", "tags": ["meme"], "featured": true }
     }
   }
   ```

   Ohne Eintrag heißt der Sound wie die Datei.
3. Die Quelle und Lizenz in `library/CREDITS.md` eintragen.
4. `release.bat` – der neue Installer enthält die Sounds.

> Nur Sounds hineinlegen, die du weitergeben darfst – sie stecken in jedem Installer und im Repository.

Unterstützte Formate: MP3, WAV, OGG, FLAC, M4A, AAC, Opus, WebM.

## IDs und Tasten

Tasten merken sich die ID ihres Sounds. Mitgelieferte Sounds haben die ID `b-` + Hash ihres Pfads in `library/` – wer
eine Datei umbenennt oder verschiebt, nimmt sie den Tasten weg, die sie benutzen. Eigene Sounds haben eine UUID.
