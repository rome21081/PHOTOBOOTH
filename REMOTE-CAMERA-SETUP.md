# Two-Device Phone Camera Setup

This photobooth now supports:

- `/booth/:sessionCode` for the main booth interface
- `/camera/:sessionCode` for the phone camera page
- WebSocket session pairing and WebRTC live preview
- high-quality local phone capture sent back to the existing layout/export workflow

## Local Run

```bash
npm install
npm start
```

Open the booth at:

```text
http://localhost:5173/src/index.html
```

Choose `Connected Phone Camera`, click `Connect Phone Camera`, then scan the QR code with the phone.

For a second device on the same Wi-Fi, use the computer's LAN IP instead of `localhost`, for example:

```text
http://192.168.1.20:5173/src/index.html
```

Camera access from phones usually requires HTTPS unless the browser treats the host as local. Use HTTPS for production or internet testing.

## Why Vercel Alone Does Not Create QR Sessions

The phone camera feature needs a long-running WebSocket server for:

- session creation
- QR/session code pairing
- WebRTC signaling
- capture commands
- phone disconnect/reconnect events

Vercel static hosting and serverless functions do not run this `server.js` WebSocket process continuously. If the frontend is hosted on Vercel without a separate WebSocket host, the booth will show reconnecting/disconnected and no QR code will be created.

Use one of these setups:

1. Run everything from this Node server:

```bash
npm start
```

Then open the app from the same server, not Vercel:

```text
http://localhost:5173/src/index.html
```

2. Keep the frontend on Vercel, but deploy `server.js` to a WebSocket-capable Node host such as Render, Railway, Fly.io, or a VPS. Then edit `src/config.js`:

```js
window.PHOTOBOOTH_CONFIG = {
  app: {
    publicBaseUrl: "https://your-vercel-app.vercel.app",
  },
  realtime: {
    signalingUrl: "wss://your-node-signaling-server.example",
  },
};
```

After redeploying the frontend, the Vercel page will create sessions through that external signaling server.

## Environment

Copy `.env.example` values into your deployment environment as needed.

- `PORT`: server port
- `PUBLIC_BASE_URL`: public HTTPS origin used for QR links
- `STUN_URLS`: comma-separated STUN URLs
- `TURN_URLS`: comma-separated TURN URLs for restricted networks
- `TURN_USERNAME` and `TURN_CREDENTIAL`: TURN credentials
- `SESSION_TTL_MS`: unused session expiration window
- `MAX_REMOTE_IMAGE_BYTES`: final image upload size limit

The server injects WebRTC settings into both the booth and phone pages without exposing private server-only values.

## Test Checklist

- Device Camera still previews and captures.
- Connected Phone Camera creates a QR session.
- A phone can join only with the generated tokenized URL.
- Booth shows `Camera connected` and receives the live preview.
- Countdown appears on both devices.
- Final capture uses the phone image, not a booth video screenshot.
- Retake and four-photo sessions still work.
- Refreshing the phone reconnects to the same session.
- Disconnecting the phone updates the booth status.
- Switching back to Device Camera preserves captured photos.
