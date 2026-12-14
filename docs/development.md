# Entwicklung

## Starten

```bat
start.bat
```

- beendet eine noch laufende Instanz aus diesem Repository (`scripts\stop.ps1`)
- installiert beim ersten Mal Electron (`scripts\install-electron.ps1`)
- startet `desktop\node_modules\electron\dist\electron.exe .` – das Fenster startet das Backend mit
  `mvn -q spring-boot:run` und beendet es beim Schließen

Änderungen an der Oberfläche (`desktop/renderer/`): Fenster mit **Strg+R** neu laden. Änderungen am Hauptprozess oder
am Backend: Fenster schließen und `start.bat` erneut ausführen (Maven kompiliert nur, was sich geändert hat).

DevTools: Im Fenster **Strg+Shift+I**.

Nur das Backend, ohne Fenster: `mvn spring-boot:run` – dann ohne Token unter `http://127.0.0.1:8091/api/...`.

## Code-Struktur

```
src/main/java/com/soundboard/
  SoundboardApplication.java   Spring-Boot-Start
  DataDirectory.java           wo die Daten liegen
  Text.java                    kleine Helfer für Eingaben
  json/JsonFiles.java          atomares JSON
  model/                       die JSON-Formen (Layout, Board, Key, Settings, LibrarySound, …)
  layout/LayoutStore.java      Seiten + Einstellungen
  library/LibraryService.java  Sound-Bibliothek
  images/ImageStore.java       Bilder
  audio/                       synthetisierte Effekte + Generator
  web/                         REST-Controller, Token, CORS, Fehler

desktop/
  main.js                      Electron-Hauptprozess (verdrahtet nur)
  preload.cjs                  window.soundboard – die einzige Brücke zur Seite
  src/                         Hauptprozess-Module (config, ports, backend, app-protocol, hotkeys, log)
  src/ui-test/                 der automatische UI-Test
  renderer/
    index.html, styles/        Gerüst und Styling (base: Tokens + Weltraum, components, deck, panels)
    js/main.js                 Einstieg der Seite
    js/app.js                  Zustand + Aktionen
    js/core/                   reine Logik, ohne DOM (per node:test getestet), inkl. i18n + strings
    js/ui/                     Views und Widgets (per UI-Test getestet)
  test/                        Unit-Tests (node:test)
```

## Konventionen

- **ES-Module** überall in `desktop/` (`"type": "module"`), außer `preload.cjs` – ein Preload mit Sandbox kann kein
  ES-Modul sein.
- **Keine Frameworks, keine Laufzeit-Abhängigkeiten** im Frontend. `package.json` hat nur `electron` und `rcedit`, in
  denselben Versionen wie AIHelper, und das `package-lock.json` ist aus dessen Lockfile abgeleitet – dieselben
  transitiven Versionen, nichts Neues, das auf dem Arbeitsrechner durch den Proxy müsste.
- **Logik in `core/`, DOM in `ui/`.** Was ohne Browser getestet werden kann, gehört nach `core/` und bekommt
  Abhängigkeiten (fetch, AudioContext, Timer) übergeben.
- **Unveränderliche Layout-Updates**: Funktionen in `layout-ops.js` geben neue Objekte zurück; der Store erkennt
  Änderungen per Identität.
- **Benutzertext nie als HTML**: Views bauen DOM mit `h()` (`ui/dom.js`); `innerHTML` nur für die festen SVG-Icons.
- **`data-testid`** an allem, was der UI-Test bedient.
- **Texte nur über `t('key')`** (`core/i18n.js`, Texte in `core/strings.js`, Englisch + Deutsch). Ein neuer Text braucht
  einen Key in beiden Sprachen – `test/i18n.test.js` schlägt sonst fehl.
- **Design-Tokens** in `styles/base.css` (`--accent`, `--chamfer`, `--font-hud` …); eckige Formen über `clip-path`,
  Leuchten über `filter: drop-shadow` (folgt der abgeschrägten Form).
- **Java**: Konstruktor-Injection, `synchronized`-Stores, Eingaben werden im Backend bereinigt (nie dem Client vertrauen).
- Kommentare erklären das *Warum*; jede Datei beginnt mit einem Satz, wozu sie da ist.

## Beispiel: eine neue Tasten-Eigenschaft

Angenommen, Tasten sollen eine **Startposition** im Sound bekommen:

1. **Backend** – `model/Key.java`: Feld `public double startAt = 0;` und in `LayoutStore.clean(Key)` begrenzen.
   Test in `LayoutStoreTest`.
2. **Logik** – `core/layout-ops.js`: Standardwert in `emptyKey()`. In `core/audio-engine.js` `#start` den Offset an
   `source.start(0, startAt)` geben; Test in `test/audio-engine.test.js`.
3. **App** – `app.js` `pressKey`: `startAt: key.startAt` an `engine.press` übergeben.
4. **Oberfläche** – `ui/inspector.js`: ein `slider(...)` mit `update({ startAt })`.
5. **UI-Test** – in `src/ui-test/scenario.js` den Regler bedienen und das gespeicherte Layout prüfen.
6. `test.bat` – alles grün und die Coverage-Schwellen gehalten.

## Neue Abhängigkeiten

Bitte vermeiden. Wenn es sein muss: Maven-Abhängigkeiten ohne Versionsnummer, wenn Spring Boot 3.3.3 sie verwaltet;
npm-Pakete mit fester Version (`"1.2.3"`, kein `^`) und das Lockfile mit einchecken.
