package id.veloxdns.tunnel.net

import com.jcraft.jsch.ChannelDirectTCPIP
import com.jcraft.jsch.Session
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.EOFException
import java.io.InputStream
import java.io.OutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketAddress
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

class LocalSocks5Server(
    private val listenPort: Int = 10808,
    private val sshSession: Session,
    private val udpRelayEnabled: Boolean = true,
    private val onFirstDnsQuery: (() -> Unit)? = null
) {
    private val running = AtomicBoolean(false)
    private val firstDnsNotified = AtomicBoolean(false)
    private var serverSocket: ServerSocket? = null
    private var executor: ExecutorService? = null
    private val activeSockets = ConcurrentHashMap.newKeySet<Socket>()
    private val activeUdpSockets = ConcurrentHashMap.newKeySet<DatagramSocket>()

    val rxBytes = AtomicLong(0L)
    val txBytes = AtomicLong(0L)

    fun start() {
        stop()
        running.set(true)
        firstDnsNotified.set(false)
        val pool = Executors.newCachedThreadPool { r ->
            Thread(r, "oyrus-socks5").apply { isDaemon = true }
        }
        executor = pool
        val ss = ServerSocket(listenPort, 128, InetAddress.getByName("127.0.0.1")).apply {
            reuseAddress = true
        }
        serverSocket = ss

        pool.execute {
            while (running.get() && !ss.isClosed) {
                try {
                    val client = ss.accept()
                    client.tcpNoDelay = true
                    client.soTimeout = 0
                    activeSockets.add(client)
                    pool.execute { handleClient(client, pool) }
                } catch (_: Exception) {
                    if (!running.get()) break
                }
            }
        }
    }

    fun stop() {
        running.set(false)
        try {
            serverSocket?.close()
        } catch (_: Exception) {
        }
        serverSocket = null

        activeSockets.forEach { sock ->
            try {
                sock.close()
            } catch (_: Exception) {
            }
        }
        activeSockets.clear()

        activeUdpSockets.forEach { ds ->
            try {
                ds.close()
            } catch (_: Exception) {
            }
        }
        activeUdpSockets.clear()

        try {
            executor?.shutdownNow()
        } catch (_: Exception) {
        }
        executor = null
    }

    private fun handleClient(client: Socket, pool: ExecutorService) {
        try {
            val input = DataInputStream(client.getInputStream())
            val output = client.getOutputStream()

            val ver = input.readUnsignedByte()
            if (ver != 0x05) {
                client.close()
                return
            }
            val nMethods = input.readUnsignedByte()
            val methods = ByteArray(nMethods)
            input.readFully(methods)

            output.write(byteArrayOf(0x05, 0x00))
            output.flush()

            val reqVer = input.readUnsignedByte()
            val cmd = input.readUnsignedByte()
            input.readUnsignedByte() // RSV
            val atyp = input.readUnsignedByte()

            if (reqVer != 0x05) {
                sendReply(output, 0x01)
                client.close()
                return
            }

            val destHost = when (atyp) {
                0x01 -> {
                    val addr = ByteArray(4)
                    input.readFully(addr)
                    InetAddress.getByAddress(addr).hostAddress ?: "0.0.0.0"
                }
                0x03 -> {
                    val len = input.readUnsignedByte()
                    val buf = ByteArray(len)
                    input.readFully(buf)
                    String(buf, Charsets.UTF_8)
                }
                0x04 -> {
                    val addr = ByteArray(16)
                    input.readFully(addr)
                    InetAddress.getByAddress(addr).hostAddress ?: "::"
                }
                else -> {
                    sendReply(output, 0x08)
                    client.close()
                    return
                }
            }
            val destPort = input.readUnsignedShort()

            when (cmd) {
                0x01 -> handleTcpConnect(client, input, output, destHost, destPort, pool)
                0x03 -> handleUdpAssociate(client, input, output, pool)
                else -> {
                    sendReply(output, 0x07)
                    client.close()
                }
            }
        } catch (_: Exception) {
            try {
                client.close()
            } catch (_: Exception) {
            }
        } finally {
            activeSockets.remove(client)
        }
    }

    private fun handleTcpConnect(
        client: Socket,
        clientIn: InputStream,
        clientOut: OutputStream,
        destHost: String,
        destPort: Int,
        pool: ExecutorService
    ) {
        var channel: ChannelDirectTCPIP? = null
        try {
            if (!sshSession.isConnected) {
                sendReply(clientOut, 0x01)
                client.close()
                return
            }
            val targetHost = if (destPort == 53 && (destHost == "198.18.0.2" || destHost == "10.8.0.1")) {
                "1.1.1.1"
            } else {
                destHost
            }
            val ch = sshSession.openChannel("direct-tcpip") as ChannelDirectTCPIP
            ch.setHost(targetHost)
            ch.setPort(destPort)
            ch.connect(15_000)
            channel = ch

            if (destPort == 53 && firstDnsNotified.compareAndSet(false, true)) {
                onFirstDnsQuery?.invoke()
            }

            val sshIn = ch.inputStream
            val sshOut = ch.outputStream

            sendReply(clientOut, 0x00)

            val uploadFuture = pool.submit {
                pump(clientIn, sshOut, txBytes)
            }
            pump(sshIn, clientOut, rxBytes)
            uploadFuture.cancel(true)
        } catch (_: Exception) {
            try {
                sendReply(clientOut, 0x05)
            } catch (_: Exception) {
            }
        } finally {
            try {
                channel?.disconnect()
            } catch (_: Exception) {
            }
            try {
                client.close()
            } catch (_: Exception) {
            }
        }
    }

    private fun handleUdpAssociate(
        controlSocket: Socket,
        controlIn: InputStream,
        controlOut: OutputStream,
        pool: ExecutorService
    ) {
        val relaySocket = DatagramSocket(0, InetAddress.getByName("127.0.0.1")).apply {
            soTimeout = 0
        }
        activeUdpSockets.add(relaySocket)
        val boundPort = relaySocket.localPort

        controlOut.write(
            byteArrayOf(
                0x05, 0x00, 0x00, 0x01,
                127, 0, 0, 1,
                ((boundPort ushr 8) and 0xFF).toByte(),
                (boundPort and 0xFF).toByte()
            )
        )
        controlOut.flush()

        val udpReader = pool.submit {
            val buf = ByteArray(65535)
            val pkt = DatagramPacket(buf, buf.size)
            while (running.get() && !relaySocket.isClosed && !controlSocket.isClosed) {
                try {
                    pkt.length = buf.size
                    relaySocket.receive(pkt)
                    val data = pkt.data.copyOfRange(pkt.offset, pkt.offset + pkt.length)
                    val clientAddr = pkt.socketAddress
                    pool.execute {
                        processUdpPacket(relaySocket, clientAddr, data)
                    }
                } catch (_: Exception) {
                    if (!running.get() || relaySocket.isClosed) break
                }
            }
        }

        try {
            val tmp = ByteArray(256)
            while (running.get() && controlIn.read(tmp) != -1) {
                // Keep RFC 1928 UDP association open while control TCP connection stays alive
            }
        } catch (_: Exception) {
        } finally {
            udpReader.cancel(true)
            activeUdpSockets.remove(relaySocket)
            try {
                relaySocket.close()
            } catch (_: Exception) {
            }
            try {
                controlSocket.close()
            } catch (_: Exception) {
            }
        }
    }

    private fun processUdpPacket(
        relaySocket: DatagramSocket,
        clientAddr: SocketAddress,
        raw: ByteArray
    ) {
        if (raw.size < 10) return
        val frag = raw[2].toInt() and 0xFF
        if (frag != 0) return

        val atyp = raw[3].toInt() and 0xFF
        var idx = 4
        val destHost: String = when (atyp) {
            0x01 -> {
                if (raw.size < idx + 4 + 2) return
                val addr = raw.copyOfRange(idx, idx + 4)
                idx += 4
                InetAddress.getByAddress(addr).hostAddress ?: return
            }
            0x03 -> {
                val len = raw[idx].toInt() and 0xFF
                idx += 1
                if (raw.size < idx + len + 2) return
                val domain = String(raw, idx, len, Charsets.UTF_8)
                idx += len
                domain
            }
            0x04 -> {
                if (raw.size < idx + 16 + 2) return
                val addr = raw.copyOfRange(idx, idx + 16)
                idx += 16
                InetAddress.getByAddress(addr).hostAddress ?: return
            }
            else -> return
        }

        val destPort = ((raw[idx].toInt() and 0xFF) shl 8) or (raw[idx + 1].toInt() and 0xFF)
        idx += 2
        if (idx > raw.size) return

        val headerPrefix = raw.copyOfRange(0, idx)
        val payload = raw.copyOfRange(idx, raw.size)
        txBytes.addAndGet(payload.size.toLong())

        if (destPort == 53) {
            val dnsTarget = if (destHost == "198.18.0.2" || destHost == "10.8.0.1") "1.1.1.1" else destHost
            val responsePayload = resolveDnsOverSshTcp(dnsTarget, payload)
                ?: resolveDnsOverSshTcp("8.8.8.8", payload)
                ?: resolveDnsDirectBypassed(dnsTarget, payload)
            if (responsePayload != null) {
                if (firstDnsNotified.compareAndSet(false, true)) {
                    onFirstDnsQuery?.invoke()
                }
                sendSocks5UdpReply(relaySocket, clientAddr, headerPrefix, responsePayload)
            }
            return
        }

        if (udpRelayEnabled) {
            val responsePayload = relayDirectBypassedUdp(destHost, destPort, payload)
            if (responsePayload != null) {
                sendSocks5UdpReply(relaySocket, clientAddr, headerPrefix, responsePayload)
            }
        }
    }

    private fun resolveDnsOverSshTcp(dnsHost: String, query: ByteArray): ByteArray? {
        if (!sshSession.isConnected) return null
        var ch: ChannelDirectTCPIP? = null
        return try {
            ch = sshSession.openChannel("direct-tcpip") as ChannelDirectTCPIP
            ch.setHost(dnsHost)
            ch.setPort(53)
            ch.connect(12_000)

            val out = ch.outputStream
            val tcpQuery = ByteArray(2 + query.size)
            tcpQuery[0] = ((query.size ushr 8) and 0xFF).toByte()
            tcpQuery[1] = (query.size and 0xFF).toByte()
            System.arraycopy(query, 0, tcpQuery, 2, query.size)
            out.write(tcpQuery)
            out.flush()

            val dis = DataInputStream(ch.inputStream)
            val respLen = dis.readUnsignedShort()
            if (respLen <= 0 || respLen > 16384) return null
            val resp = ByteArray(respLen)
            dis.readFully(resp)
            resp
        } catch (_: Exception) {
            null
        } finally {
            try {
                ch?.disconnect()
            } catch (_: Exception) {
            }
        }
    }

    private fun resolveDnsDirectBypassed(dnsHost: String, query: ByteArray): ByteArray? {
        return relayDirectBypassedUdp(dnsHost, 53, query)
    }

    private fun relayDirectBypassedUdp(host: String, port: Int, payload: ByteArray): ByteArray? {
        var ds: DatagramSocket? = null
        return try {
            ds = DatagramSocket().apply { soTimeout = 4_000 }
            val addr = InetAddress.getByName(host)
            ds.send(DatagramPacket(payload, payload.size, addr, port))
            val respBuf = ByteArray(4096)
            val respPkt = DatagramPacket(respBuf, respBuf.size)
            ds.receive(respPkt)
            respPkt.data.copyOfRange(respPkt.offset, respPkt.offset + respPkt.length)
        } catch (_: Exception) {
            null
        } finally {
            try {
                ds?.close()
            } catch (_: Exception) {
            }
        }
    }

    private fun sendSocks5UdpReply(
        relaySocket: DatagramSocket,
        clientAddr: SocketAddress,
        headerPrefix: ByteArray,
        payload: ByteArray
    ) {
        val out = ByteArrayOutputStream(headerPrefix.size + payload.size)
        headerPrefix[0] = 0x00
        headerPrefix[1] = 0x00
        headerPrefix[2] = 0x00
        out.write(headerPrefix)
        out.write(payload)
        val combined = out.toByteArray()
        rxBytes.addAndGet(payload.size.toLong())
        try {
            relaySocket.send(DatagramPacket(combined, combined.size, clientAddr))
        } catch (_: Exception) {
        }
    }

    private fun pump(src: InputStream, dst: OutputStream, counter: AtomicLong) {
        val buf = ByteArray(16 * 1024)
        try {
            while (running.get()) {
                val read = src.read(buf)
                if (read <= 0) break
                dst.write(buf, 0, read)
                dst.flush()
                counter.addAndGet(read.toLong())
            }
        } catch (_: EOFException) {
        } catch (_: Exception) {
        }
    }

    private fun sendReply(output: OutputStream, rep: Int) {
        output.write(
            byteArrayOf(
                0x05,
                rep.toByte(),
                0x00,
                0x01,
                0x00, 0x00, 0x00, 0x00,
                0x00, 0x00
            )
        )
        output.flush()
    }
}
