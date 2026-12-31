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
 * Native Android Kotlin BLE Manager for DiFluid R2 Extract refractometer and BLE Coffee Scales
 * (DiFluid Microbalance, Bookoo, Decent, Felicita, Timemore, Acaia).
 *
 * Uses explicit BluetoothDevice.TRANSPORT_LE (2) + requestMtu(185) so Android APK users
 * pair and read DiFluid R2 and scales directly without falling back to a web browser.
 */
@SuppressLint("MissingPermission")
class CoffeeGearBleManager(
    private val context: Context,
    private val onScaleRawHex: (String) -> Unit,
    private val onScaleStateChange: (state: String, error: String?) -> Unit,
) {
    data class R2ReadResult(
        val ok: Boolean,
        val deviceName: String,
        val tdsPct: Double? = null,
        val tempC: Double? = null,
        val zeroCheck: Boolean = false,
        val error: String? = null,
    )

    data class ScaleConnectResult(
        val ok: Boolean,
        val deviceName: String,
        val error: String? = null,
    )

    private data class ScannedGearDevice(
        val device: BluetoothDevice,
        val resolvedName: String,
    )

    private enum class ScaleProtocol {
        DIFLUID,
        DECENT,
        BOOKOO,
        FELICITA,
        GENERIC,
    }

    companion object {
        val R2_CLASSIC_SVC: UUID = UUID.fromString("000000ff-0000-1000-8000-00805f9b34fb")
        val R2_V3_SVC: UUID = UUID.fromString("0e140001-0000-1000-8000-00805f9b34fb")
        val CCCD_UUID: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
        private const val TARGET_MTU = 185

        // Verified DiFluid R2 Extract command frames (Neurobrew / sum8 checksum)
        private val CMD_R2_SET_CELSIUS = byteArrayOf(
            0xDF.toByte(), 0xDF.toByte(), 0x01, 0x00, 0x01, 0x00, 0xC0.toByte(),
        )
        private val CMD_R2_ENABLE_AUTO_NOTIFY = byteArrayOf(
            0xDF.toByte(), 0xDF.toByte(), 0x01, 0x01, 0x01, 0x01, 0xC2.toByte(),
        )
        private val CMD_R2_TRIGGER_SINGLE = byteArrayOf(
            0xDF.toByte(), 0xDF.toByte(), 0x03, 0x00, 0x00, 0xC1.toByte(),
        )

        // Coffee scale wake / tare commands
        private val CMD_SCALE_DIFLUID_AUTO = byteArrayOf(
            0xDF.toByte(), 0xDF.toByte(), 0x01, 0x01, 0x01, 0x01, 0xC2.toByte(),
        )
        private val CMD_SCALE_DIFLUID_TARE = byteArrayOf(
            0xDF.toByte(), 0xDF.toByte(), 0x03, 0x01, 0x01, 0x00, 0xC3.toByte(),
        )
        private val CMD_SCALE_DECENT_LED = byteArrayOf(0x03, 0x0A, 0x01, 0x01, 0x00, 0x01, 0x09)
        private val CMD_SCALE_DECENT_TARE = byteArrayOf(0x03, 0x0F, 0x00, 0x00, 0x00, 0x01, 0x0D)
        private val CMD_SCALE_BOOKOO_TARE = byteArrayOf(0x03, 0x0A, 0x01, 0x00, 0x00, 0x08)
        private val CMD_SCALE_FELICITA_TARE = byteArrayOf(0x54)
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val r2Mutex = Mutex()
    private val scaleMutex = Mutex()

    @Volatile private var scaleGatt: BluetoothGatt? = null
    @Volatile private var scaleWriteChar: BluetoothGattCharacteristic? = null
    @Volatile private var scaleProtocol: ScaleProtocol = ScaleProtocol.GENERIC
    @Volatile private var scaleClosingIntentionally: Boolean = false
    @Volatile private var scaleConnectDeferred: CompletableDeferred<Boolean>? = null
    @Volatile private var scaleDisconnectDeferred: CompletableDeferred<Boolean>? = null
    @Volatile private var scaleMtuDeferred: CompletableDeferred<Int>? = null
    @Volatile private var scaleServicesDeferred: CompletableDeferred<Boolean>? = null
    @Volatile private var scaleDescDeferred: CompletableDeferred<Boolean>? = null
    @Volatile private var scaleWriteDeferred: CompletableDeferred<Boolean>? = null

    private fun isDiFluidR2Candidate(
        device: BluetoothDevice?,
        serviceUuids: List<ParcelUuid>?,
        advName: String?,
    ): Boolean {
        val names = listOfNotNull(advName, device?.name)
            .map { it.trim().uppercase() }
            .filter { it.isNotEmpty() }
        // Exclude DiFluid Microbalance scale and DiFluid Omni particle analyzer
        if (names.any { it.contains("MICROBALANCE") || it.contains("OMNI") }) {
            return false
        }
        if (serviceUuids != null) {
            for (pu in serviceUuids) {
                val u = pu.uuid
                if (u == R2_CLASSIC_SVC || u == R2_V3_SVC) return true
                val lower = u.toString().lowercase()
                if (lower.startsWith("000000ff-")) return true
            }
        }
        return names.any { n ->
            n == "R2" ||
                n.startsWith("R2 ") ||
                n.startsWith("R2-") ||
                n.contains("DIFLUID R2") ||
                n.contains("DIFLUID")
        }
    }

    private fun isScaleCandidate(
        device: BluetoothDevice?,
        serviceUuids: List<ParcelUuid>?,
        advName: String?,
    ): Boolean {
        val names = listOfNotNull(advName, device?.name)
            .map { it.trim().uppercase() }
            .filter { it.isNotEmpty() }
        if (names.any { it.contains("OMNI") || it.startsWith("XBLOOM") || it == "R2" || it.contains("DIFLUID R2") }) {
            return false
        }
        if (serviceUuids != null) {
            for (pu in serviceUuids) {
                val lower = pu.uuid.toString().lowercase()
                if (
                    lower.startsWith("000000ee-") ||
                    lower.startsWith("000000dd-") ||
                    lower.startsWith("00000ffe-") ||
                    lower.startsWith("0000fff0-") ||
                    lower.startsWith("0000ffe0-") ||
                    lower.startsWith("0000181d-") ||
                    lower.startsWith("00001820-") ||
                    lower == "49535343-fe7d-4ae5-8fa9-9fafd205e455"
                ) {
                    return true
                }
            }
        }
        return names.any { n ->
            n.contains("MICROBALANCE") ||
                n.startsWith("ACAIA") ||
                n.startsWith("LUNAR") ||
                n.startsWith("PEARL") ||
                n.startsWith("PYXIS") ||
                n.startsWith("DECENT") ||
                n.startsWith("FELICITA") ||
                n.startsWith("BOOKOO") ||
                n.startsWith("TIMEMORE") ||
                n.startsWith("HIROIA") ||
                n.startsWith("SKALE") ||
                n.startsWith("EUREKA")
        }
    }

    private suspend fun scanForDevice(
        bluetoothManager: BluetoothManager,
        adapter: BluetoothAdapter,
        scanTimeoutMs: Long,
        fallbackName: String,
        matcher: (BluetoothDevice?, List<ParcelUuid>?, String?) -> Boolean,
    ): ScannedGearDevice? {
        val connectedGatt = try {
            bluetoothManager.getConnectedDevices(BluetoothProfile.GATT)
        } catch (_: Throwable) {
            emptyList()
        }

        val scanner: BluetoothLeScanner? = adapter.bluetoothLeScanner
        var found: ScannedGearDevice? = null

        if (scanner != null) {
            val foundDeferred = CompletableDeferred<ScannedGearDevice?>()
            val callback = object : ScanCallback() {
                override fun onScanResult(callbackType: Int, result: ScanResult?) {
                    val dev = result?.device ?: return
                    val svcUuids = result.scanRecord?.serviceUuids
                    val advName = result.scanRecord?.deviceName?.trim().orEmpty()
                    if (matcher(dev, svcUuids, advName) && !foundDeferred.isCompleted) {
                        val resolved = advName.ifEmpty { (dev.name ?: "").trim() }.ifEmpty { fallbackName }
                        foundDeferred.complete(ScannedGearDevice(dev, resolved))
                    }
                }

                override fun onScanFailed(errorCode: Int) {
                    if (!foundDeferred.isCompleted) foundDeferred.complete(null)
                }
            }

            val settings = ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build()

            try {
                scanner.startScan(null, settings, callback)
                found = withTimeoutOrNull(scanTimeoutMs) { foundDeferred.await() }
            } finally {
                try {
                    scanner.stopScan(callback)
                } catch (_: Throwable) {
                    // Ignore stopScan errors
                }
                delay(200)
            }
        }

        if (found == null) {
            val osHeld = connectedGatt.firstOrNull { matcher(it, null, null) }
            if (osHeld != null) {
                val resolved = (osHeld.name ?: "").trim().ifEmpty { fallbackName }
                found = ScannedGearDevice(osHeld, resolved)
            }
        }
        return found
    }

    suspend fun readDiFluidR2Suspend(timeoutMs: Long = 12_000L): R2ReadResult = r2Mutex.withLock {
        val bluetoothManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            ?: return@withLock R2ReadResult(false, "DiFluid R2", error = "BluetoothManager unavailable.")
        val adapter = bluetoothManager.adapter
            ?: return@withLock R2ReadResult(false, "DiFluid R2", error = "Bluetooth adapter unavailable.")
        if (!adapter.isEnabled) {
            return@withLock R2ReadResult(
                false,
                "DiFluid R2",
                error = "Bluetooth is turned off. Enable Bluetooth and retry.",
            )
        }

        val scanBudget = (timeoutMs * 0.42).toLong().coerceIn(3000L, 6000L)
        val scanned = scanForDevice(bluetoothManager, adapter, scanBudget, "DiFluid R2") { dev, uuids, adv ->
            isDiFluidR2Candidate(dev, uuids, adv)
        } ?: return@withLock R2ReadResult(
            false,
            "DiFluid R2",
            error = "No DiFluid R2 refractometer found nearby. Power on your R2 (close the DiFluid app) and retry.",
        )

        val deviceName = scanned.resolvedName
        val connDef = CompletableDeferred<Boolean>()
        val mtuDef = CompletableDeferred<Int>()
        val svcDef = CompletableDeferred<Boolean>()
        var descDef: CompletableDeferred<Boolean>? = null
        var writeDef: CompletableDeferred<Boolean>? = null
        val readingDef = CompletableDeferred<R2ReadResult>()

        val rxLock = Any()
        val rxBuf = ArrayList<Byte>(128)
        var latestTempC: Double? = null

        fun handleR2Incoming(bytes: ByteArray) {
            if (bytes.isEmpty() || readingDef.isCompleted) return
            synchronized(rxLock) {
                for (b in bytes) rxBuf.add(b)
                while (rxBuf.size >= 6) {
                    var syncIdx = -1
                    for (i in 0 until rxBuf.size - 1) {
                        if ((rxBuf[i].toInt() and 0xFF) == 0xDF && (rxBuf[i + 1].toInt() and 0xFF) == 0xDF) {
                            syncIdx = i
                            break
                        }
                    }
                    if (syncIdx < 0) {
                        val keepLast = (rxBuf.last().toInt() and 0xFF) == 0xDF
                        rxBuf.clear()
                        if (keepLast) rxBuf.add(0xDF.toByte())
                        return
                    }
                    if (syncIdx > 0) {
                        rxBuf.subList(0, syncIdx).clear()
                    }
                    if (rxBuf.size < 6) return

                    val func = rxBuf[2].toInt() and 0xFF
                    val cmd = rxBuf[3].toInt() and 0xFF
                    val dataLen = rxBuf[4].toInt() and 0xFF
                    val frameLen = 6 + dataLen
                    if (rxBuf.size < frameLen) return

                    var sum = 0
                    for (i in 0 until 5 + dataLen) {
                        sum = (sum + (rxBuf[i].toInt() and 0xFF)) and 0xFF
                    }
                    val expectedChecksum = rxBuf[5 + dataLen].toInt() and 0xFF
                    if (sum != expectedChecksum) {
                        rxBuf.removeAt(0)
                        continue
                    }

                    val frame = ByteArray(frameLen) { idx -> rxBuf[idx] }
                    rxBuf.subList(0, frameLen).clear()

                    if (func == 0x03 && cmd == 0xFE && dataLen >= 1) {
                        val b5 = frame[5].toInt() and 0xFF
                        val errCode = if (dataLen >= 2 && (b5 == 0x00 || b5 == 0xFE)) {
                            frame[6].toInt() and 0xFF
                        } else {
                            b5
                        }
                        val errMsg = when (errCode) {
                            0x01 -> "DiFluid R2 sample temperature is out of range. Let coffee cool slightly and retry."
                            0x02, 0x03 -> "DiFluid R2 prism well is dry. Place a cooled coffee sample drop in the dish and tap Read DiFluid R2 again."
                            else -> "DiFluid R2 reported sensor error (0x${errCode.toString(16)}). Clean prism and retry."
                        }
                        readingDef.complete(R2ReadResult(false, deviceName, tempC = latestTempC, error = errMsg))
                        return
                    }

                    if (func == 0x03 && dataLen >= 3) {
                        val pkg = frame[5].toInt() and 0xFF
                        if (pkg == 0x01) {
                            if (dataLen >= 5) {
                                val prismRaw = ((frame[6].toInt() and 0xFF) shl 8) or (frame[7].toInt() and 0xFF)
                                val tankRaw = ((frame[8].toInt() and 0xFF) shl 8) or (frame[9].toInt() and 0xFF)
                                val t = if (tankRaw == 0 && prismRaw > 0) prismRaw / 10.0 else (prismRaw + tankRaw) / 20.0
                                if (t in 0.0..100.0) {
                                    latestTempC = Math.round(t * 10.0) / 10.0
                                }
                            } else {
                                val singleRaw = ((frame[6].toInt() and 0xFF) shl 8) or (frame[7].toInt() and 0xFF)
                                if (singleRaw <= 1000) {
                                    latestTempC = Math.round(singleRaw.toDouble()) / 10.0
                                }
                            }
                            continue
                        }

                        if (pkg == 0x02 || pkg == 0x03 || pkg == 0x04) {
                            if ((pkg == 0x03 || pkg == 0x04) && (dataLen == 5 || dataLen == 6) && frame.size >= 10) {
                                val u32: Long =
                                    ((frame[6].toLong() and 0xFF) shl 24) or
                                        ((frame[7].toLong() and 0xFF) shl 16) or
                                        ((frame[8].toLong() and 0xFF) shl 8) or
                                        (frame[9].toLong() and 0xFF)
                                if (u32 in 133000L..155000L || u32 in 1330000L..1550000L) {
                                    continue
                                }
                            }
                            val tdsRaw = ((frame[6].toInt() and 0xFF) shl 8) or (frame[7].toInt() and 0xFF)
                            if (tdsRaw == 0) {
                                readingDef.complete(
                                    R2ReadResult(
                                        ok = false,
                                        deviceName = deviceName,
                                        tdsPct = 0.0,
                                        tempC = latestTempC,
                                        zeroCheck = true,
                                        error = "DiFluid R2 read 0.00% TDS (distilled water zero-check OK). Place a coffee drop to measure brew TDS.",
                                    ),
                                )
                                return
                            } else if (tdsRaw in 1..3500) {
                                val tds = Math.round(tdsRaw.toDouble()) / 100.0
                                readingDef.complete(
                                    R2ReadResult(
                                        ok = true,
                                        deviceName = deviceName,
                                        tdsPct = tds,
                                        tempC = latestTempC ?: 24.0,
                                    ),
                                )
                                return
                            }
                        }
                    }
                }
            }
        }

        val r2Callback = object : BluetoothGattCallback() {
            override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) {
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    if (!connDef.isCompleted) connDef.complete(false)
                    return
                }
                if (newState == BluetoothProfile.STATE_CONNECTED) {
                    if (!connDef.isCompleted) connDef.complete(true)
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    if (!connDef.isCompleted) connDef.complete(false)
                }
            }

            override fun onMtuChanged(g: BluetoothGatt, mtu: Int, status: Int) {
                if (!mtuDef.isCompleted) mtuDef.complete(mtu)
            }

            override fun onServicesDiscovered(g: BluetoothGatt, status: Int) {
                if (!svcDef.isCompleted) svcDef.complete(status == BluetoothGatt.GATT_SUCCESS)
            }

            override fun onDescriptorWrite(g: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
                descDef?.complete(status == BluetoothGatt.GATT_SUCCESS)
            }

            override fun onCharacteristicWrite(
                g: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                status: Int,
            ) {
                writeDef?.complete(status == BluetoothGatt.GATT_SUCCESS)
            }

            override fun onCharacteristicChanged(
                g: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                value: ByteArray,
            ) {
                handleR2Incoming(value)
            }

            @Deprecated("Deprecated in Android API 33")
            @Suppress("DEPRECATION")
            override fun onCharacteristicChanged(
                g: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
            ) {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                    val value = characteristic.value ?: return
                    handleR2Incoming(value)
                }
            }
        }

        var r2Gatt: BluetoothGatt? = null
        return@withLock try {
            val activeR2Gatt = scanned.device.connectGatt(
                context,
                false,
                r2Callback,
                BluetoothDevice.TRANSPORT_LE,
            ) ?: return@withLock R2ReadResult(false, deviceName, error = "connectGatt returned null for DiFluid R2.")
            r2Gatt = activeR2Gatt

            val connectedOk = withTimeoutOrNull(6000L) { connDef.await() } ?: false
            if (!connectedOk) {
                return@withLock R2ReadResult(false, deviceName, error = "Could not establish TRANSPORT_LE GATT link with $deviceName.")
            }
            delay(150)

            if (activeR2Gatt.requestMtu(TARGET_MTU)) {
                withTimeoutOrNull(2500L) { mtuDef.await() }
            }
            delay(100)

            if (!activeR2Gatt.discoverServices()) {
                return@withLock R2ReadResult(false, deviceName, error = "Failed to start GATT service discovery on $deviceName.")
            }
            val discoveredOk = withTimeoutOrNull(5000L) { svcDef.await() } ?: false
            if (!discoveredOk) {
                return@withLock R2ReadResult(false, deviceName, error = "GATT service discovery failed on $deviceName.")
            }
            delay(120)

            var notifyChar: BluetoothGattCharacteristic? = null
            var writeChar: BluetoothGattCharacteristic? = null
            for (svc in activeR2Gatt.services) {
                val su = svc.uuid.toString().lowercase()
                if (!su.startsWith("000000ff-") && su != R2_V3_SVC.toString() && !su.startsWith("0000ffe0-")) {
                    continue
                }
                for (ch in svc.characteristics) {
                    val cu = ch.uuid.toString().lowercase()
                    if (cu.startsWith("0000aa01-") || cu == "0e140002-0000-1000-8000-00805f9b34fb") {
                        notifyChar = ch
                        if (writeChar == null) writeChar = ch
                    } else if (cu.startsWith("0000aa02-") || cu == "0e140003-0000-1000-8000-00805f9b34fb") {
                        writeChar = ch
                    }
                }
                if (notifyChar != null && writeChar != null) break
            }

            if (notifyChar == null || writeChar == null) {
                return@withLock R2ReadResult(
                    false,
                    deviceName,
                    error = "$deviceName did not expose DiFluid R2 GATT characteristics (0xAA01/0xAA02).",
                )
            }

            activeR2Gatt.setCharacteristicNotification(notifyChar, true)
            val cccd = notifyChar.getDescriptor(CCCD_UUID)
            if (cccd != null) {
                val d = CompletableDeferred<Boolean>()
                descDef = d
                if (writeDescriptorCompat(activeR2Gatt, cccd, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)) {
                    withTimeoutOrNull(3500L) { d.await() }
                }
                descDef = null
            }
            delay(200)

            val supportsNoResp =
                (writeChar.properties and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0
            val wType = if (supportsNoResp) {
                BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
            } else {
                BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
            }
            val initSequence = listOf(
                Pair(CMD_R2_SET_CELSIUS, 120L),
                Pair(CMD_R2_ENABLE_AUTO_NOTIFY, 150L),
                Pair(CMD_R2_TRIGGER_SINGLE, 0L),
            )
            for ((cmdBytes, postDelayMs) in initSequence) {
                val w = CompletableDeferred<Boolean>()
                writeDef = w
                if (writeCharacteristicCompat(activeR2Gatt, writeChar, cmdBytes, wType)) {
                    withTimeoutOrNull(2500L) { w.await() }
                }
                writeDef = null
                if (postDelayMs > 0L) delay(postDelayMs)
            }

            withTimeoutOrNull(7500L) { readingDef.await() }
                ?: R2ReadResult(
                    false,
                    deviceName,
                    tempC = latestTempC,
                    error = "Paired with $deviceName, but no TDS reading arrived within 7.5s. Place a coffee drop in the prism dish and retry.",
                )
        } catch (err: Throwable) {
            R2ReadResult(false, deviceName, error = err.message ?: "DiFluid R2 Bluetooth read failed.")
        } finally {
            try {
                r2Gatt?.disconnect()
                r2Gatt?.close()
            } catch (_: Throwable) {
                // Ignore disconnect cleanup error
            }
        }
    }

    private val scaleCallback = object : BluetoothGattCallback() {
        override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) {
            if (status != BluetoothGatt.GATT_SUCCESS) {
                try {
                    g.close()
                } catch (_: Throwable) {
                    // Ignore close error
                }
                if (scaleGatt === g) {
                    scaleGatt = null
                    scaleWriteChar = null
                }
                scaleConnectDeferred?.complete(false)
                scaleDisconnectDeferred?.complete(true)
                if (!scaleClosingIntentionally) {
                    onScaleStateChange("ERROR", "BLE scale connection error (status=$status)")
                }
                return
            }

            if (newState == BluetoothProfile.STATE_CONNECTED) {
                scaleConnectDeferred?.complete(true)
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                try {
                    g.close()
                } catch (_: Throwable) {
                    // Ignore close error
                }
                if (scaleGatt === g) {
                    scaleGatt = null
                    scaleWriteChar = null
                }
                scaleConnectDeferred?.complete(false)
                scaleDisconnectDeferred?.complete(true)
                if (!scaleClosingIntentionally) {
                    onScaleStateChange("DISCONNECTED", null)
                }
            }
        }

        override fun onMtuChanged(g: BluetoothGatt, mtu: Int, status: Int) {
            scaleMtuDeferred?.complete(mtu)
        }

        override fun onServicesDiscovered(g: BluetoothGatt, status: Int) {
            scaleServicesDeferred?.complete(status == BluetoothGatt.GATT_SUCCESS)
        }

        override fun onDescriptorWrite(g: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
            scaleDescDeferred?.complete(status == BluetoothGatt.GATT_SUCCESS)
        }

        override fun onCharacteristicWrite(
            g: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            status: Int,
        ) {
            scaleWriteDeferred?.complete(status == BluetoothGatt.GATT_SUCCESS)
        }

        override fun onCharacteristicChanged(
            g: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            value: ByteArray,
        ) {
            if (value.isNotEmpty()) onScaleRawHex(bytesToHex(value))
        }

        @Deprecated("Deprecated in Android API 33")
        @Suppress("DEPRECATION")
        override fun onCharacteristicChanged(
            g: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
        ) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                val value = characteristic.value ?: return
                if (value.isNotEmpty()) onScaleRawHex(bytesToHex(value))
            }
        }
    }

    suspend fun connectScaleSuspend(timeoutMs: Long = 10_000L): ScaleConnectResult {
        disconnectScaleSuspend()
        scaleClosingIntentionally = false

        val bluetoothManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            ?: return ScaleConnectResult(false, "", "BluetoothManager unavailable.")
        val adapter = bluetoothManager.adapter
            ?: return ScaleConnectResult(false, "", "Bluetooth adapter unavailable.")
        if (!adapter.isEnabled) {
            return ScaleConnectResult(false, "", "Bluetooth is turned off. Enable Bluetooth and retry.")
        }

        val scanBudget = (timeoutMs * 0.5).toLong().coerceIn(3000L, 6000L)
        val scanned = scanForDevice(bluetoothManager, adapter, scanBudget, "BLE Coffee Scale") { dev, uuids, adv ->
            isScaleCandidate(dev, uuids, adv)
        } ?: return ScaleConnectResult(
            false,
            "",
            "No BLE coffee scale found nearby. Power on your scale (DiFluid Microbalance, Bookoo, Decent, Felicita, Timemore, Acaia) and retry.",
        )

        val deviceName = scanned.resolvedName
        return try {
            scaleMutex.withLock {
                val connDef = CompletableDeferred<Boolean>()
                scaleConnectDeferred = connDef
                val newGatt = scanned.device.connectGatt(
                    context,
                    false,
                    scaleCallback,
                    BluetoothDevice.TRANSPORT_LE,
                ) ?: throw IllegalStateException("connectGatt returned null for $deviceName.")
                scaleGatt = newGatt

                val connectedOk = withTimeout(6000L) { connDef.await() }
                scaleConnectDeferred = null
                if (!connectedOk) {
                    throw IllegalStateException("GATT TRANSPORT_LE connect failed for $deviceName.")
                }
                delay(150)

                val mtuDef = CompletableDeferred<Int>()
                scaleMtuDeferred = mtuDef
                if (newGatt.requestMtu(TARGET_MTU)) {
                    withTimeoutOrNull(2500L) { mtuDef.await() }
                }
                scaleMtuDeferred = null
                delay(100)

                val svcDef = CompletableDeferred<Boolean>()
                scaleServicesDeferred = svcDef
                if (!newGatt.discoverServices()) {
                    throw IllegalStateException("discoverServices() failed for $deviceName.")
                }
                val discoveredOk = withTimeout(5000L) { svcDef.await() }
                scaleServicesDeferred = null
                if (!discoveredOk) {
                    throw IllegalStateException("GATT service discovery failed for $deviceName.")
                }
                delay(120)

                var detectedProtocol = ScaleProtocol.GENERIC
                var foundWrite: BluetoothGattCharacteristic? = null

                for (svc in newGatt.services) {
                    val su = svc.uuid.toString().lowercase()
                    if (su.startsWith("00001800-") || su.startsWith("00001801-")) continue
                    when {
                        su.startsWith("000000ee-") || su.startsWith("000000dd-") -> detectedProtocol = ScaleProtocol.DIFLUID
                        su.startsWith("0000fff0-") -> detectedProtocol = ScaleProtocol.DECENT
                        su.startsWith("00000ffe-") -> detectedProtocol = ScaleProtocol.BOOKOO
                        su.startsWith("0000ffe0-") && detectedProtocol == ScaleProtocol.GENERIC ->
                            detectedProtocol = ScaleProtocol.FELICITA
                    }

                    for (ch in svc.characteristics) {
                        val props = ch.properties
                        if (
                            foundWrite == null &&
                            ((props and BluetoothGattCharacteristic.PROPERTY_WRITE) != 0 ||
                                (props and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0)
                        ) {
                            foundWrite = ch
                        }
                        if (
                            (props and BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0 ||
                            (props and BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0
                        ) {
                            newGatt.setCharacteristicNotification(ch, true)
                            val cccd = ch.getDescriptor(CCCD_UUID)
                            if (cccd != null) {
                                val d = CompletableDeferred<Boolean>()
                                scaleDescDeferred = d
                                val value = if ((props and BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0) {
                                    BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                                } else {
                                    BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
                                }
                                if (writeDescriptorCompat(newGatt, cccd, value)) {
                                    withTimeoutOrNull(2500L) { d.await() }
                                }
                                scaleDescDeferred = null
                                delay(60)
                            }
                        }
                    }
                }

                scaleProtocol = detectedProtocol
                scaleWriteChar = foundWrite

                if (foundWrite != null) {
                    when (detectedProtocol) {
                        ScaleProtocol.DIFLUID -> writeScaleCmdUnlocked(newGatt, foundWrite, CMD_SCALE_DIFLUID_AUTO)
                        ScaleProtocol.DECENT -> writeScaleCmdUnlocked(newGatt, foundWrite, CMD_SCALE_DECENT_LED)
                        else -> Unit
                    }
                }

                onScaleStateChange("CONNECTED", null)
                ScaleConnectResult(true, deviceName)
            }
        } catch (err: Throwable) {
            disconnectScaleSuspend()
            ScaleConnectResult(false, deviceName, err.message ?: "Native BLE scale connection failed.")
        }
    }

    suspend fun tareScaleSuspend(): Boolean = scaleMutex.withLock {
        val g = scaleGatt ?: return@withLock false
        val ch = scaleWriteChar ?: return@withLock false
        val cmd = when (scaleProtocol) {
            ScaleProtocol.DIFLUID -> CMD_SCALE_DIFLUID_TARE
            ScaleProtocol.DECENT -> CMD_SCALE_DECENT_TARE
            ScaleProtocol.BOOKOO -> CMD_SCALE_BOOKOO_TARE
            ScaleProtocol.FELICITA -> CMD_SCALE_FELICITA_TARE
            ScaleProtocol.GENERIC -> null
        } ?: return@withLock false
        writeScaleCmdUnlocked(g, ch, cmd)
    }

    private suspend fun writeScaleCmdUnlocked(
        g: BluetoothGatt,
        ch: BluetoothGattCharacteristic,
        bytes: ByteArray,
    ): Boolean {
        val supportsNoResp =
            (ch.properties and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0
        val wType = if (supportsNoResp) {
            BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
        } else {
            BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
        }
        val def = CompletableDeferred<Boolean>()
        scaleWriteDeferred = def
        val started = writeCharacteristicCompat(g, ch, bytes, wType)
        if (!started) {
            scaleWriteDeferred = null
            return false
        }
        val ok = withTimeoutOrNull(2500L) { def.await() } ?: false
        scaleWriteDeferred = null
        return ok
    }

    suspend fun disconnectScaleSuspend() {
        scaleClosingIntentionally = true
        val active = scaleGatt
        if (active != null) {
            val discDef = CompletableDeferred<Boolean>()
            scaleDisconnectDeferred = discDef
            try {
                active.disconnect()
            } catch (_: Throwable) {
                // Ignore disconnect failure
            }
            withTimeoutOrNull(1800L) { discDef.await() }
            scaleDisconnectDeferred = null
            try {
                active.close()
            } catch (_: Throwable) {
                // Ignore close failure
            }
        }
        scaleGatt = null
        scaleWriteChar = null
        scaleProtocol = ScaleProtocol.GENERIC
        scaleClosingIntentionally = false
    }

    fun dispose() {
        scaleClosingIntentionally = true
        try {
            scaleGatt?.disconnect()
            scaleGatt?.close()
        } catch (_: Throwable) {
            // Ignore cleanup errors
        }
        scaleGatt = null
        scaleWriteChar = null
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
