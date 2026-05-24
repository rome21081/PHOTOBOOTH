# Cloudinary and QRCode.js Setup

The frontend stores the final photobooth image in Cloudinary and generates a QR code from Cloudinary's returned `secure_url`.

## Cloudinary

Create an unsigned upload preset in Cloudinary, then configure the app before `src/main.js` loads in `src/index.html`:

```html
<script>
  window.PHOTOBOOTH_CONFIG = {
    cloudinary: {
      cloudName: "dfr7tqzmn",
      uploadPreset: "Photobooth",
      folder: "photobooth",
    },
    qr: {
      libraryUrl: "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js",
    },
  };
</script>
```

Do not put a Cloudinary API secret in frontend code. Browser uploads should use an unsigned upload preset with the narrowest rules you can apply for your event.

## Flow

1. The final canvas is exported as a PNG blob.
2. `cloudinaryService.js` uploads it to Cloudinary.
3. Cloudinary returns a `secure_url`.
4. `qrService.js` renders a QR code for that secure URL.
