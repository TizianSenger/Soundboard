# Tests

```bat
test.bat          rem alles
test.bat java     rem nur Backend
test.bat js       rem nur JavaScript-Unit-Tests
test.bat ui       rem nur den UI-Test
```

Jede Stufe hat eine **Coverage-Schwelle**, unter der sie fehlschlägt:

| Stufe | Werkzeug | Was | Schwelle | Bericht |
|-------|----------|-----|----------|---------|
| Java-Backend | JUnit 5, Spring MockMvc, JaCoCo 0.8.12 | Stores, Bibliothek, Link-Import, REST-API mit Token & CORS | 85 % Zeilen | `target/site/jacoco/index.html` |
| JS-Units | `node:test` (in Node eingebaut) | `desktop/src/*` (Hauptprozess) und `renderer/js/core/*` | 90 % Zeilen/Funktionen, 80 % Zweige | Konsole |
| UI-Test | Electron + Chrome DevTools Protocol | die echte App, durchgeklickt | 80 % der Zeilen in `renderer/js` | `target/ui-test/report.txt`, `coverage.json`, Screenshots |

Stand: Java 96 %, JS-Units 100 %, UI-Test 97 % (27 Schritte).

## Java

- `LibraryServiceTest`, `LayoutStoreTest`, `ImageStoreTest` arbeiten auf einem `@TempDir` mit einer kleinen
  Test-Bibliothek (`TestFiles.bundledLibrary`).
- `ApiTest` startet den Spring-Kontext mit MockMvc und prüft jeden Endpunkt inkl. Token-Pflicht und CORS-Preflight.
- `UrlImporterTest` lädt von einem kleinen Webserver im Test: Audiodatei, Seite mit Sound, Fehlerfälle.

## JavaScript-Units

Ohne zusätzliche npm-Pakete: Node's eingebauter Test-Runner mit `--experimental-test-coverage`. Browser- und
Electron-Objekte werden durch Fakes ersetzt (`test/fakes.js`: `FakeAudioContext`, `fakeFetch`). Deshalb bekommen die
Module ihre Abhängigkeiten übergeben (z. B. `createBackend({ spawn, fetch, … })`).

## UI-Test

`electron . --ui-test` startet die App wie immer – echtes Backend, echte Seite –, aber mit einem **temporären
Datenordner**. `src/ui-test/scenario.js` beschreibt die Schritte; `src/ui-test/page.js` bedient die Seite mit echten
Maus- und Tastatur-Events (`webContents.sendInputEvent`). Drag & Drop und Datei-Drops werden als DOM-Events ausgelöst,
weil Chromium aus synthetischen Mausereignissen keinen Betriebssystem-Drag startet.

Während der Schritte zeichnet V8 auf, welche Code-Bereiche liefen (`Profiler.startPreciseCoverage`);
`src/ui-test/coverage.js` rechnet das in Zeilen um (Leerzeilen und reine Kommentare zählen nicht).

Ein fehlgeschlagener Schritt hinterlässt `target/ui-test/fail-<nr>.png`; die nächsten Schritte laufen trotzdem.

Beim Arbeiten an einem Schritt: `set SOUNDBOARD_UI_UNTIL=9` vor `test.bat ui` – dann laufen nur die ersten neun
(ohne Coverage-Schwelle).

**Echte Windows-Maus:** An den wichtigsten Stellen (eine Taste im normalen und im Mini-Modus, der Zurück-Button im
Mini-Modus, ein Drag aus der Bibliothek auf eine Taste) klickt und zieht der Test mit der echten Maus (`user32.dll`) und fragt Windows vorher per `WM_NCHITTEST`, ob der Punkt
zur Seite gehört. Synthetische Klicks umgehen Windows – eine Ziehfläche (`-webkit-app-region: drag`), die alle Klicks
schluckt, fällt nur so auf. Während des Tests bewegt sich deshalb kurz die Maus.

Der Treiber wartet vor jedem Klick, bis das Ziel stillsteht und keine Einblend-Animation mehr läuft (Menüs und Dialoge
klappen per `clip-path` auf). Den Sprachwechsel, der die Seite neu lädt, übersteht die Coverage, weil vorher ein
Schnappschuss genommen und alle Schnappschüsse vereinigt werden.

### Einen Schritt hinzufügen

```js
{
    name: 'beschreibt, was der Benutzer tut',
    async run({ page, api, hotkeys, send }) {
        await page.click('[data-testid="..."]');
        await page.waitFor('.irgendwas.is-open', { message: 'was fehlt, wenn es nicht kommt' });
        check((await api('api/layout')).boards.length === 2, 'was gespeichert sein muss');
    }
}
```
