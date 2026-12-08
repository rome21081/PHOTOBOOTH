# YAKAP Photobooth for Windows

Extract `YAKAP-Photobooth-Windows-x64.zip` and double-click `YAKAP Photobooth.exe` in the extracted folder. Keep the folder together so Windows can find the app's bundled files. Once extracted, the app starts offline and needs no browser, local server, or Node.js installation.

Use a built-in or USB webcam, choose a layout, capture your photos, and edit the result. In **Export**, save as PNG or JPEG or print to a Windows printer. Regular photo QR sharing and phone-camera pairing are available in the web version.

## Moving Photo

Choose **Polaroid** with a built-in or USB webcam. On the capture screen, turn on **Record a silent 3-second Moving Photo**. The booth records the final three seconds of the countdown and takes the still photo at the shutter. You can preview or save the clip and print the still photo offline.

With internet, choose **Publish Moving Photo**, then **Print Moving Photo** or **Save scan-ready print**. The QR code opens the phone viewer. Tap **Open camera** and point the phone at the printed image inside its border. **Watch clip** plays the replay directly.

Publish the web build to HTTPS first so the phone can reach `/replay.html`. The Windows app defaults to the existing YAKAP site. To use another host, set `VITE_MOVING_PHOTO_VIEWER_URL` to the full HTTPS page URL before building Windows and allow cross-origin GET requests to that page. The replay uses the configured public Cloudinary uploads, so the preset must accept JPEG and the recorded WebM or MP4. Cloudinary must also allow the MP4 delivery transformation.

To build the portable release from source, run these commands in PowerShell from the project directory. The first build downloads dependencies and the Windows runtime. The ZIP is written to the app version's folder under `release`.

```powershell
npm.cmd ci
npm.cmd run package:windows
```

For development, run `npm.cmd run desktop` to open the desktop app. Run `npm.cmd run dev` for the web version.
