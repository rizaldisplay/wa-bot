const express = require('express');
const qrcode = require('qrcode-terminal');
const axios = require('axios');
const { LocalAuth, Client } = require('whatsapp-web.js');

const app = express();
const port = process.env.PORT || 3000;
app.use(express.json()); // ✅ Tambahkan ini agar bisa baca JSON di body

// Objek untuk menyimpan semua klien yang terhubung
const clients = {};

function createWhatsAppClient(customId) {
    console.log(`Creating WhatsApp client with ID: ${customId}`);

    const client = new Client({
        authStrategy: new LocalAuth({ clientId: customId }),
        puppeteer: {
            headless: true,
            args: ['--no-sandbox']
        }
    });

    client.on('qr', (qr) => {
        console.log(`[${customId}] QR DITERIMA`, qr);
        // Tampilkan QR di terminal
        qrcode.generate(qr, { small: true });
        // Anda bisa mengirim QR ini ke frontend melalui WebSocket atau API
    });

    client.on('ready', () => {
        console.log(`[${customId}] Klien sudah siap!`);
        clients[customId] = client;
    });

    client.on('auth_failure', msg => {
        console.error(`[${customId}] AUTENTIKASI GAGAL`, msg);
    });

    client.on('disconnected', (reason) => {
        console.log(`[${customId}] Klien terputus`, reason);
        delete clients[customId];
    });

    // --- TAMBAHAN LOGIKA BOT DI SINI ---
    client.on('message', async (message) => {
        const messageBody = message.body.toLowerCase().trim();
        const sender = message.from;

        // Contoh 1: Perintah sederhana
        if (messageBody === '!ping') {
            console.log(`[${customId}] Membalas !ping dari ${sender}`);
            message.reply('Pong! 🏓');
        }

        // Contoh 2: Perintah dengan parameter & call API luar
        if (messageBody.startsWith('!cuaca')) {
            console.log(`[${customId}] Memproses !cuaca dari ${sender}`);
            const kota = messageBody.substring(7).trim();
            if (!kota) {
                message.reply('Gunakan format: `!cuaca [nama_kota]`');
                return;
            }
            try {
                // Memanggil API cuaca sederhana (tidak perlu API Key)
                const response = await axios.get(`https://wttr.in/${kota}?format=%C+%t+%w`);
                message.reply(`Cuaca di ${kota}: ${response.data}`);
            } catch (error) {
                message.reply(`Maaf, tidak bisa menemukan cuaca untuk kota ${kota}.`);
            }
        }

        // Contoh 3: tanyak AI tentang Lemix 
        if (messageBody.startsWith('!lemix')) {
            console.log(`[${customId}] Membalas pertanyaan tentang Lemix dari ${sender}`);
            const pertanyaan = messageBody.substring(7).trim();
            if (!pertanyaan) {
                message.reply('Gunakan format: `!lemix [pertanyaan]`');
                return;
            }
            console.log(`[${customId}] Pertanyaan: ${pertanyaan}`);

            try {
                // Memanggil API cuaca sederhana (tidak perlu API Key)
                const response = await axios.post(`http://192.168.5.99:8000/ask/`, {
                    question: pertanyaan,
                    user_id: "1",
                });

                message.reply(`Lemix menjawab: ${response.data.answer}`);
            } catch (error) {
                message.reply(`Maaf, tidak bisa menemukan jawaban untuk pertanyaan "${pertanyaan}".`);
            }
        }

    });

    client.initialize();
}

// Endpoint untuk membuat sesi baru
// Contoh: POST http://localhost:3000/sessions
// Body: { "id": "nomor-bisnis-1" }
app.post('/sessions', (req, res) => {
    const { id } = req.body;
    if (!id) {
        return res.status(400).json({ error: 'ID kustom diperlukan.' });
    }
    if (clients[id]) {
        return res.status(400).json({ message: 'Sesi dengan ID ini sudah ada.' });
    }

    createWhatsAppClient(id);
    res.status(201).json({ message: `Sesi untuk ${id} sedang dibuat. Silakan pindai QR code di terminal.` });
});

// Endpoint untuk mengirim pesan
// Contoh: POST http://localhost:3000/send
// Body: { "sessionId": "nomor-bisnis-1", "to": "6281234567890", "message": "Halo dari server!" }
app.post('/send', async (req, res) => {
    const { sessionId, to, message } = req.body;

    const client = clients[sessionId];
    if (!client) {
        return res.status(404).json({ error: 'Sesi tidak ditemukan.' });
    }

    try {
        // --- TAMBAHAN PENTING ---
        // Periksa status klien sebelum mengirim pesan
        const state = await client.getState();
        if (state !== 'CONNECTED') {
            return res.status(409).json({ success: false, message: 'Sesi tidak terhubung (mungkin sedang pairing atau disconnected).' });
        }
        // --- BATAS TAMBAHAN ---

        const chat_id = `${to}@c.us`;
        await client.sendMessage(chat_id, message);
        res.status(200).json({ success: true, message: 'Pesan berhasil dikirim.' });
    } catch (error) {
        // Catch error ini akan menangani jika context hancur tepat saat sendMessage
        console.error(`Gagal mengirim pesan dari sesi ${sessionId}:`, error);
        res.status(500).json({ success: false, message: 'Gagal mengirim pesan, context hancur.' });
    }
});

app.listen(port, () => console.log(`Server is running on port ${port}`));