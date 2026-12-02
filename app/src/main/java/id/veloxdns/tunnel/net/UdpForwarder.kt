package id.veloxdns.tunnel.net

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress

class UdpForwarder(
    private val listenPort: Int = 7300,
    private val bufferBytes: Int = 8192
) {
    private var socket: DatagramSocket? = null
    private var job: Job? = null

    fun start(scope: CoroutineScope) {
        stop()
        job = scope.launch(Dispatchers.IO) {
            try {
                val s = DatagramSocket(listenPort, InetAddress.getByName("127.0.0.1"))
                socket = s
                val reusableBuf = ByteArray(bufferBytes)
                val packet = DatagramPacket(reusableBuf, reusableBuf.size)
                while (isActive) {
                    s.receive(packet)
                    packet.length = reusableBuf.size
                }
            } catch (_: Exception) {
                // Socket ditutup saat tunnel berhenti
            }
        }
    }

    fun stop() {
        job?.cancel()
        job = null
        try {
            socket?.close()
        } catch (_: Exception) {
            // Abaikan error penutupan
        }
        socket = null
    }
}
