# Soundboard

Ein Soundboard für Windows im Stil eines Stream Decks – als Cockpit-HUD im Weltall: leuchtende LCD-Tasten in einer
abgeschrägten Konsole, animiertes Sternenfeld mit Warp-Start, Seiten wie Profile, globale Hotkeys, eine Sound-Bibliothek
mit Suche und Favoriten – und eigene Sounds, die für immer in deiner Bibliothek bleiben. Oberfläche auf **Englisch oder
Deutsch** (umschaltbar).

**Java-Backend** (Spring Boot 3.3, Java 21) + **Electron-Frontend** (Electron 44, ES-Module, ohne Framework) – mit
denselben Versionen und demselben Abhängigkeits-Setup wie AIHelper, damit es auf dem Arbeitsrechner genauso baut.

![Start](docs/images/start.png)

## Schnellstart

| Was                            | Befehl                  |
|--------------------------------|-------------------------|
| App aus dem Repository starten | `start.bat`             |
| Installer bauen                | `release.bat`           |
| Installer bauen + installieren | `release.bat -Install`  |
| Alle Tests mit Coverage        | `test.bat`              |
| Hängende Instanz beenden       | `stop.bat`              |

Der erste `start.bat` lädt Electron (einmalig, ~140 MB, auch hinter dem Firmen-Proxy) und kompiliert das Backend –
danach startet die App in wenigen Sekunden.

## Funktionen

- **Deck** – Tasten in einem Raster bis 12 × 12, pro Seite einstellbar. Glühen, Fortschrittsring und Mini-Equalizer
  während ein Sound läuft, Partikel beim Drücken, animierter Seitenwechsel.
- **Spielmodi pro Taste** – Start/Stop, Neustart, Überlagern, Schleife, Halten.
- **Editor** (Bearbeiten-Modus oder Rechtsklick) – Beschriftung, Emoji oder eigenes Bild, Farbe, Sound (Auswahl mit
  Suchfeld: tippen, Pfeiltasten, Enter – oder aus der Bibliothek draufziehen), Lautstärke,
  Modus, Ausblenden, globaler Hotkey.
- **Globale Hotkeys** – funktionieren auch, wenn ein Spiel oder OBS im Vordergrund ist; dazu ein Hotkey „Alles stoppen“.
- **Bibliothek** – über 30 echte, frei lizenzierte Aufnahmen (Applaus, Buhrufe, Lacher, Sad Trombone, Ba Dum Tss,
  Wilhelm Scream, Trommelwirbel, Buzzer …), Suche (auch ohne Umlaute), Kategorien, Favoriten, Vorhören. Per Drag & Drop
  auf Tasten ziehen oder doppelklicken.
- **Eigene Sounds** – Audiodateien auf die Bibliothek oder direkt auf eine Taste ziehen (MP3, WAV, OGG, FLAC, M4A, AAC,
  Opus, WebM) – oder **per Link**: Link zu einer Audiodatei oder Soundbutton-Seite einfügen bzw. aus dem Browser
  draufziehen. Eigene Sounds werden pro Windows-Benutzer dauerhaft gespeichert, umbenannt, einsortiert oder gelöscht.
- **Audio-Routing** – Ausgabegerät wählbar (z. B. ein virtuelles Kabel für Discord/Teams/OBS) plus „Mithören“ auf einem
  zweiten Gerät.
- **Seiten** – anlegen, umbenennen, Symbol, Raster, duplizieren, verschieben, löschen.
- **Mini-Modus** – Button neben „Edit“: das Fenster wird zum rahmenlosen Deck, immer im Vordergrund (auch über Spielen
  im randlosen Fenstermodus), nur zum Abspielen – kein Bearbeiten, keine Einstellungen. Am Gehäuse verschieben, an den
  Kanten in der Größe ändern (die Tasten skalieren mit); oben erscheint beim Drüberfahren eine kleine Leiste mit
  Seitenwechsel und dem Weg zurück (oder Esc).

  ![Mini-Modus](docs/images/mini.png)
- **Bibliothek ein-/ausklappbar** – über den Button in der Toolbar oder den Pfeil im Bibliotheks-Kopf; wird gemerkt.
- **Sprache** – English / Deutsch, umschaltbar in der Titelleiste (EN | DE) und in den Einstellungen; Standard Englisch.
- **Look** – Space-HUD: Sternenfeld mit Parallax und Sternschnuppen, Warp beim Start, Nebel, Planet; Amber-/Gold-Akzente
  (Akzentfarbe wählbar), abgeschrägte Ecken, Partikel-Bursts.

## Voraussetzungen (nur zum Entwickeln und Bauen)

- **JDK 21** im `PATH` (mit `jlink` – für den Installer)
- **Maven 3.9**
- **Node.js** (ab 22 für die Coverage-Schwellen von `npm test`)
- Electron und Inno Setup 6 installieren die Skripte selbst.

Auf PCs, auf denen nur der Installer läuft, braucht es **nichts** davon: Java-Laufzeit und Electron sind eingebaut.

## Wo was liegt

| Pfad          | Inhalt                                                                                           |
|---------------|--------------------------------------------------------------------------------------------------|
| `src/`        | Java-Backend (Spring Boot): Layout, Bibliothek, Bilder, REST-API                                 |
| `desktop/`    | Electron: `main.js` (Hauptprozess), `src/` (seine Module), `renderer/` (die Oberfläche), `test/` |
| `library/`    | Die mitgelieferte Sound-Bibliothek – Unterordner = Kategorie, geht in jeden Installer            |
| `deployment/` | `build.ps1` (Installer-Build), `installer/soundboard.iss` (Inno Setup)                           |
| `scripts/`    | Electron-/Inno-Setup-Installation (Proxy-fähig), Bibliothek erzeugen, Icon, Stop                 |
| `docs/`       | Ausführliche Dokumentation                                                                       |
| `data/`       | Deine Daten beim Start aus dem Repository (nicht im Git)                                          |

## Dokumentation

- [Architektur](docs/architecture.md) – wie Backend, Hauptprozess und Oberfläche zusammenspielen
- [Entwicklung](docs/development.md) – starten, Code-Struktur, Konventionen, eine Funktion hinzufügen
- [Tests](docs/testing.md) – Unit-, API- und UI-Tests, Coverage
- [Sound-Bibliothek](docs/library.md) – eigene Sounds mitliefern, `library.json`
- [Release & Installer](docs/release.md) – `release.bat`, was im Installer steckt
- [REST-API](docs/api.md) – alle Endpunkte

## Proxy

Wie bei AIHelper: Electrons eigener Downloader kann sich nicht am Firmen-Proxy anmelden (Fehler 407). Deshalb holt npm
nur das kleine `electron`-Paket (über die npm-Registry), und `scripts\install-electron.ps1` lädt das Electron-Programm
mit PowerShell – angemeldet mit dem Windows-Konto wie der Browser – und prüft es gegen die SHA-256-Prüfsumme.

- `HTTPS_PROXY` wird genutzt, wenn gesetzt, sonst die Windows-Proxy-Einstellungen.
- `ELECTRON_MIRROR` – ein anderer Download-Ort für Electron (z. B. ein interner Mirror).
- `SOUNDBOARD_ELECTRON_PATH` – ein bereits vorhandenes `electron.exe` derselben Version verwenden.
- `INNO_SETUP_URL` / `INNO_ISCC` – Mirror für Inno Setup bzw. Pfad zu einem installierten `ISCC.exe`.

## Lizenzen der Sounds

Die mitgelieferten Sounds sind echte Aufnahmen von Wikimedia Commons unter CC0, Public Domain oder CC BY – Quellen,
Urheber und Lizenzen stehen in [`library/CREDITS.md`](library/CREDITS.md). Was du selbst in `library/` legst, landet in
jedem Installer und im Repository: nur Sounds, die du weitergeben darfst. Meme-/TikTok-Sounds für dich selbst holst du
am besten per Link-Import in der App – die landen nur in deiner eigenen Bibliothek.
