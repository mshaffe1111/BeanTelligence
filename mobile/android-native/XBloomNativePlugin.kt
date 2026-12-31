package app.beantelligence.studio

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.nfc.NdefRecord
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.tech.Ndef
import android.nfc.tech.NfcV
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import app.beantelligence.studio.ble.CoffeeGearBleManager
import app.beantelligence.studio.ble.XBloomBleManager
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets
import java.util.zip.ZipInputStream
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Capacitor Plugin exposing Native Android Bluetooth LE (TRANSPORT_LE + MTU 185) and
 * Native Android NfcAdapter Reader Mode (NDEF + raw ISO-15693 NfcV blocks) to BeanTelligence.
 */
@CapacitorPlugin(
    name = "XBloomNative",
    permissions = [
        Permission(
            alias = "ble",
            strings = [
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_CONNECT,
            ],
        ),
        Permission(
            alias = "location",
            strings = [Manifest.permission.ACCESS_FINE_LOCATION],
        ),
    ],
)
class XBloomNativePlugin : Plugin() {
    companion object {
        private const val PREFS_OTA = "beantelligence_ota"
        private const val KEY_OTA_PATH = "active_ota_path"
        private const val KEY_OTA_BUILD_ID = "active_ota_build_id"
        private const val KEY_APK_VERSION_CODE = "apk_version_code"
        private const val DEFAULT_OTA_BUNDLE_URL =
            "https://mshaffe1111.github.io/BeanTelligence/beantelligence-ota-bundle.zip"
        private const val MAX_OTA_BYTES = 50L * 1024L * 1024L

        private val NDEF_URI_PREFIXES = arrayOf(
            "",
            "http://www.",
            "https://www.",
            "http://",
            "https://",
            "tel:",
            "mailto:",
            "ftp://anonymous:anonymous@",
            "ftp://ftp.",
            "ftps://",
            "sftp://",
            "smb://",
            "nfs://",
            "ftp://",
            "dav://",
            "news:",
            "telnet://",
            "imap:",
            "rtsp://",
            "urn:",
            "pop:",
            "sip:",
            "sips:",
            "tftp:",
            "btspp://",
            "btl2cap://",
            "btgoep://",
            "tcpobex://",
            "irdaobex://",
            "file://",
            "urn:epc:id:",
            "urn:epc:tag:",
            "urn:epc:pat:",
            "urn:epc:raw:",
            "urn:epc:",
            "urn:nfc:",
        )
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val mainHandler = Handler(Looper.getMainLooper())
    private var bleManager: XBloomBleManager? = null
    private var gearBleManager: CoffeeGearBleManager? = null
    @Volatile private var nfcScanning = false

    override fun load() {
        super.load()
        restorePersistedOtaBundleIfValid()
    }

    @Suppress("DEPRECATION")
    private fun getCurrentApkVersionCode(): Long {
        return try {
            val pm = context.packageManager
            val pkg = context.packageName
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
            } else {
                pm.getPackageInfo(pkg, 0)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                info.longVersionCode
            } else {
                info.versionCode.toLong()
            }
        } catch (_: Throwable) {
            0L
        }
    }

    private fun restorePersistedOtaBundleIfValid() {
        val prefs = context.getSharedPreferences(PREFS_OTA, Context.MODE_PRIVATE)
        val currentVersionCode = getCurrentApkVersionCode()
        val savedVersionCode = prefs.getLong(KEY_APK_VERSION_CODE, -1L)

        // Installing a newer .APK resets OTA cleanly so fresh native + bundled assets take precedence
        if (savedVersionCode != currentVersionCode) {
            prefs.edit()
                .remove(KEY_OTA_PATH)
                .remove(KEY_OTA_BUILD_ID)
                .putLong(KEY_APK_VERSION_CODE, currentVersionCode)
                .apply()
            File(context.filesDir, "ota").deleteRecursively()
            return
        }

        val activePath = prefs.getString(KEY_OTA_PATH, null)?.trim() ?: ""
        if (activePath.isNotEmpty() && File(activePath, "index.html").isFile) {
            mainHandler.post {
                try {
                    bridge?.setServerBasePath(activePath)
                } catch (_: Throwable) {
                    // Fall back silently to bundled assets if bridge refuses path
                }
            }
        }
    }

    @PluginMethod
    fun applyOtaUpdate(call: PluginCall) {
        val bundleUrl = call.getString("bundleUrl")?.trim().orEmpty().ifEmpty { DEFAULT_OTA_BUNDLE_URL }
        val rawBuildId = call.getString("buildId")?.trim().orEmpty()
        val safeBuildId = rawBuildId
            .replace(Regex("[^A-Za-z0-9._-]"), "_")
            .take(64)
            .ifEmpty { "ota_${System.currentTimeMillis()}" }

        scope.launch {
            val tempZip = File(context.cacheDir, "beantelligence-ota-$safeBuildId.zip")
            val otaRoot = File(context.filesDir, "ota")
            val targetDir = File(otaRoot, safeBuildId)
            try {
                // 1. Download zip bundle over HTTPS with strict timeout & size cap
                val conn = (URL(bundleUrl).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 15_000
                    readTimeout = 30_000
                    instanceFollowRedirects = true
                    requestMethod = "GET"
                    setRequestProperty("Cache-Control", "no-store")
                }
                try {
                    val code = conn.responseCode
                    if (code !in 200..299) {
                        throw IllegalStateException("OTA download failed with HTTP $code")
                    }
                    conn.inputStream.use { input ->
                        FileOutputStream(tempZip).use { output ->
                            val buf = ByteArray(16 * 1024)
                            var total = 0L
                            while (true) {
                                val read = input.read(buf)
                                if (read <= 0) break
                                total += read
                                if (total > MAX_OTA_BYTES) {
                                    throw IllegalStateException("OTA bundle exceeded safety size limit.")
                                }
                                output.write(buf, 0, read)
                            }
                        }
                    }
                } finally {
                    conn.disconnect()
                }

                // 2. Extract into filesDir/ota/<safeBuildId> with strict Zip-Slip protection
                if (targetDir.exists()) targetDir.deleteRecursively()
                targetDir.mkdirs()
                val canonicalRoot = targetDir.canonicalPath + File.separator

                ZipInputStream(BufferedInputStream(FileInputStream(tempZip))).use { zis ->
                    val buf = ByteArray(16 * 1024)
                    var entry = zis.nextEntry
                    while (entry != null) {
                        val destFile = File(targetDir, entry.name)
                        val destCanonical = destFile.canonicalPath
                        if (!destCanonical.startsWith(canonicalRoot) && destCanonical != targetDir.canonicalPath) {
                            throw SecurityException("Blocked unsafe OTA archive entry: ${entry.name}")
                        }
                        if (entry.isDirectory) {
                            destFile.mkdirs()
                        } else {
                            destFile.parentFile?.mkdirs()
                            FileOutputStream(destFile).use { fos ->
                                while (true) {
                                    val count = zis.read(buf)
                                    if (count <= 0) break
                                    fos.write(buf, 0, count)
                                }
                            }
                        }
                        zis.closeEntry()
                        entry = zis.nextEntry
                    }
                }

                // 3. Verify integrity (both index.html and version.json must exist)
                if (!File(targetDir, "index.html").isFile || !File(targetDir, "version.json").isFile) {
                    targetDir.deleteRecursively()
                    val ret = JSObject()
                    ret.put("ok", false)
                    ret.put("error", "Downloaded OTA bundle missing index.html or version.json")
                    call.resolve(ret)
                    return@launch
                }

                // 4. Persist active OTA path and prune older OTA directories
                val currentVersionCode = getCurrentApkVersionCode()
                val prefs = context.getSharedPreferences(PREFS_OTA, Context.MODE_PRIVATE)
                prefs.edit()
                    .putString(KEY_OTA_PATH, targetDir.absolutePath)
                    .putString(KEY_OTA_BUILD_ID, safeBuildId)
                    .putLong(KEY_APK_VERSION_CODE, currentVersionCode)
                    .commit()

                otaRoot.listFiles()?.forEach { sibling ->
                    if (sibling.name != safeBuildId) {
                        sibling.deleteRecursively()
                    }
                }

                // 5. Switch Capacitor live server base path on UI thread (preserving https://localhost storage!)
                mainHandler.post {
                    try {
                        bridge?.setServerBasePath(targetDir.absolutePath)
                        val ret = JSObject()
                        ret.put("ok", true)
                        ret.put("buildId", safeBuildId)
                        call.resolve(ret)
                    } catch (err: Exception) {
                        val ret = JSObject()
                        ret.put("ok", false)
                        ret.put("error", err.message ?: "setServerBasePath failed")
                        call.resolve(ret)
                    }
                }
            } catch (err: Throwable) {
                targetDir.deleteRecursively()
                val ret = JSObject()
                ret.put("ok", false)
                ret.put("error", err.message ?: "OTA bundle download or extraction failed.")
                call.resolve(ret)
            } finally {
                tempZip.delete()
            }
        }
    }

    @PluginMethod
    fun resetOtaUpdate(call: PluginCall) {
        val prefs = context.getSharedPreferences(PREFS_OTA, Context.MODE_PRIVATE)
        prefs.edit()
            .remove(KEY_OTA_PATH)
            .remove(KEY_OTA_BUILD_ID)
            .apply()
        File(context.filesDir, "ota").deleteRecursively()
        val ret = JSObject()
        ret.put("ok", true)
        call.resolve(ret)
    }

    private fun toJsArray(items: List<String>): JSArray {
        val arr = JSArray()
        for (item in items) {
            arr.put(item)
        }
        return arr
    }

    private fun ensureBleManager(): XBloomBleManager {
        val existing = bleManager
        if (existing != null) return existing
        val created = XBloomBleManager(
            context = context.applicationContext,
            onNotifyHex = { hex ->
                val data = JSObject()
                data.put("hex", hex)
                notifyListeners("xbloomNotify", data)
            },
            onStateChange = { state, error, diagLog ->
                val data = JSObject()
                data.put("state", state)
                if (error != null) data.put("error", error)
                data.put("diagLog", toJsArray(diagLog))
                notifyListeners("xbloomState", data)
            },
        )
        bleManager = created
        return created
    }

    private fun ensureGearBleManager(): CoffeeGearBleManager {
        val existing = gearBleManager
        if (existing != null) return existing
        val created = CoffeeGearBleManager(
            context = context.applicationContext,
            onScaleRawHex = { hex ->
                val data = JSObject()
                data.put("hex", hex)
                notifyListeners("bleScaleRaw", data)
            },
            onScaleStateChange = { state, error ->
                val data = JSObject()
                data.put("state", state)
                if (error != null) data.put("error", error)
                notifyListeners("bleScaleState", data)
            },
        )
        gearBleManager = created
        return created
    }

    private fun hasBlePermissions(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            getPermissionState("ble") == PermissionState.GRANTED
        } else {
            getPermissionState("location") == PermissionState.GRANTED
        }
    }

    @PluginMethod
    fun connect(call: PluginCall) {
        if (!hasBlePermissions()) {
            val alias = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) "ble" else "location"
            requestPermissionForAlias(alias, call, "blePermissionCallback")
            return
        }
        runConnect(call)
    }

    @PermissionCallback
    private fun blePermissionCallback(call: PluginCall) {
        if (!hasBlePermissions()) {
            val ret = JSObject()
            ret.put("ok", false)
            ret.put("connected", false)
            ret.put("error", "Bluetooth permission denied. Allow Nearby Devices permission for BeanTelligence in Android Settings.")
            call.resolve(ret)
            return
        }
        when (call.methodName) {
            "readDiFluidR2" -> runReadDiFluidR2(call)
            "connectScale" -> runConnectScale(call)
            else -> runConnect(call)
        }
    }

    private fun runConnect(call: PluginCall) {
        val timeoutMs = call.getInt("timeoutMs", 12000)?.toLong() ?: 12000L
        val mgr = ensureBleManager()
        scope.launch {
            val result = mgr.connectSuspend(timeoutMs)
            val ret = JSObject()
            ret.put("ok", result.ok)
            ret.put("connected", result.connected)
            ret.put("deviceId", result.deviceId)
            ret.put("deviceName", result.deviceName)
            ret.put("mtu", result.mtu)
            ret.put("notifyActive", result.notifyActive)
            ret.put("diagLog", toJsArray(result.diagLog))
            if (result.error != null) ret.put("error", result.error)
            call.resolve(ret)
        }
    }

    @PluginMethod
    fun writeFrame(call: PluginCall) {
        val hex = call.getString("hex") ?: ""
        val waitAck = call.getBoolean("waitAck", false) ?: false
        val timeoutMs = call.getInt("timeoutMs", 3500)?.toLong() ?: 3500L
        val mgr = ensureBleManager()
        scope.launch {
            val ret = JSObject()
            try {
                val ok = mgr.writeFrameSuspend(hex, waitAck, timeoutMs)
                ret.put("ok", ok)
            } catch (err: Throwable) {
                ret.put("ok", false)
                ret.put("error", err.message ?: "Native BLE writeFrame failed.")
            }
            call.resolve(ret)
        }
    }

    @PluginMethod
    fun disconnect(call: PluginCall) {
        val mgr = bleManager
        if (mgr == null) {
            val ret = JSObject()
            ret.put("ok", true)
            call.resolve(ret)
            return
        }
        scope.launch {
            mgr.disconnectSuspend()
            val ret = JSObject()
            ret.put("ok", true)
            call.resolve(ret)
        }
    }

    @PluginMethod
    fun getStatus(call: PluginCall) {
        val mgr = bleManager
        val ret = JSObject()
        ret.put("connected", mgr?.isConnected() ?: false)
        ret.put("deviceId", mgr?.getDeviceId() ?: "")
        ret.put("deviceName", mgr?.getDeviceName() ?: "")
        ret.put("diagLog", toJsArray(mgr?.getDiagSnapshot() ?: emptyList()))
        call.resolve(ret)
    }

    @PluginMethod
    fun readDiFluidR2(call: PluginCall) {
        if (!hasBlePermissions()) {
            val alias = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) "ble" else "location"
            requestPermissionForAlias(alias, call, "blePermissionCallback")
            return
        }
        runReadDiFluidR2(call)
    }

    private fun runReadDiFluidR2(call: PluginCall) {
        val timeoutMs = call.getInt("timeoutMs", 12000)?.toLong() ?: 12000L
        val mgr = ensureGearBleManager()
        scope.launch {
            val result = mgr.readDiFluidR2Suspend(timeoutMs)
            val ret = JSObject()
            ret.put("ok", result.ok)
            ret.put("deviceName", result.deviceName)
            if (result.tdsPct != null) ret.put("tdsPct", result.tdsPct)
            if (result.tempC != null) ret.put("tempC", result.tempC)
            ret.put("zeroCheck", result.zeroCheck)
            if (result.error != null) ret.put("error", result.error)
            call.resolve(ret)
        }
    }

    @PluginMethod
    fun connectScale(call: PluginCall) {
        if (!hasBlePermissions()) {
            val alias = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) "ble" else "location"
            requestPermissionForAlias(alias, call, "blePermissionCallback")
            return
        }
        runConnectScale(call)
    }

    private fun runConnectScale(call: PluginCall) {
        val timeoutMs = call.getInt("timeoutMs", 10000)?.toLong() ?: 10000L
        val mgr = ensureGearBleManager()
        scope.launch {
            val result = mgr.connectScaleSuspend(timeoutMs)
            val ret = JSObject()
            ret.put("ok", result.ok)
            ret.put("deviceName", result.deviceName)
            if (result.error != null) ret.put("error", result.error)
            call.resolve(ret)
        }
    }

    @PluginMethod
    fun disconnectScale(call: PluginCall) {
        val mgr = gearBleManager
        if (mgr == null) {
            val ret = JSObject()
            ret.put("ok", true)
            call.resolve(ret)
            return
        }
        scope.launch {
            mgr.disconnectScaleSuspend()
            val ret = JSObject()
            ret.put("ok", true)
            call.resolve(ret)
        }
    }

    @PluginMethod
    fun tareScale(call: PluginCall) {
        val mgr = gearBleManager
        if (mgr == null) {
            val ret = JSObject()
            ret.put("ok", false)
            call.resolve(ret)
            return
        }
        scope.launch {
            val ok = mgr.tareScaleSuspend()
            val ret = JSObject()
            ret.put("ok", ok)
            call.resolve(ret)
        }
    }

    @PluginMethod
    fun startNfcScan(call: PluginCall) {
        val act = activity
        val ret = JSObject()
        if (act == null) {
            ret.put("ok", false)
            ret.put("error", "Android activity unavailable for NFC reader.")
            call.resolve(ret)
            return
        }
        val adapter = NfcAdapter.getDefaultAdapter(act)
        if (adapter == null) {
            ret.put("ok", false)
            ret.put("error", "NFC hardware is not present on this device.")
            call.resolve(ret)
            return
        }
        if (!adapter.isEnabled) {
            ret.put("ok", false)
            ret.put("error", "NFC is disabled in Android Settings. Turn on NFC and retry.")
            call.resolve(ret)
            return
        }

        val flags =
            NfcAdapter.FLAG_READER_NFC_V or
                NfcAdapter.FLAG_READER_NFC_A or
                NfcAdapter.FLAG_READER_NFC_B or
                NfcAdapter.FLAG_READER_NFC_F

        act.runOnUiThread {
            try {
                nfcScanning = true
                adapter.enableReaderMode(act, { tag -> handleDiscoveredTag(tag) }, flags, Bundle())
                ret.put("ok", true)
            } catch (err: Throwable) {
                nfcScanning = false
                ret.put("ok", false)
                ret.put("error", err.message ?: "Failed to enable Android NFC reader mode.")
            }
            call.resolve(ret)
        }
    }

    @PluginMethod
    fun stopNfcScan(call: PluginCall) {
        disableNfcReaderMode()
        val ret = JSObject()
        ret.put("ok", true)
        call.resolve(ret)
    }

    private fun disableNfcReaderMode() {
        val act = activity ?: return
        if (!nfcScanning) return
        nfcScanning = false
        act.runOnUiThread {
            try {
                NfcAdapter.getDefaultAdapter(act)?.disableReaderMode(act)
            } catch (_: Throwable) {
                // Ignore disableReaderMode errors during pause/destroy
            }
        }
    }

    private fun handleDiscoveredTag(tag: Tag) {
        val uidBytes = tag.id ?: ByteArray(0)
        val uidFormatted = uidBytes.joinToString(":") { b -> "%02X".format(b.toInt() and 0xFF) }
        val recordsJson = JSArray()
        var rawBlocksHex = ""

        // 1. Read NDEF message if tag carries NDEF records
        try {
            val ndef = Ndef.get(tag)
            if (ndef != null) {
                val msg = ndef.cachedNdefMessage ?: try {
                    ndef.connect()
                    ndef.ndefMessage
                } finally {
                    try {
                        ndef.close()
                    } catch (_: Throwable) {
                        // Ignore close failure
                    }
                }
                if (msg != null) {
                    for (rec in msg.records) {
                        recordsJson.put(serializeNdefRecord(rec))
                    }
                }
            }
        } catch (_: Throwable) {
            // Fall through to raw ISO-15693 NfcV block read
        }

        // 2. If NDEF had 0 payload records, read raw ISO-15693 NfcV blocks 0..27 directly
        if (recordsJson.length() == 0 && uidBytes.isNotEmpty()) {
            val nfcv = NfcV.get(tag)
            if (nfcv != null) {
                val out = ByteArrayOutputStream()
                try {
                    nfcv.connect()
                    for (blockIdx in 0..27) {
                        val cmd = ByteArray(2 + uidBytes.size + 1)
                        cmd[0] = 0x22.toByte() // High data rate + addressed flag
                        cmd[1] = 0x20.toByte() // ISO-15693 Read Single Block
                        System.arraycopy(uidBytes, 0, cmd, 2, uidBytes.size)
                        cmd[2 + uidBytes.size] = blockIdx.toByte()
                        val resp = try {
                            nfcv.transceive(cmd)
                        } catch (_: Throwable) {
                            break
                        }
                        if (resp == null || resp.size <= 1 || resp[0].toInt() != 0x00) {
                            break
                        }
                        out.write(resp, 1, resp.size - 1)
                    }
                } catch (_: Throwable) {
                    // Preserve any partial block data read before transceive ended
                } finally {
                    try {
                        nfcv.close()
                    } catch (_: Throwable) {
                        // Ignore NfcV close error
                    }
                }
                val rawBytes = out.toByteArray()
                if (rawBytes.isNotEmpty()) {
                    rawBlocksHex = bytesToHex(rawBytes)
                }
            }
        }

        disableNfcReaderMode()

        val payload = JSObject()
        payload.put("uid", uidFormatted)
        payload.put("records", recordsJson)
        if (rawBlocksHex.isNotEmpty()) {
            payload.put("rawBlocksHex", rawBlocksHex)
        }
        notifyListeners("xbloomNfcTag", payload)
    }

    private fun serializeNdefRecord(record: NdefRecord): JSObject {
        val obj = JSObject()
        val payload = record.payload ?: ByteArray(0)
        val tnf = record.tnf
        val typeBytes = record.type ?: ByteArray(0)

        when {
            tnf == NdefRecord.TNF_WELL_KNOWN && typeBytes.contentEquals(NdefRecord.RTD_URI) -> {
                obj.put("recordType", "url")
                if (payload.isNotEmpty()) {
                    val prefixCode = payload[0].toInt() and 0xFF
                    val prefix = if (prefixCode < NDEF_URI_PREFIXES.size) NDEF_URI_PREFIXES[prefixCode] else ""
                    val rest = String(payload, 1, payload.size - 1, StandardCharsets.UTF_8)
                    val fullBytes = (prefix + rest).toByteArray(StandardCharsets.UTF_8)
                    obj.put("dataHex", bytesToHex(fullBytes))
                } else {
                    obj.put("dataHex", "")
                }
            }
            tnf == NdefRecord.TNF_WELL_KNOWN && typeBytes.contentEquals(NdefRecord.RTD_TEXT) -> {
                obj.put("recordType", "text")
                if (payload.isNotEmpty()) {
                    val langLen = payload[0].toInt() and 0x3F
                    val textStart = minOf(payload.size, 1 + langLen)
                    val textBytes = payload.copyOfRange(textStart, payload.size)
                    obj.put("dataHex", bytesToHex(textBytes))
                } else {
                    obj.put("dataHex", "")
                }
            }
            tnf == NdefRecord.TNF_MIME_MEDIA -> {
                obj.put("recordType", "mime")
                obj.put("mediaType", String(typeBytes, StandardCharsets.US_ASCII))
                obj.put("dataHex", bytesToHex(payload))
            }
            tnf == NdefRecord.TNF_ABSOLUTE_URI -> {
                obj.put("recordType", "absolute-url")
                obj.put("dataHex", bytesToHex(payload))
            }
            tnf == NdefRecord.TNF_EXTERNAL_TYPE -> {
                obj.put("recordType", String(typeBytes, StandardCharsets.UTF_8).ifEmpty { "external" })
                obj.put("dataHex", bytesToHex(payload))
            }
            else -> {
                obj.put("recordType", "unknown")
                obj.put("dataHex", bytesToHex(payload))
            }
        }
        return obj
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

    override fun handleOnPause() {
        disableNfcReaderMode()
        super.handleOnPause()
    }

    override fun handleOnDestroy() {
        disableNfcReaderMode()
        bleManager?.dispose()
        bleManager = null
        gearBleManager?.dispose()
        gearBleManager = null
        scope.cancel()
        super.handleOnDestroy()
    }
}
