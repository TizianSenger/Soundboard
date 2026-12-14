// preload.cjs - The only bridge between the page and Electron: window.soundboard. CommonJS on purpose - a sandboxed preload
// can't be an ES module. The page gets exactly these functions, nothing of Node.js.

const { contextBridge, ipcRenderer } = require('electron');

function listen(channel, callback) {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('soundboard', {
    /** { baseUrl, token } once the backend answers; rejects with the reason if it did not start. */
    connection: () => ipcRenderer.invoke('backend:connection'),
    /** { version, dataDir, libraryDir, logFile, packaged } */
    appInfo: () => ipcRenderer.invoke('app:info'),
    /** Registers the global hotkeys ({ id, accelerator }[]); resolves to the accelerators that could not be registered. */
    setHotkeys: (list) => ipcRenderer.invoke('hotkeys:set', list),
    onHotkey: (callback) => listen('hotkey:pressed', callback),
    onBackendStopped: (callback) => listen('backend:stopped', callback),
    /** Opens a folder in Explorer: 'data', 'library' (your own sounds) or 'bundled' (the shipped library). */
    openFolder: (which) => ipcRenderer.invoke('folder:open', which),
    window: {
        minimize: () => ipcRenderer.send('window:minimize'),
        toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
        close: () => ipcRenderer.send('window:close'),
        /** Mini mode: { on, width, height } - resolves to whether the window is now always on top. */
        setMini: (options) => ipcRenderer.invoke('window:set-mini', options),
        onMaximized: (callback) => listen('window:maximized', callback)
    }
});
