# Cloudinary and QRCode.js Setup

The frontend stores the original photobooth image in Cloudinary, builds a transformed Cloudinary delivery URL, and generates a QR code to a responsive preview page.

## Configuration

Create an unsigned upload preset in Cloudinary, then configure the app before `src/main.jsx` loads from the Vite root `index.html` or edit the defaults in `src/main.jsx`:

```html
<script>
  window.PHOTOBOOTH_CONFIG = {
    cloudinary: {
      cloudName: "YOUR_CLOUD_NAME",
      uploadPreset: "YOUR_UNSIGNED_UPLOAD_PRESET",
      folder: "photobooth",
      logoPublicId: "",
    },
    app: {
      publicBaseUrl: "https://your-domain.example/src/",
    },
    qr: {
      libraryUrl: "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js",
      size: 280,
    },
  };
</script>
```

Do not put a Cloudinary API secret in frontend code. Browser uploads should use an unsigned upload preset with the narrowest rules you can apply for your event.

## Public QR Links

For QR codes that work on phones and external scanners, set `PHOTOBOOTH_CONFIG.app.publicBaseUrl` to the deployed URL or a LAN-accessible URL for your app.

Examples:

```js
publicBaseUrl: "https://yourdomain.com/photobooth/src/"
publicBaseUrl: "http://192.168.1.25:5500/src/"
```

If you leave it empty while running on `localhost`, the QR code works on the same computer but may not open on other devices.

## Flow

1. The final canvas is exported as a PNG blob.
2. `cloudinaryService.js` uploads the original image to Cloudinary.
3. Cloudinary returns the original `secure_url`, `public_id`, `version`, and format.
4. `cloudinaryService.js` builds a transformed delivery URL using selected style options.
5. `exportService.js` creates a `src/view.html` preview URL with the transformed image URL and display text.
6. `qrService.js` renders a high-contrast QR code for the preview page.

## Transformations

The original Cloudinary upload remains intact. Styled delivery URLs can include:

- `f_auto,q_auto:good,dpr_auto`
- Style presets: clean, warm, soft, cinematic, mono
- Text overlay
- Text watermark
- Optional logo watermark via `cloudinary.logoPublicId`
- Frame colors

## QR Preview Page

`src/view.html` is the mobile-friendly destination guests see after scanning the QR code. It displays the styled Cloudinary image, custom title/subtitle, download button, and full image link.
