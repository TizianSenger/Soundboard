# Release & Installer

```bat
release.bat                 rem Installer bauen
release.bat -Install        rem bauen und gleich auf diesem PC installieren
release.bat -Version 1.1.0  rem eine andere Version als die in pom.xml
```

Ergebnis in `deployment\dist\`:

- `Soundboard-Setup-<version>.exe` – Setup-Assistent (Inno Setup): Zielordner (Standard
  `%LOCALAPPDATA%\Programs\Soundboard`, **ohne Admin-Rechte**), Desktop- und Startmenü-Verknüpfung, „Jetzt starten“.
  Deinstallation unter *Einstellungen › Apps*; dabei wird gefragt, ob auch die eigenen Daten gelöscht werden sollen.
- `Soundboard-<version>-win-x64.zip` – zum Entpacken und direkt starten.

Die Version steht in `pom.xml` (`<version>`). Zum Veröffentlichen einer neuen Version dort hochzählen.

## Was `deployment\build.ps1` tut

| Schritt | |
|---|---|
| 0 | Ergebnisse früherer Läufe löschen (eine laufende Test-Instanz aus `build\` wird beendet) |
| 1 | `mvn clean package` – das Backend-JAR |
| 2 | Electron sicherstellen (wie `start.bat`, Proxy-fähig) |
| 3 | `jlink` – eine kleine Java-21-Laufzeit nur mit den nötigen Modulen, inkl. der Zertifikate des JDK |
| 4 | App zusammensetzen: `Soundboard.exe` (Electron, mit Icon und Versionsinfo per `rcedit`), `resources\app` (Hauptprozess + Oberfläche, ohne Tests), `resources\backend\soundboard.jar`, `resources\jre`, `resources\library` |
| 5 | ZIP |
| 6 | Setup mit Inno Setup 6 (beim ersten Mal für den Benutzer installiert); Assistenten-Bilder im Look der App |

Das Backend läuft installiert als `soundboard-backend.exe` (eine Kopie von `java.exe`) – ein `taskkill /IM java.exe`
beendet das Soundboard also nicht nebenbei.

## Voraussetzungen auf dem Build-PC

JDK 21 mit `jlink` und `jmods`, Maven, Node.js. Hinter einem Proxy siehe README, Abschnitt „Proxy“.

## Update

Einfach den neuen Installer ausführen: Er erkennt die vorhandene Installation (gleiche `AppId`), beendet ein laufendes
Soundboard, ersetzt die Programmdateien und lässt `%APPDATA%\Soundboard` unangetastet.
