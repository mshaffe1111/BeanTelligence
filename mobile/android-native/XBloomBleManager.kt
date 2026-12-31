package app.beantelligence.studio.ble

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.os.Build
import android.os.ParcelUuid
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Native Android Kotlin BLE Manager for xBloom Studio & Original (Realtek RTL8762x SoC).
 *
 * Uses explicit BluetoothDevice.TRANSPORT_LE (2) and requestMtu(185) so Pixel & Android 13-16
 * devices bypass Chromium WebBLE's TRANSPORT_AUTO ATT deadlock completely.
 */
@SuppressLint("MissingPermission")
class XBloomBleManager(
    private val context: Context,
    private val onNotifyHex: (String) -> Unit,
    private val onStateChange: (state: String, error: String?, diagLog: List<String>) -> Unit,
) {
    data class ConnectResult(
        val ok: Boolean,
        val connected: Boolean,
        val deviceId: String,
        val deviceName: String,
        val mtu: Int,
        val notifyActive: Boolean,
        val diagLog: List<String>,
        val error: String? = null,
    )

    private data class ScannedXBloomDevice(
        val device: BluetoothDevice,
        val resolvedName: String,
    )

    companion object {
        val SERVICE_UUID: UUID = UUID.fromString("0000e0ff-3c17-d293-8e48-14fe2e4da212")
        val SERVICE_UUID_SIG_ALT: UUID = UUID.fromString("0000e0ff-0000-1000-8000-00805f9b34fb")
        val CCCD_UUID: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")

        // Verified golden HCI snoop frames (CRC-16/KERMIT)
        private const val FRAME_HANDSHAKE_8100_HEX = "580101a41f1400000001b900000001000000bdd1"
        private const val FRAME_STATUS_8022_HEX = "580101561f0c00000001c015"
        private const val TARGET_MTU = 185
        private const val MAX_DIAG_ENTRIES = 120
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val gattOpMutex = Mutex()
    private val diagEntries = CopyOnWriteArrayList<String>()

    @Volatile private var gatt: BluetoothGatt? = null
    @Volatile private var writeChar: BluetoothGattCharacteristic? = null
    @Volatile private var notifyChar: BluetoothGattCharacteristic? = null
    @Volatile private var negotiatedMtu: Int = 23
    @Volatile private var isConnectedFlag: Boolean = false
    @Volatile private var activeDeviceId: String = ""
    @Volatile private var activeDeviceName: String = ""
    @Volatile private var closingIntentionally: Boolean = false

    @Volatile private var connectDeferred: CompletableDeferred<Boolean>? = null
    @Volatile private var disconnectDeferred: CompletableDeferred<Boolean>? = null
    @Volatile private var mtuDeferred: CompletableDeferred<Int>? = null
    @Volatile private var servicesDeferred: CompletableDeferred<Boolean>? = null
    @Volatile private var descriptorDeferred: CompletableDeferred<Boolean>? = null
    @Volatile private var charWriteDeferred: CompletableDeferred<Boolean>? = null
    @Volatile private var handshakeAckDeferred: CompletableDeferred<Boolean>? = null

    private fun addDiag(message: String) {
        diagEntries.add(message)
        while (diagEntries.size > MAX_DIAG_ENTRIES) {
            diagEntries.removeAt(0)
        }
    }

    fun getDiagSnapshot(): List<String> = diagEntries.toList()

    fun isConnected(): Boolean = isConnectedFlag && gatt != null

    fun getDeviceId(): String = activeDeviceId

    fun getDeviceName(): String = activeDeviceName

    private fun isXBloomCandidate(
        device: BluetoothDevice?,
        serviceUuids: List<ParcelUuid>?,
        advName: String? = null,
    ): Boolean {
        val candidateNames = listOfNotNull(advName, device?.name)
            .map { it.trim().uppercase() }
            .filter { it.isNotEmpty() }
        if (
            candidateNames.any { name ->
                name.startsWith("XBLOOM") ||
                    name.startsWith("TBDX") ||
                    name.startsWith("J15") ||
                    name.startsWith("J20")
            }
        ) {
            return true
        }
        if (serviceUuids != null) {
            for (pu in serviceUuids) {
                val u = pu.uuid
                if (u == SERVICE_UUID || u == SERVICE_UUID_SIG_ALT) return true
                val lower = u.toString().lowercase()
                if (lower.startsWith("0000e0ff-")) return true
            }
        }
        return false
    }

    private suspend fun scanForXBloomDevice(
        bluetoothManager: BluetoothManager,
        adapter: BluetoothAdapter,
        scanTimeoutMs: Long,
    ): ScannedXBloomDevice {
        val connectedGatt = try {
            bluetoothManager.getConnectedDevices(BluetoothProfile.GATT)
        } catch (_: Throwable) {
            emptyList()
        }
        val connectedSummary = if (connectedGatt.isEmpty()) {
            "none"
        } else {
            connectedGatt.joinToString(", ") { d -> "${d.name ?: "unnamed"}(${d.address})" }
        }
        addDiag("OS GATT connected devices: $connectedSummary")

        val scanner: BluetoothLeScanner? = adapter.bluetoothLeScanner
        var foundDevice: ScannedXBloomDevice? = null

        if (scanner != null) {
            val foundDeferred = CompletableDeferred<ScannedXBloomDevice?>()
            val callback = object : ScanCallback() {
                override fun onScanResult(callbackType: Int, result: ScanResult?) {
                    val dev = result?.device ?: return
                    val svcUuids = result.scanRecord?.serviceUuids
                    val advName = result.scanRecord?.deviceName?.trim().orEmpty()
                    if (isXBloomCandidate(dev, svcUuids, advName) && !foundDeferred.isCompleted) {
                        val resolved = advName.ifEmpty { (dev.name ?: "").trim() }.ifEmpty { "XBLOOM" }
                        addDiag("BLE scan matched $resolved (${dev.address}) RSSI=${result.rssi}")
                        foundDeferred.complete(ScannedXBloomDevice(dev, resolved))
                    }
                }

                override fun onScanFailed(errorCode: Int) {
                    addDiag("BLE scan failed errorCode=$errorCode")
                    if (!foundDeferred.isCompleted) {
                        foundDeferred.complete(null)
                    }
                }
            }

            val settings = ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build()

            try {
                addDiag("Starting LOW_LATENCY BLE scan (${scanTimeoutMs}ms)")
                scanner.startScan(null, settings, callback)
                foundDevice = withTimeoutOrNull(scanTimeoutMs) { foundDeferred.await() }
            } finally {
                try {
                    scanner.stopScan(callback)
                } catch (_: Throwable) {
                    // Ignore stopScan errors if Bluetooth adapter turned off
                }
                delay(200)
            }
        }

        if (foundDevice == null) {
            val osHeld = connectedGatt.firstOrNull { isXBloomCandidate(it, null, null) }
            if (osHeld != null) {
                val resolved = (osHeld.name ?: "").trim().ifEmpty { "XBLOOM" }
                addDiag("Scan missed advertising; reusing OS-connected GATT device $resolved (${osHeld.address})")
                foundDevice = ScannedXBloomDevice(osHeld, resolved)
            }
        }

        return foundDevice
            ?: throw IllegalStateException(
                "No xBloom brewer found in BLE scan. Confirm xBloom is awake and close the official xBloom app."
            )
    }

    private val gattCallback = object : BluetoothGattCallback() {
        override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) {
            addDiag("onConnectionStateChange status=$status newState=$newState")
            if (status != BluetoothGatt.GATT_SUCCESS) {
                isConnectedFlag = false
                writeChar = null
                notifyChar = null
                try {
                    g.close()
                } catch (_: Throwable) {
                    // Ignore close error
                }
                if (gatt === g) gatt = null
                connectDeferred?.complete(false)
                disconnectDeferred?.complete(true)
                if (!closingIntentionally) {
                    onStateChange("ERROR", "Android GATT connection error (status=$status)", getDiagSnapshot())
                }
                return
            }

            if (newState == BluetoothProfile.STATE_CONNECTED) {
                isConnectedFlag = true
                connectDeferred?.complete(true)
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                isConnectedFlag = false
                writeChar = null
                notifyChar = null
                try {
                    g.close()
                } catch (_: Throwable) {
                    // Ignore close error
                }
                if (gatt === g) gatt = null
                connectDeferred?.complete(false)
                disconnectDeferred?.complete(true)
                if (!closingIntentionally) {
                    onStateChange("DISCONNECTED", null, getDiagSnapshot())
                }
            }
        }

        override fun onMtuChanged(g: BluetoothGatt, mtu: Int, status: Int) {
            addDiag("onMtuChanged mtu=$mtu status=$status")
            if (status == BluetoothGatt.GATT_SUCCESS && mtu >= 23) {
                negotiatedMtu = mtu
            }
            mtuDeferred?.complete(negotiatedMtu)
        }

        override fun onServicesDiscovered(g: BluetoothGatt, status: Int) {
            addDiag("onServicesDiscovered status=$status services=${g.services.size}")
            servicesDeferred?.complete(status == BluetoothGatt.GATT_SUCCESS)
        }

        override fun onDescriptorWrite(g: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
            addDiag("onDescriptorWrite uuid=${descriptor.uuid} status=$status")
            descriptorDeferred?.complete(status == BluetoothGatt.GATT_SUCCESS)
        }

        override fun onCharacteristicWrite(
            g: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            status: Int,
        ) {
            charWriteDeferred?.complete(status == BluetoothGatt.GATT_SUCCESS)
        }

        override fun onCharacteristicChanged(
            g: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            value: ByteArray,
        ) {
            handleIncomingNotify(value)
        }

        @Deprecated("Deprecated in Android API 33")
        @Suppress("DEPRECATION")
        override fun onCharacteristicChanged(
            g: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
        ) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                val value = characteristic.value ?: return
                handleIncomingNotify(value)
            }
        }
    }

    private fun handleIncomingNotify(bytes: ByteArray) {
        if (bytes.isEmpty()) return
        handshakeAckDeferred?.let { def ->
            if (!def.isCompleted) def.complete(true)
        }
        onNotifyHex(bytesToHex(bytes))
    }

    suspend fun connectSuspend(timeoutMs: Long = 12_000L): ConnectResult {
        disconnectSuspend()
        diagEntries.clear()
        closingIntentionally = false
        negotiatedMtu = 23

        val bluetoothManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            ?: return ConnectResult(false, false, "", "", 23, false, getDiagSnapshot(), "BluetoothManager unavailable.")
        val adapter = bluetoothManager.adapter
            ?: return ConnectResult(false, false, "", "", 23, false, getDiagSnapshot(), "Bluetooth adapter unavailable.")
        if (!adapter.isEnabled) {
            return ConnectResult(false, false, "", "", 23, false, getDiagSnapshot(), "Bluetooth is turned off. Enable Bluetooth and retry.")
        }

        val scanBudget = (timeoutMs * 0.45).toLong().coerceIn(3000L, 6500L)
        val scanned = try {
            scanForXBloomDevice(bluetoothManager, adapter, scanBudget)
        } catch (err: Throwable) {
            addDiag("Scan error: ${err.message}")
            return ConnectResult(false, false, "", "", 23, false, getDiagSnapshot(), err.message ?: "Scan failed.")
        }

        val device = scanned.device
        activeDeviceId = device.address ?: "xbloom-native"
        activeDeviceName = scanned.resolvedName.ifEmpty { (device.name ?: "XBLOOM").trim().ifEmpty { "XBLOOM" } }

        return try {
            gattOpMutex.withLock {
                // 1. Connect via explicit BluetoothDevice.TRANSPORT_LE (2)
                val connDef = CompletableDeferred<Boolean>()
                connectDeferred = connDef
                addDiag("Connecting GATT via TRANSPORT_LE to $activeDeviceName ($activeDeviceId)")
                val newGatt = device.connectGatt(
                    context,
                    false,
                    gattCallback,
                    BluetoothDevice.TRANSPORT_LE,
                ) ?: throw IllegalStateException("connectGatt returned null.")
                gatt = newGatt

                val connectedOk = withTimeout(6000L) { connDef.await() }
                connectDeferred = null
                if (!connectedOk) {
                    throw IllegalStateException("GATT TRANSPORT_LE connect failed.")
                }
                // Realtek RTL8762x post-connect settle before MTU exchange
                delay(150)

                // 2. Request MTU 185 (3s timeout)
                val mtuDef = CompletableDeferred<Int>()
                mtuDeferred = mtuDef
                if (newGatt.requestMtu(TARGET_MTU)) {
                    negotiatedMtu = withTimeoutOrNull(3000L) { mtuDef.await() } ?: negotiatedMtu
                }
                mtuDeferred = null
                addDiag("Negotiated ATT MTU=$negotiatedMtu")
                delay(100)

                // 3. Discover services (5s timeout) and locate FFE1/FFE2 by 16-bit short UUID
                val svcDef = CompletableDeferred<Boolean>()
                servicesDeferred = svcDef
                if (!newGatt.discoverServices()) {
                    throw IllegalStateException("discoverServices() failed to start.")
                }
                val discoveredOk = withTimeout(5000L) { svcDef.await() }
                servicesDeferred = null
                if (!discoveredOk) {
                    throw IllegalStateException("GATT service discovery failed.")
                }

                var foundWrite: BluetoothGattCharacteristic? = null
                var foundNotify: BluetoothGattCharacteristic? = null
                for (service in newGatt.services) {
                    val su = service.uuid.toString().lowercase()
                    if (su.startsWith("00001800-") || su.startsWith("00001801-") || su == "12a24d2e-fe14-488e-93d2-173cffe00000") {
                        continue
                    }
                    for (ch in service.characteristics) {
                        val cu = ch.uuid.toString().lowercase()
                        if (foundWrite == null && cu.startsWith("0000ffe1-")) {
                            foundWrite = ch
                        } else if (foundNotify == null && cu.startsWith("0000ffe2-")) {
                            foundNotify = ch
                        }
                    }
                }
                writeChar = foundWrite
                    ?: throw IllegalStateException("xBloom write characteristic 0xFFE1 not found.")
                notifyChar = foundNotify
                addDiag("Resolved FFE1=${foundWrite.uuid}, FFE2=${foundNotify?.uuid ?: "none"}")
                delay(120)

                // 4. Enable FFE2 CCCD notifications (4s timeout)
                var notifyOk = false
                if (foundNotify != null) {
                    newGatt.setCharacteristicNotification(foundNotify, true)
                    val cccd = foundNotify.getDescriptor(CCCD_UUID)
                    if (cccd != null) {
                        val descDef = CompletableDeferred<Boolean>()
                        descriptorDeferred = descDef
                        val started = writeDescriptorCompat(
                            newGatt,
                            cccd,
                            BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE,
                        )
                        if (started) {
                            notifyOk = withTimeoutOrNull(4000L) { descDef.await() } ?: false
                            addDiag("FFE2 CCCD notify write ok=$notifyOk")
                        }
                        descriptorDeferred = null
                        delay(150)
                    }
                }

                // 5. Verified session handshake: 8100 ([185, 1]) -> 800ms ACK wait -> 350ms -> 8022 -> 250ms
                val ackDef = CompletableDeferred<Boolean>()
                handshakeAckDeferred = ackDef
                writeFrameUnlocked(hexToBytes(FRAME_HANDSHAKE_8100_HEX), waitAck = false, timeoutMs = 3500L)
                val acked = withTimeoutOrNull(800L) { ackDef.await() } ?: false
                handshakeAckDeferred = null
                addDiag("8100 handshake sent (ack=$acked)")

                delay(350)
                writeFrameUnlocked(hexToBytes(FRAME_STATUS_8022_HEX), waitAck = false, timeoutMs = 3500L)
                addDiag("8022 status query sent")
                delay(250)

                onStateChange("CONNECTED", null, getDiagSnapshot())
                ConnectResult(
                    ok = true,
                    connected = true,
                    deviceId = activeDeviceId,
                    deviceName = activeDeviceName,
                    mtu = negotiatedMtu,
                    notifyActive = notifyOk,
                    diagLog = getDiagSnapshot(),
                )
            }
        } catch (err: Throwable) {
            addDiag("Connect pipeline failed: ${err.message}")
            disconnectSuspend()
            ConnectResult(
                ok = false,
                connected = false,
                deviceId = activeDeviceId,
                deviceName = activeDeviceName,
                mtu = negotiatedMtu,
                notifyActive = false,
                diagLog = getDiagSnapshot(),
                error = err.message ?: "Native BLE connection failed.",
            )
        }
    }

    suspend fun writeFrameSuspend(hex: String, waitAck: Boolean = false, timeoutMs: Long = 3500L): Boolean {
        val bytes = hexToBytes(hex)
        if (bytes.isEmpty()) return true
        return gattOpMutex.withLock {
            writeFrameUnlocked(bytes, waitAck, timeoutMs)
        }
    }

    private suspend fun writeFrameUnlocked(bytes: ByteArray, waitAck: Boolean, timeoutMs: Long): Boolean {
        val activeGatt = gatt ?: throw IllegalStateException("xBloom GATT is not connected.")
        val ch = writeChar ?: throw IllegalStateException("xBloom FFE1 characteristic missing.")
        val maxChunk = minOf(100, maxOf(20, negotiatedMtu - 3))
        val supportsNoResp =
            (ch.properties and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0
        val writeType = if (!waitAck && supportsNoResp) {
            BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
        } else {
            BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
        }

        var offset = 0
        while (offset < bytes.size) {
            val end = minOf(offset + maxChunk, bytes.size)
            val chunk = bytes.copyOfRange(offset, end)
            val writeDef = CompletableDeferred<Boolean>()
            charWriteDeferred = writeDef
            val started = writeCharacteristicCompat(activeGatt, ch, chunk, writeType)
            if (!started) {
                charWriteDeferred = null
                throw IllegalStateException("Android writeCharacteristic returned false at offset=$offset.")
            }
            val writeResult = withTimeoutOrNull(timeoutMs) { writeDef.await() }
            val ok = writeResult ?: false
            charWriteDeferred = null
            if (!ok) {
                val reason = if (writeResult == null) "HCI write timeout (${timeoutMs}ms)" else "GATT write rejected"
                addDiag("tx fail offset=$offset ($reason)")
                throw IllegalStateException("Android FFE1 characteristic write failed at offset=$offset ($reason).")
            }
            offset = end
            if (offset < bytes.size) {
                delay(25)
            }
        }
        return true
    }

    suspend fun disconnectSuspend() {
        closingIntentionally = true
        val activeGatt = gatt
        if (activeGatt != null) {
            val discDef = CompletableDeferred<Boolean>()
            disconnectDeferred = discDef
            try {
                activeGatt.disconnect()
            } catch (_: Throwable) {
                // Ignore disconnect failure on dead link
            }
            withTimeoutOrNull(2000L) { discDef.await() }
            disconnectDeferred = null
            try {
                activeGatt.close()
            } catch (_: Throwable) {
                // Ignore close failure
            }
        }
        gatt = null
        writeChar = null
        notifyChar = null
        isConnectedFlag = false
        closingIntentionally = false
    }

    fun dispose() {
        closingIntentionally = true
        try {
            gatt?.disconnect()
            gatt?.close()
        } catch (_: Throwable) {
            // Ignore cleanup errors
        }
        gatt = null
        writeChar = null
        notifyChar = null
        isConnectedFlag = false
        scope.cancel()
    }

    @Suppress("DEPRECATION")
    private fun writeDescriptorCompat(
        activeGatt: BluetoothGatt,
        descriptor: BluetoothGattDescriptor,
        value: ByteArray,
    ): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            activeGatt.writeDescriptor(descriptor, value) == BluetoothGatt.GATT_SUCCESS
        } else {
            descriptor.value = value
            activeGatt.writeDescriptor(descriptor)
        }
    }

    @Suppress("DEPRECATION")
    private fun writeCharacteristicCompat(
        activeGatt: BluetoothGatt,
        characteristic: BluetoothGattCharacteristic,
        value: ByteArray,
        writeType: Int,
    ): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            activeGatt.writeCharacteristic(characteristic, value, writeType) == BluetoothGatt.GATT_SUCCESS
        } else {
            characteristic.writeType = writeType
            characteristic.value = value
            activeGatt.writeCharacteristic(characteristic)
        }
    }

    private fun hexToBytes(hex: String): ByteArray {
        val clean = hex.replace(Regex("[^0-9a-fA-F]"), "")
        val count = clean.length / 2
        val out = ByteArray(count)
        for (i in 0 until count) {
            out[i] = clean.substring(i * 2, i * 2 + 2).toInt(16).toByte()
        }
        return out
    }

    private fun bytesToHex(bytes: ByteArray): String {
        val sb = StringBuilder(bytes.size * 2)
        for (b in bytes) {
            val v = b.toInt() and 0xFF
            sb.append("0123456789abcdef"[v ushr 4])
            sb.append("0123456789abcdef"[v and 0x0F])
        }
        return sb.toString()
    }
}
