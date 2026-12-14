# REST-API des Backends

Basis: `http://127.0.0.1:<port>/` (Port ab 8091, vom Fenster gewählt). Jede Anfrage braucht den Header
`X-Soundboard-Token: <token>` – oder `?token=<token>` (für Bilder in `<img src>`). Ohne gesetztes Token (Backend von
Hand mit `mvn spring-boot:run` gestartet) ist die API offen, aber nur auf `127.0.0.1` erreichbar.

Fehler kommen als `400 {"error": "Meldung"}`, unbekannte IDs als `404`.

## Layout

| Methode | Pfad | Body / Antwort |
|---|---|---|
| GET | `/api/health` | `{"status":"ok"}` |
| GET | `/api/layout` | `Layout` |
| PUT | `/api/layout` | `Layout` rein (bereinigt), `Layout` zurück. `settings: null` oder `boards: []` lassen den Teil unverändert. |

```jsonc
// Layout
{
  "settings": { "masterVolume": 0.8, "outputDeviceId": "", "monitorEnabled": false, "monitorDeviceId": "",
                "monitorVolume": 0.6, "stopAllHotkey": "Ctrl+Alt+S", "accent": "#ff7a1a", "language": "en",
                "showLabels": true, "particles": true },
  "boards": [{
    "id": "…", "name": "Main", "icon": "🔥", "rows": 3, "cols": 5,
    "keys": [{ "slot": 0, "label": "Air Horn", "icon": "📯", "imageId": null, "color": "#ff3d6e",
               "soundId": "b-…", "volume": 1.0, "mode": "restart", "hotkey": "Ctrl+Alt+1", "fadeOut": false }]
  }]
}
```

`mode`: `toggle` · `restart` · `overlap` · `loop` · `hold`. `slot` = Zeile × Spalten + Spalte.

## Bibliothek

| Methode | Pfad | |
|---|---|---|
| GET | `/api/library` | alle Sounds, sortiert nach Kategorie und Name |
| POST | `/api/library` | multipart: `file`, optional `category` → der neue `LibrarySound` |
| PATCH | `/api/library/{id}` | `{"name"?, "category"?, "tags"?, "favorite"?}` – bei mitgelieferten nur `favorite` |
| DELETE | `/api/library/{id}` | nur eigene; nimmt den Sound auch von allen Tasten |
| GET | `/api/library/{id}/file` | die Audiodatei |

```jsonc
// LibrarySound
{ "id": "b-1a2b…", "name": "Air Horn", "category": "Effects", "tags": ["hype"], "icon": "📯", "color": "#ff3d6e",
  "source": "bundled", "favorite": false, "size": 185242, "createdAt": 0, "fileName": "Effects/airhorn.wav" }
```

## Bilder

| Methode | Pfad | |
|---|---|---|
| GET | `/api/images` | alle Bilder |
| POST | `/api/images` | multipart `file` (PNG, JPG, GIF, WebP, SVG, BMP) |
| DELETE | `/api/images/{id}` | nimmt das Bild auch von allen Tasten |
| GET | `/api/images/{id}/file` | die Bilddatei |
