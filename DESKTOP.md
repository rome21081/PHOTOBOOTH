# YAKAP Photobooth for Windows

Extract `YAKAP-Photobooth-Windows-x64.zip` and double-click `YAKAP Photobooth.exe` in the extracted folder. Keep the folder together so Windows can find the app's bundled files. Once extracted, the app starts offline and needs no browser, local server, or Node.js installation.

Use a built-in or USB webcam, choose a layout, capture your photos, and edit the result. In **Export**, save as PNG or JPEG or print to a Windows printer. QR sharing and phone-camera pairing are available in the web version.

To build the portable release from source, run these commands in PowerShell from the project directory. The first build downloads dependencies and the Windows runtime. The ZIP is written to the app version's folder under `release`.

```powershell
npm.cmd ci
npm.cmd run package:windows
```

For development, run `npm.cmd run desktop` to open the desktop app. Run `npm.cmd run dev` for the web version.
