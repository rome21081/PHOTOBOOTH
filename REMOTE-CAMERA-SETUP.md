# Two-Device Phone Camera Setup

The photobooth frontend stays on Vercel:

```text
https://photobooth-six-alpha.vercel.app
```

Production signaling now uses Supabase Realtime:

- Broadcast: WebRTC offer, answer, ICE candidates, countdown commands, capture commands, and status
- Presence: booth/camera join and leave tracking
- WebRTC: peer-to-peer live video and final photo transfer through the existing data-channel chunking

Supabase never carries the live video stream or the full-resolution photo.

## Root Cause Fixed

The old root `server.js` could not be used as a persistent backend on Vercel. The app now uses Supabase Realtime by default in both local and production builds. The native WebSocket server remains only as an optional local fallback at:

```text
dev-server/server.js
```

## Supabase Setup

1. Create a Supabase project.
2. Copy your project URL.
3. Copy the project anon/public key. Do not use the service-role key.
4. In Vercel, add:

```text
VITE_SUPABASE_URL=https://esqzkjryddshehkkhtll.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_gj1nUE_qtvBUPo74XKtUaw_oJN7eOAI
```

5. Redeploy the Vercel project.

The app reads those public values through:

```text
/api/runtime-config
```

Only the Supabase URL and anon key are exposed to the browser.

## Realtime Authorization

For the simplest setup, enable public Broadcast and Presence on your Supabase Realtime project for anonymous clients.

For stricter setups using Realtime Authorization/RLS, allow the anon role to use Broadcast and Presence on channels matching:

```text
photobooth:*
```

Do not grant access to private database tables. This feature uses Realtime Broadcast and Presence only.

## Configuration

`src/config.js` defaults to Supabase Realtime:

```js
const isLocalPhotobooth =
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1";
const realtimeProvider = import.meta.env.VITE_REALTIME_PROVIDER || "supabase";

window.PHOTOBOOTH_CONFIG = {
  app: {
    publicBaseUrl: isLocalPhotobooth
      ? window.location.origin
      : "https://photobooth-six-alpha.vercel.app",
  },
  realtime: {
    provider: realtimeProvider,
    signalingUrl: isLocalPhotobooth && realtimeProvider === "websocket"
      ? `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.hostname}:3001`
      : "",
    supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
    supabaseAnonKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  },
};
```

In production, `supabaseUrl` and `supabaseAnonKey` are loaded from Vercel environment variables through `/api/runtime-config`.

## QR URL

Production camera QR links use:

```text
https://photobooth-six-alpha.vercel.app/camera/{SESSION_CODE}?token={TOKEN}
```

They must not contain:

- `localhost`
- `127.0.0.1`
- `/src/index.html`

## Local Development

```bash
npm install
npm start
```

Open:

```text
http://localhost:5173/
```

On a phone on the same Wi-Fi, use the computer LAN IP:

```text
http://192.168.x.x:5173/
```

Local mode uses Supabase Realtime by default. To force the old local WebSocket fallback, set:

```text
VITE_REALTIME_PROVIDER=websocket
```

## Production Testing

After adding the Supabase variables and redeploying:

1. Open `https://photobooth-six-alpha.vercel.app`.
2. Select `Connected Phone Camera`.
3. Click `Connect Phone Camera`.
4. Scan the QR code or share the camera link to the phone. Open the link in Safari on iPhone.
5. Tap **Start Camera** and allow camera access. Keep the camera page open during capture.
6. Confirm booth presence detects the phone.
7. Confirm WebRTC offer, answer, and ICE candidates exchange through Supabase Broadcast.
8. Confirm live preview appears.
9. Capture a photo.
10. Confirm final photo arrives through the WebRTC data channel and enters the existing photobooth workflow.

If the preview drops, tap **Reconnect** on the phone, then **Start Camera** to retry the same link. Use **Create new link** on the booth if the original session expired.

## Required Real-Device Matrix

- Windows laptop as booth and Android phone as camera
- Same Wi-Fi
- Laptop connected to phone hotspot
- Different networks
- Phone refresh
- Booth refresh
- Temporary connection loss
- Front/rear phone camera switching
- Countdown and remote capture
- Retake
- Final processing, download, and print

## Limitations

- Production requires a Supabase project.
- TURN servers are still recommended for difficult NAT/firewall networks.
- Full confirmation of camera/WebRTC behavior requires physical devices after Vercel redeploy.
