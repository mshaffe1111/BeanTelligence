# xBloom BLE & NFC Hardware Protocol Specification

This specification documents the hardware-verified Bluetooth Low Energy (BLE) wire protocol and NFC recipe card / share-payload formats implemented in `src/app/hardware/xbloomBle.ts` and `src/app/hardware/xbloomNfc.ts`.

It covers both **xBloom Studio (J15)** and **xBloom Original (J20/TBDx)** brewers and reflects live Android HCI snoop captures (firmware `V12.0D.500`), physical brewer verification, and W3C Web Bluetooth / Web NFC browser constraints.

---

## 1. BLE GATT Structure & Service Discovery

### Primary Custom Service & Characteristics

- **Primary Service UUID:** `0000e0ff-3c17-d293-8e48-14fe2e4da212`
- **Advertised Device Name Prefix:** `XBLOOM` (for example `XBLOOM ABC123`)

| Characteristic | Vendor UUID (Studio / J15) | SIG Short Alias (Original / Bridge) | Properties | Role |
| :--- | :--- | :--- | :--- | :--- |
| `FFE1` | `0000ffe1-3c17-d293-8e48-14fe2e4da212` | `0000ffe1-0000-1000-8000-00805f9b34fb` | Write Without Response (`ATT 0x52` ONLY) | Primary command channel (Host -> Brewer; rejects `ATT 0x12`) |
| `FFE2` | `0000ffe2-3c17-d293-8e48-14fe2e4da212` | `0000ffe2-0000-1000-8000-00805f9b34fb` | Notify | Telemetry, ACK, knob readback (`8105..8109`), & machine-top NFC scan (`40501`) |
| `FFE3` | `0000ffe3-3c17-d293-8e48-14fe2e4da212` | `0000ffe3-0000-1000-8000-00805f9b34fb` | Auxiliary (NOT readable) | Reserved by firmware — NEVER issue `gatt.read(0xFFE3)` |

### Targeted Single-Service Discovery First (`BT-184`)

After `gatt.connect()` completes, wait **`350 ms`** universally (Windows WinRT, Android, macOS) so LL connection parameters & MTU settle. Then call `server.getPrimaryService(PRIMARY_SVC)` (`0000e0ff-3c17-d293-8e48-14fe2e4da212`) FIRST and resolve its characteristics (`FFE1`, `FFE2`). If `FFE1` is found on `PRIMARY_SVC`, return immediately **without** calling `server.getPrimaryServices()` or probing the other 10 UUIDs — avoiding the 15-request GATT discovery storm that wedges `FFE2` CCCD on `XBLOOM` Studio units. Only fall back to `SHORT_FFE0_SVC` -> full optional service enumeration if `PRIMARY_SVC` is absent.

### Optional Service Discovery List

Web Bluetooth requires declaring every optional service UUID at `requestDevice()` time so secondary GATT services remain accessible:

- `0000e0ff-3c17-d293-8e48-14fe2e4da212` (primary vendor `E0FF`)
- `0000e0ff-0000-1000-8000-00805f9b34fb` (SIG `E0FF`)
- `0000ffe0-0000-1000-8000-00805f9b34fb` (SIG `FFE0`)
- `0000ffe0-3c17-d293-8e48-14fe2e4da212` (vendor `FFE0`)
- `0000ffe5-0000-1000-8000-00805f9b34fb` (split `FFE5`)
- `0000fff0-0000-1000-8000-00805f9b34fb` (shared `FFF0`)
- `0000ff00-0000-1000-8000-00805f9b34fb` (`FF00`)
- `12a24d2e-fe14-488e-93d2-173ce0ff0000` (byte-reversed `E0FF`)
- `12a24d2e-fe14-488e-93d2-173cffe00000` (OTA service, explicitly skipped during command characteristic discovery)
- `0000180a-0000-1000-8000-00805f9b34fb` (Device Information, fallback `0x2A26` firmware read probe)
- `0000180f-0000-1000-8000-00805f9b34fb` (Battery Service)

---

## 2. Binary Wire Frame Format

All multi-byte integers are **little-endian** unless explicitly noted.

### Host -> Brewer Command Frame (`FFE1`)

```text
Offset  Size    Field        Value
0       1 B     Header       0x58 (ASCII 'X')
1       1 B     Device ID    0x01
2       1 B     Frame Type   0x01 (Type 1: int32 args or recipe blob) | 0x02 (Type 2: raw hex mode/slot payload)
3       2 B     Command      uint16 LE command opcode
5       4 B     Total Len    uint32 LE = 12 + payload.length
9       1 B     Sub-Type     0x01
10      N B     Payload      Command arguments (N * uint32 LE for Type 1 int args, or raw bytes)
10+N    2 B     CRC16        CRC-16/KERMIT (u16 LE) over bytes [0 .. 10+N-1]
```

### CRC-16/KERMIT Checksum

- **Polynomial:** `0x8408` (bit-reversed CCITT `0x1021`)
- **Initial Value:** `0x0000`
- **Final XOR:** `0x0000`
- **Byte Order:** `[crc & 0xFF, (crc >>> 8) & 0xFF]` (little-endian)

Legacy `0x58 0x42` xBloom Original telemetry frames use **CRC-16/MODBUS** (polynomial `0xA001`, initial value `0xFFFF`, little-endian).

### Verified Command Opcodes & Golden HCI Snoop Vectors

| Opcode (Dec) | Hex | Type | Name | Verified Golden Frame (Hex) |
| :--- | :--- | :--- | :--- | :--- |
| `8100` | `0x1FA4` | `0x01` | Session Wake / MTU Handshake (`[185, 1]`) | `580101a41f1400000001b900000001000000bdd1` |
| `8022` | `0x1F56` | `0x01` | Back to Home / Standby Query (`[]`) | `580101561f0c00000001c015` |
| `8102` | `0x1FA6` | `0x01` | Bypass Water + Dose (`[0, 0, doseG]`, e.g. `16g`) | `580101a61f1800000001000000000000000010000000088c` |
| `8104` | `0x1FA8` | `0x01` | Set Cup Weight Range (`[f32(max), f32(min)]`, e.g. `200, 80`) | `580101a81f1400000001000048430000a0422a0f` |
| `8001` | `0x1F41` | `0x01` | Load Recipe Blob (Whole Bean / Grinder ON) | `580101411f...` |
| `8004` | `0x1F44` | `0x01` | Load Recipe Blob (Pre-Ground / Grinder OFF) | `580101441f...` |
| `8002` | `0x1F42` | `0x01` | Execute Armed Recipe Brew (`[]`) | `580101421f0c000000017fcf` |
| `8012` | `0x1F4C` | `0x01` | Quit Grinder Screen -> Home | `5801014c1f0c00000001...` |
| `8013` | `0x1F4D` | `0x01` | Quit Brewer Screen -> Home | `5801014d1f0c000000018bd6` |
| `8014` | `0x1F4E` | `0x01` | Exit Scale Screen -> Home | `5801014e1f0c00000001...` |
| `8017` | `0x1F51` | `0x01` | Quit Armed Recipe Prompt -> Home | `580101511f0c00000001...` |
| `8500` | `0x2134` | `0x01` | Integrated Scale Tare / Zero (`[]`) | `58010134210c00000001...` |
| `40518` | `0x9E46` | `0x01` | Pause Full Brew (or confirm `awaiting_confirm` state) | `580101469e0c00000001...` |
| `40519` | `0x9E47` | `0x01` | Stop / Cancel Full Brew | `580101479e0c00000001...` |
| `40524` | `0x9E4C` | `0x01` | Resume Paused Brew | `5801014c9e0c00000001...` |
| `11511` | `0x2CF7` | `0x02` | Mode Switch: Pro (`00000000`) | `580102f72c1000000001000000002a90` |
| `11511` | `0x2CF7` | `0x02` | Mode Switch: Auto/Easy (`91327856`) | `580102f72c100000000191327856ff58` |

---

## 3. Armed Brew Sequence & Recipe Blob Encoding

### 4-Frame Recipe Load Sequence (`pushRecipe`)

1. **`8100` Handshake:** `[185, 1]` wakes the brewer display and activates the BLE link.
2. **`8102` Bypass + Dose:** `[0, 0, doseG]` sends dose grams (`5..25g`, fixed `15g` for `xpod`) so scale calibration stays aligned.
3. **`8104` Set Cup Range:** `[floatBits(cupMax), floatBits(cupMin)]`:
   - `omni2` with `doseG <= 18`: `cupMax = 110.0`, `cupMin = 90.0`
   - `xpod`, `third_party`, `tea`, or `doseG > 18`: `cupMax = 200.0`, `cupMin = 80.0`
4. **`8001` (Grinder ON) or `8004` (Grinder OFF):** Encoded recipe blob.
5. **`8002` Execute (`startBrew`):** Starts the armed recipe. If the machine parks at `activity === 30` (`0x1E` awaiting confirm) with active `FFE2` notifications, send `40518` once to confirm start.

### Recipe Blob Binary Layout

```text
[partsLen (1 B)] [pour blocks (partsLen B)] [grindWire (1 B)] [ratioX10 (1 B)]
```

Each pour emits one or more 4-byte dispense substeps (volumes `> 127 mL` split into `127 mL` chunks + remainder) followed by a 4-byte timing block:

- **Dispense substep (4 bytes):**
  - `byte[0]`: volume in mL (`1..127`)
  - `byte[1]`: wire temperature (`20` for Room Temp / `<= 30 C`, `98` for Boiling / `>= 95.5 C`, otherwise clamped integer `40..95 C`)
  - `byte[2]`: pour pattern (`0 = center`, `1 = circular / ring / river`, `2 = spiral`)
  - `byte[3]`: vibration bitmask (`0 = off`, `1 = before`, `2 = after`, `3 = both`; forced `0` for `third_party` dripper or agitation lock)
- **Timing block (4 bytes):**
  - `byte[0]`: `(256 - pauseSec) & 0xFF` (`pauseSec` clamped `0..59`; `0` encodes as `0x00`)
  - `byte[1]`: `0x00`
  - `byte[2]`: first pour with non-center pattern sets `rpmWire` (`60..120` step `10` on Studio, `90` on Original, `0x00` when pre-ground); subsequent pours use `0x00`
  - `byte[3]`: flow rate x 10 (`30..35`, representing `3.0..3.5 mL/s`)
- **Tail bytes (2 bytes):**
  - `grindWire`: `0xFE` when pre-ground / grinder OFF; otherwise `1..80` (Studio) or `1..30` (Original)
  - `ratioX10`: `Math.round(ratio * 10) & 0xFF` chosen via float32 consistency gating so `trunc(f32(f32(ratioX10)/10) * dose) === trunc(prod + 0.5)` and pour volumes sum strictly to `targetTotal`, preventing firmware error `8204`.

---

## 4. Brewer -> Host Telemetry (`FFE2`) & Error Refusal Bits

Device notifications use `58 02 07 [cmd u16le] [totalLen u32le] [status 0xC1|0xC2] [payload] [crc16Kermit u16le]`. Because BLE notifications can be split or coalesced across MTU boundaries, `createXBloomStreamAssembler()` maintains a 1024-byte ring buffer synced on `0x58` and `totalLen`.

### Decoded Notification Opcodes

| Opcode | Name | Payload Decode |
| :--- | :--- | :--- |
| `20501` / `10507` | Live Scale Weight | `float32 LE` at `payload[0..3]` (grams, ~100 ms interval) |
| `40523` | Dispensed Water | `float32 LE` at `payload[0..3]` in microliters (`uL / 1000 = mL`) |
| `40510` | Active Pour Index | `uint32 LE` at `payload[0..3]` (0-indexed pour step) |
| `40501` | Machine-Top NFC Pod Scan (`NOTIFY_PODS`) | Null-padded ASCII `XID` (`e.g. VER001`, `SAU012`) pushed immediately when a physical card/xPod is tapped on top of the xBloom machine |
| `8105` | Live Grind Size Knob | `uint32 LE` (`1..80`) |
| `8106` | Live Burr RPM Knob | `uint32 LE` (`60..120`) |
| `8108` | Live Temp Knob | `uint32 LE` (`39..96` °C, or `103..204` °F converted via `round((r - 32) / 1.8)`) |
| `8109` | Live Ratio Knob | `float32 LE` (`5.0..25.0`) |
| `8023` | Machine Activity (`payload[0]`) | `0x01=home/idle`, `0x02=grinder`, `0x03=brewer`, `0x04/05=scale`, `0x0C=no_water`, `0x0F=no_beans`, `0x10/0x23/0x3B=pouring`, `0x1D=idle`, `0x1E=armed`, `0x1F=paused/armed`, `0x22=grinding`, `0x24=done`, `0x41=auto/done` |
| `40521` | Machine Info | ASCII `serial[0..12]`, `hwModel[13..18]`, `fwVersion[19..28]`, `waterEnough=payload[33] !== 0`, `grindSizeCurrent=payload[37]-30`, `mode=(payload[51..54]=='91327856'?'auto':'pro')` |
| `40522` | Water Low Alert | `payload[0] === 0` -> `no_water` error |
| `40517` | Hopper Empty | `no_beans` error |
| `8204` | Invalid Ratio | `recipe_rejected` error |
| `9003` / `40506` | Grinding Started | `stage = 'grinding'` |
| `40507` / `9005` / `40511` | Pouring Active | `stage = 'pouring'` |
| `40515` / `9009` / `9010` | Brew Paused | `stage = 'paused'` |
| `40516` / `9011` | Brew Resumed | `stage = 'pouring'` |
| `40512` / `40513` | Brew Complete / Standby | `stage = 'done'` / `stage = 'idle'` |
| `9007` | Scale Tared | `tared = true` |

### 24-Bit Refusal Mask (`payload[12..14]` Big-Endian)

When `payload.length >= 16`, `rawErr = (payload[12] << 16) | (payload[13] << 8) | payload[14]`:

- `0x000040`: `no_water`
- `0x000800` / `0x001000`: `not_on_home_screen` (triggers one automatic `QUIT_*` recovery + retry)
- `0x100000`: `not_ready`
- `0x200000`: `restore_incomplete`
- `0x400000`: `recipe_rejected`
- `0x800000` or `0x000100..0x080000`: `machine_busy`

---

## 5. Cross-Platform Web Bluetooth Transport Hardening (`BT-184`)

1. **Serialized GATT Operation Mutex (`createGattOpQueue`):** Every GATT write and CCCD subscription runs strictly sequentially with inter-op spacing (`40 ms` default) and bounded timeouts so Chromium never throws `GATT operation already in progress`.
2. **Universal `350 ms` Post-Connect Settle + Targeted `0xE0FF` Discovery:** Waits `350 ms` after `gatt.connect()` (and after any `resetConnection()`) across Windows WinRT, Android, and macOS, then resolves `PRIMARY_SVC` (`0xE0FF`) directly without hammering `getPrimaryServices()`.
3. **Clean `FFE2` Subscribe + Retry-Once + Paced Fallback (Zero Suicide Probes):**
   - Waits `150 ms` post-discovery, calls `startNotifications(FFE2)` (`6000 ms` timeout), and settles `300 ms` on success.
   - If attempt 1 times out, performs ONE clean `resetConnection(700 ms)` + targeted `PRIMARY_SVC` re-discovery and retries `startNotifications(FFE2)` once (`4000 ms`).
   - If attempt 2 still fails, performs one clean `resetConnection(600 ms)` + targeted re-discovery and runs in `notifyMode: "paced"` over `FFE1` (`without-response`).
   - **NEVER** calls `gatt.read(0xFFE3)` (not readable; drops the link) and **NEVER** sends `writeValueWithResponse` (`ATT 0x12`) to `0xFFE1` (rejected by firmware).
4. **Verified `0xA4` (`8100`) -> `0x56` (`8022`) Session Handshake & `1200 ms` Pre-Push Settle:** Sends `8100` (`[185, 1]`) via `ATT 0x52`, waits `400 ms`, then sends `8022` (`BACK_TO_HOME`) so the machine exits its post-connect transitional state and emits `40521`/`8023`. `pushRecipe()` ensures `>= 1200 ms` elapsed after `8022` before arming `8102 -> 8104 -> 8001/8004`.
5. **Strict `<= 20 B` Standalone ATT `0x52` Chunking:** Every frame longer than 20 bytes (`8102` is 24 B; `8001`/`8004` are 47+ B) is sliced into standalone `ArrayBuffer`-backed `Uint8Array` chunks (`byteOffset === 0`, `byteLength <= 20`) sent via `writeValueWithoutResponse` (`ATT 0x52`).

---

## 6. xBloom NFC Recipe Cards & Universal Share Payloads

### Physical ISO-15693 Card Byte Layout

Factory xBloom recipe cards and xPods store recipe data in ISO-15693 4-byte blocks:

```text
Bytes 0..31    32-byte hardware-bound signature hash (blocks 0..7, bound to tag UID)
Bytes 32..38   7-byte ASCII XID (zero-padded right)
Byte 39        ((defaultTeaCups - 1) << 4) | cupType  (0=xPod, 1=Other, 2=Omni, 3=Tea)
Byte 40        pourCount << 3  (each pour is 8 bytes)
Bytes 41..     pourCount * 8 bytes:
                 [0] volumeMl
                 [1] tempC (20=RT, 98=BP, 40..95)
                 [2] pattern (0=centered, 1=circular, 2=spiral)
                 [3] agitation (0=off, 1=before, 2=after, 3=both)
                 [4] (256 - pauseSeconds) & 0xFF (0x00 = 0s)
                 [5] (waitMinutes << 5) | (pourIndex == 0 ? doseG & 0x1F : 0)
                 [6] pourIndex == 0 ? grindRPM (60..120) : 0x00
                 [7] flowRate * 10 (30..35)
Byte 41+8P     rawGrindByte: 41 (0x29) = grinder OFF; else grindSize = rawGrindByte + 40
Byte 42+8P     ratio (integer 1:ratio)
Byte 43+8P     CRC-8/MAXIM-DOW checksum over bytes [0 .. 42+8P] (poly 0x31 reflected 0x8C, init 0x00)
```

### W3C Web NFC (`window.NDEFReader`) vs. Physical Card Reality

- On **Android Chrome**, `window.NDEFReader` reads NDEF-formatted tags (`url`, `text`, `mime`, `external`, `absolute-url`, `smart-poster`) and exposes `event.serialNumber` (tag UID).
- Browser Web NFC does **not** expose raw ISO-15693 `NfcV` block transceive commands (`0x20`/`0x23`) for non-NDEF factory cards.
- `src/app/hardware/xbloomNfc.ts` & `src/app/viewModelBuilder.ts` handle **all** cases cleanly (`BT-185`):
  1. Logs full `[NFC:hex]` record metadata + raw bytes for every scan (`url`, `text`, `mime`, `external`, `unknown`, or `0`-record ISO-15693).
  2. Uses permissive `XBRecipeWriterPlus` decoding (allowing low-bit flags in `data[40]`, `cupLow <= 4`, `tempByte === 0 -> "RT"`, `ratio 1..60`, and sliding offsets `0..16` across leading NDEF/TLV wrappers), built-in Partner Roaster 3-letter XID Prefix resolution (`VER`, `ONY`, `SEY`, `BLK`, `SAU`, etc.), and `tRecipeDetailOfPods.thtml` (`adaptedModel: 2 -> 1`) cloud metadata enrichment.
  3. On a first-time unbound physical ISO-15693 tag (such as `UID E6:2C:AA:DC:02:3C:77:E0` returning `recordType: "unknown"` / `0B`), switches `activeMethodId` to `'xbloom'`, sets `pendingNfcUid`, and permanently binds that physical UID into `beantelligence-xbloom-cards-v1` the instant the user taps the card on top of their connected xBloom (`FFE2` `cmd 40501` bi-directional readback), snaps a card label photo, imports an XID/Share URL, or saves the coffee on `#/entry`.
  4. Provides `parseXBloomSharePayload(input)` for **iOS Safari, Desktop, and Android** covering xBloom share links (`https://share-h5.xbloom.com/?id=...`), cloud `recipeVo` JSON, `XBRecipeWriterPlus` JSON, plain JSON recipes, raw physical NFC card hex dumps, raw BLE recipe blob hex, and `2..8` char XID codes.

---

## 7. Native Android Capacitor APK Architecture (`BT-197`, Realtek `RTL8762x`)

### Why Pixel + Android Chrome WebBLE Can Stall on `XBLOOM`

`XBLOOM` units (for example `XBLOOM 67V093`) use a **Realtek `RTL8762x`** BLE / Dual-Mode SoC. Chromium's Android Web Bluetooth backend (`ChromeBluetoothDevice.java`) calls the 3-argument `device.connectGatt(context, false, callback)` (`TRANSPORT_AUTO = 0`) without `BluetoothDevice.TRANSPORT_LE = 2` and without negotiating `requestMtu(185)`. On Pixel devices paired with `RTL8762x`, `TRANSPORT_AUTO` can resolve cached `0xE0FF` GATT services in `~125 ms` while stalling every over-the-air `ATT` CCCD write and `0xFFE1` command write.

### Dual-Layer Solution (`WebBLE Hardening` + `Native Kotlin APK`)

1. **Android Chrome WebBLE Hardening (`src/app/hardware/xbloomBle.ts`):**
   - `resetConnection()` never calls `stopNotifications()` on a wedged characteristic, suppresses false `gattserverdisconnected` teardown during reset, awaits the disconnect event (`<= 1200 ms`), waits `1800 ms` on Android before reconnecting, waits `450 ms` post-connect, and waits `600 ms` post-discovery + `220 ms` on uncached characteristics before subscribing `0xFFE2`.
   - When Android Chrome still blocks `ATT` writes at Step `4b/4`, surfaces `lastErrorCode: "gatt_att_blocked"` with direct steps and the 1-tap `BeanTelligence-Android.apk` download link.
2. **Native Kotlin `XBloomBleManager.kt` + `XBloomNativePlugin.kt` (`mobile/android-native/`):**
   - Packaged under Capacitor 6 (`appId: "app.beantelligence.studio"`, `compileSdk 35`, `targetSdk 35`) and built automatically by `.github/workflows/deploy.yml` (`build-android-apk`).
   - Runs `LOW_LATENCY` BLE scan (with fallback to OS-held GATT devices) -> `stopScan` + `200 ms` -> `device.connectGatt(context, false, callback, BluetoothDevice.TRANSPORT_LE)` -> `requestMtu(185)` -> `discoverServices()` -> `0xFFE2` CCCD notify -> `8100` (`[185, 1]`) -> `8022` status query under a serialized Kotlin `Mutex`.
   - Auto-selected transparently by `createXBloomBleClient()` whenever `Capacitor.isNativePlatform()` exposes `Capacitor.Plugins.XBloomNative`.
3. **Native Android `NfcAdapter` ISO-15693 `NfcV` Reader (`XBloomNativePlugin.kt` & `src/app/hardware/xbloomNfc.ts`):**
   - Uses `NfcAdapter.enableReaderMode` (`FLAG_READER_NFC_V | NFC_A | NFC_B | NFC_F`) to read NDEF records AND, when a factory card has `0` NDEF records, directly transceives addressed ISO-15693 `Read Single Block` (`0x22 0x20 <uid> <block>`) across blocks `0..27`, returning `rawBlocksHex` to `scanXBloomNfcCard()`.
   - Normalizes 1-digit hex UID bytes (for example Chrome's `5:0B:AA:DC:02:3C:77:E0` -> `05:0B:AA:DC:02:3C:77:E0`) and checks both padded and unpadded variants against the local UID card vault.
4. **1-Tap In-App Over-The-Air (`Update Now`) Live Bundle Updater (`XBloomNativePlugin.applyOtaUpdate`):**
   - `.github/workflows/deploy.yml` emits `beantelligence-ota-bundle.zip` alongside `version.json` on GitHub Pages (while excluding `.zip` and `.map` files from the APK's bundled `www/`).
   - Inside the installed Android APK, `checkForAppUpdate()` compares `getCurrentBuildId()` against `https://mshaffe1111.github.io/BeanTelligence/version.json`, downloads & Zip-Slip-safely extracts `beantelligence-ota-bundle.zip` into `filesDir/ota/<buildId>`, persists the active path in `SharedPreferences("beantelligence_ota")` (automatically clearing stale OTA paths whenever a newer APK `versionCode` is installed), and switches Capacitor live via `bridge.setServerBasePath(otaDir)` with zero `.apk` reinstall and 100% preserved `https://localhost` `localStorage`/`IndexedDB`.
