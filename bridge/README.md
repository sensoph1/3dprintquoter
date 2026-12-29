# 3DPrintCompanion — Bambu LAN Live Status Bridge (Phase 1)

A tiny read-only Node.js daemon that connects to your Bambu Lab printers over local LAN MQTT (`port 8883`) and syncs live print progress, remaining minutes, nozzle/bed temps, layer count, and AMS tray colors to your **3DPrintCompanion** Print Queue via Supabase Realtime.

> **Bambu Handy Compatible:** Because Phase 1 only reads status over local MQTT, you do **not** need to disable Bambu Cloud or Bambu Handy on your phone.

---

## 1. Run the Supabase Migration (One Time)

Run the SQL in [`supabase/migrations/20260401_printer_live_status.sql`](../supabase/migrations/20260401_printer_live_status.sql) in your Supabase Dashboard **SQL Editor** (or via `supabase db push`).

## 2. Install Dependencies

```bash
cd bridge
npm install
```

## 3. Configure `.env` and `printers.json`

```bash
cp .env.example .env
cp printers.example.json printers.json
```

1. Edit `bridge/.env`:
   - `SUPABASE_URL` & `SUPABASE_ANON_KEY` (same values as your root `.env` file)
   - `BRIDGE_EMAIL` & `BRIDGE_PASSWORD` (your normal 3DPrintCompanion login)
2. Find your printer details on the Bambu touchscreen under **Settings → LAN Only Mode**:
   - **IP Address** (e.g. `192.168.1.50`) — tip: set a DHCP reservation in your router so the IP doesn't change!
   - **Access Code** (8 characters)
   - **Serial Number** *(optional — leave `""` blank and the bridge will auto-detect it from the printer's local TLS certificate!)*
3. Open **Print Queue → Schedule Rules** in the web app to see each printer's exact **`printerId`**, and put it in `bridge/printers.json`.

*(Both `bridge/.env` and `bridge/printers.json` are gitignored so your credentials and access codes are never committed.)*

## 4. Test Run

```bash
npm start
```

You should see:
```text
[15:30:01] [SUPABASE] Authenticated as you@example.com (...)
[15:30:02] [Bambu Lab A1 #1] Connected to 192.168.1.50:8883
[15:30:02] [Bambu Lab A1 #1] Subscribed to device/.../report
[15:30:03] [Bambu Lab A1 #1] State -> RUNNING | 42% | 95m left | giftbox.gcode.3mf
```

Open **Print Queue** in your browser — your printer card will now show a pulsing green **LIVE** status strip with real-time temps, layers, AMS colors, and synced finish ETAs!

## 5. Auto-Start on Linux Boot (`systemd` user service)

```bash
mkdir -p ~/.config/systemd/user
cp bambu-bridge.service.example ~/.config/systemd/user/bambu-bridge.service
# (Optional) Edit ExecStart if `which node` is not on /usr/bin/env PATH (e.g., nvm)
systemctl --user daemon-reload
systemctl --user enable --now bambu-bridge.service
loginctl enable-linger "$USER"
```

Check status & logs anytime:
```bash
systemctl --user status bambu-bridge.service
journalctl --user -u bambu-bridge.service -f
```
