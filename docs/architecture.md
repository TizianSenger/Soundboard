# Architektur

Drei Teile, jeder mit einer klaren Aufgabe:

```
┌──────────────────────────── Electron ────────────────────────────┐
│ Hauptprozess (desktop/main.js + desktop/src/*)                    │
│   • sucht einen freien Port, erzeugt ein Token                    │
│   • startet das Backend (Maven oder eingebaute Java-Laufzeit)     │
│   • liefert die Oberfläche über soundboard://app/ aus             │
│   • registriert globale Hotkeys                                   │
│        ▲ IPC (preload.cjs: window.soundboard)                     │
│        ▼                                                          │
│ Oberfläche (desktop/renderer/)                                    │
│   • main.js → app.js (Zustand + Aktionen) → ui/* (Views)          │
│   • core/* reine Logik: Layout, Audio-Engine, Suche, Hotkeys      │
│   • spielt Sounds selbst ab (Web Audio API)                       │
└───────────────┬───────────────────────────────────────────────────┘
                │ HTTP + Header X-Soundboard-Token, nur 127.0.0.1
┌───────────────▼────────── Java-Backend (Spring Boot) ─────────────┐
│ LayoutController / LibraryController / ImageController            │
│ LayoutStore (layout.json) · LibraryService · ImageStore           │
│ DataDirectory: Benutzerdaten + mitgelieferte Bibliothek           │
└───────────────────────────────────────────────────────────────────┘
```

## Warum so?

- **Das Backend hält die Daten**, die Oberfläche spielt den Ton. Audio im Renderer (Web Audio) hat die geringste
  Latenz, kann Ausgabegeräte wählen (`AudioContext.setSinkId`) und liefert die Daten für den Visualizer.
- **Ein Token pro Start**: Das Backend lauscht nur auf `127.0.0.1` und beantwortet nur Anfragen mit dem Token, das der
  Hauptprozess beim Start erzeugt und per Umgebungsvariable übergibt. Andere Webseiten im Browser kommen nicht heran.
- **`soundboard://app/` statt `file://`**: Chromium lädt ES-Module nicht von `file://`. Das eigene Protokoll gibt der
  Seite einen echten Ursprung und liefert nur Dateien unterhalb von `renderer/` aus (`src/app-protocol.js`).
- **Sandbox**: Die Seite läuft mit `contextIsolation` und `sandbox`; sie sieht von Electron nur die Funktionen in
  `preload.cjs`.

## Datenablage

| Wo (installiert)                          | Wo (aus dem Repository) | Was                                              |
|-------------------------------------------|-------------------------|--------------------------------------------------|
| `%APPDATA%\Soundboard\layout.json`        | `data\layout.json`      | Seiten, Tasten, Einstellungen                    |
| `%APPDATA%\Soundboard\library\`           | `data\library\`         | Eigene Sounds (importiert, dauerhaft)            |
| `%APPDATA%\Soundboard\user-library.json`  | `data\user-library.json`| Index der eigenen Sounds + Favoriten             |
| `%APPDATA%\Soundboard\images\`            | `data\images\`          | Bilder für Tasten                                |
| `%APPDATA%\Soundboard\logs\`              | `data\logs\`            | Log des Fensters inkl. Backend-Ausgabe           |
| `<Installation>\resources\library\`       | `library\`              | Mitgelieferte Bibliothek (nur lesen)             |

`%APPDATA%` gehört dem angemeldeten Windows-Benutzer – jeder Benutzer eines PCs hat seine eigene Bibliothek, und ein
Update oder eine Neuinstallation lässt sie unangetastet. Alle JSON-Dateien werden atomar geschrieben (erst `.tmp`, dann
umbenannt); eine unlesbare Datei wird als `.broken-<Zeit>` beiseitegelegt statt überschrieben.

## Ablauf beim Start

1. `main.js` ermittelt die Pfade (`src/config.js`), einen freien Port ab 8091 (`src/ports.js`) und ein Token.
2. `src/backend.js` startet das Backend und fragt `GET /api/health`, bis es antwortet (aus dem Repository bis zu
   5 Minuten – der erste Start kompiliert).
3. Das Fenster lädt `soundboard://app/index.html`; die Seite zeigt den Boot-Screen und fragt per IPC nach der Verbindung.
4. `renderer/js/main.js` lädt Layout, Bibliothek und Bilder, baut die Views und blendet den Boot-Screen aus.

## Die Oberfläche im Detail

- **Mini-Modus**: `app.setMiniMode()` setzt `body.is-mini` (`styles/mini.css` blendet alles außer dem Deck aus) und
  bittet den Hauptprozess per IPC (`window:set-mini`), das Fenster klein und immer im Vordergrund zu machen; die alte
  Größe wird gemerkt. Das Gehäuse ist dann die Ziehfläche (`-webkit-app-region: drag`), die Tasten bleiben klickbar.
  Wichtig: Eine Drag-Region schluckt unter Windows jeden Klick – auch unsichtbar. Der UI-Test prüft deshalb, dass im
  normalen Modus nur die Titelleiste eine ist.
- **Backend-Lebenszeichen**: Das Fenster übergibt seine Prozess-ID (`SOUNDBOARD_PARENT_PID`); `ParentWatch.java`
  beendet das Backend, wenn das Fenster weg ist – auch nach einem Absturz oder Task-Manager.
- **Sprache**: `core/i18n.js` wählt die Texte aus `core/strings.js`. Die Sprache ist eine Einstellung im Layout
  (`settings.language`); ein Wechsel speichert und lädt die Seite neu, weil alle Views einmalig in einer Sprache
  gebaut werden.
- **`app.js`** ist der einzige Ort mit Zustand (`core/store.js`) und Seiteneffekten. Views rufen nur seine Methoden auf
  (`pressKey`, `assignSound`, `importFiles`, `addBoard`, …) und abonnieren den Store.
- **`core/layout-ops.js`** – alle Änderungen an Seiten und Tasten als reine Funktionen (geben ein neues Layout zurück).
- **`core/audio-engine.js`** – eine `AudioContext` pro Ausgabegerät; Haupt- und Mithör-Ausgang; die Spielmodi;
  Fortschritt für den Ring. Die Kontext-Fabrik wird injiziert, daher vollständig mit Fakes testbar.
- **`core/sound-cache.js`** – jeder Sound wird einmal geladen und dekodiert; gleichzeitige Anfragen teilen sich einen
  Download.
- **Speichern**: Jede Änderung setzt das Layout im Store und speichert 400 ms nach der letzten Änderung
  (`PUT /api/layout`). Das Backend bereinigt das Layout (Rastergrößen, Farben, Modi, Tasten außerhalb des Rasters).
- **Hotkeys**: Nach jeder Layout-Änderung sammelt `core/hotkeys.js` alle Hotkeys; nur wenn sie sich geändert haben,
  gehen sie per IPC an `src/hotkeys.js`, das sie bei Windows registriert. Ein Druck kommt als `hotkey:pressed` zurück.

## Backend im Detail

| Klasse            | Aufgabe                                                                                         |
|-------------------|-------------------------------------------------------------------------------------------------|
| `DataDirectory`   | Pfade aus `SOUNDBOARD_DATA` / `SOUNDBOARD_LIBRARY` (oder `soundboard.data` / `soundboard.library`) |
| `LayoutStore`     | `layout.json`, Bereinigung, erste Seite beim allerersten Start aus der Bibliothek               |
| `LibraryService`  | Mitgelieferte (gescannt, IDs aus dem Pfad) + eigene Sounds (kopiert, indiziert), Favoriten      |
| `ImageStore`      | Bilder für Tasten                                                                               |
| `JsonFiles`       | Atomares Lesen/Schreiben der JSON-Dateien                                                       |
| `TokenInterceptor`| Nur Anfragen mit dem Token                                                                      |
| `UrlImporter`     | „Import per Link“: lädt eine Audiodatei oder findet sie auf einer Webseite                     |
| `ParentWatch`     | Beendet das Backend, wenn das Fenster weg ist                                                   |

IDs mitgelieferter Sounds (`b-<hash des Pfads>`) bleiben über Updates gleich – Tasten behalten ihren Sound, solange die
Datei denselben Pfad in `library/` hat.
