---
{
  "title": "meshkeeper, EasyMesh for OpenWrt",
  "year": 2026,
  "tags": ["Technology"],
  "github": "https://github.com/ossaidqadri/meshkeeper",
  "excerpt": "meshkeeper is a tiny EasyMesh controller that lets a stock firmware satellite, like a TP-Link Archer AX12, join an OpenWrt main router over Wi-Fi. We built it...",
  "cover": {
    "src": "/projects/meshkeeper/meshkeeper-cover.webp",
    "alt": "meshkeeper diagram: an OpenWrt main router sends its Wi-Fi names and passwords to a stock firmware satellite over a hidden 5 GHz backhaul",
    "width": 2400,
    "height": 1350
  },
  "card": {
    "src": "/projects/meshkeeper/meshkeeper-card.webp",
    "alt": "meshkeeper diagram: an OpenWrt main router with hostapd and meshkeeper sends Wi-Fi names and keys over a hidden 5 GHz backhaul to a stock firmware satellite",
    "width": 1280,
    "height": 1600
  },
  "gallery": [
    {
      "src": "/projects/meshkeeper/shots/01-m-mesh.webp",
      "alt": "meshkeeper status in Nyx on mobile: running, satellite online, reconnect after power cut",
      "width": 1200,
      "height": 1500
    },
    {
      "src": "/projects/meshkeeper/shots/02-m-network-map.webp",
      "alt": "Nyx network map on mobile listing devices on each band and on the satellite",
      "width": 1200,
      "height": 1500
    },
    {
      "src": "/projects/meshkeeper/shots/03-d-mesh.webp",
      "alt": "Nyx mesh page on desktop showing which router each device is connected to and how well",
      "width": 2880,
      "height": 1620
    }
  ]
}
---

meshkeeper is a tiny EasyMesh controller that lets a stock firmware satellite, like a TP-Link Archer AX12, join an OpenWrt main router over Wi-Fi. We built it because the AX12 has no OpenWrt port and its built in mesh agent only takes orders from a TP-Link main router, so on its own it broadcasts its factory networks and drops out after every power cut.

meshkeeper speaks the IEEE 1905 messages the satellite expects, answers its search, and hands each of its radios the router's own network names and passwords over a hidden 5 GHz backhaul. After a power cut it notices the satellite looking for the router and opens WPS by itself, so one press on the satellite brings it back. It can also steer devices to whichever router hears them better.

It is a single static Zig binary that runs as an OpenWrt service in a jail with only the raw network access it needs, reading the router's existing Wi-Fi config instead of keeping its own. Its status shows on the Mesh page in Nyx, our admin interface for OpenWrt.
