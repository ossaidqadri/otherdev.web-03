---
{
  "title": "Nyx, an Admin UI for OpenWrt",
  "year": 2026,
  "tags": ["Design", "Technology"],
  "link": "https://nyx-openwrt.ossaid.workers.dev",
  "github": "https://github.com/ossaidqadri/nyx-openwrt",
  "excerpt": "Nyx is an open source admin interface for OpenWrt routers that trades jargon for plain words and makes every change safe to try. We designed and built it to...",
  "cover": {
    "src": "/projects/nyx/nyx-cover.webp",
    "alt": "Nyx project page, a line drawn router with lit lights on a dusk sky next to the headline The OpenWrt admin page you can read",
    "width": 2400,
    "height": 1350
  },
  "card": {
    "src": "/projects/nyx/nyx-card.webp",
    "alt": "Nyx sign in, a line drawn router with lit lights under a night sky of connected stars above the password field",
    "width": 1280,
    "height": 1600
  },
  "gallery": [
    {
      "src": "/projects/nyx/shots/01-m-login.webp",
      "alt": "Nyx sign in on mobile, a router drawing on a night sky above the password field",
      "width": 1200,
      "height": 1500
    },
    {
      "src": "/projects/nyx/shots/02-m-overview.webp",
      "alt": "Nyx overview on mobile with a settings check and the internet connection",
      "width": 1200,
      "height": 1500
    },
    {
      "src": "/projects/nyx/shots/03-d-network-map.webp",
      "alt": "Nyx network map on desktop, from the internet through the router to each band and device",
      "width": 2880,
      "height": 1620
    },
    {
      "src": "/projects/nyx/shots/04-m-quick-setup.webp",
      "alt": "Nyx quick setup on mobile, choosing how the router reaches the internet",
      "width": 1200,
      "height": 1500
    },
    {
      "src": "/projects/nyx/shots/05-m-wifi-qr.webp",
      "alt": "Nyx showing a QR code to join the Wi-Fi on mobile",
      "width": 1200,
      "height": 1500
    },
    {
      "src": "/projects/nyx/shots/06-d-realtime-graphs.webp",
      "alt": "Nyx realtime graphs on desktop, network traffic, CPU load and active connections",
      "width": 2880,
      "height": 1620
    }
  ]
}
---

Nyx is an open source admin interface for OpenWrt routers that trades jargon for plain words and makes every change safe to try. We designed and built it to sit next to LuCI, the stock interface, and cover the same ground: internet connection, Wi-Fi, devices, firewall, DHCP and DNS, services, backups and software. Where LuCI says ACCEPT, DROP and wan, Nyx says Allow, Drop silently and Internet, and an Advanced mode brings the raw names back for anyone who wants them.

Every change is staged first and applied with an automatic rollback, so a setting that cuts you off undoes itself. On top of that sit the everyday things people actually reach for: a quick setup wizard, a settings check that suggests fixes, a live network map, guest Wi-Fi in one click, QR codes to join, pausing a device or giving it a bedtime, and realtime graphs.

It is a static SvelteKit app built with shadcn-svelte that talks straight to the router's own JSON-RPC API, so it needs no extra daemon and takes about 2 MB of flash. It ships as signed packages from its own feed, and a live demo runs a simulated router in the browser, so anyone can try it before it touches their router. It runs every day on our own Archer C6.
