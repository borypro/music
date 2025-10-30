import TelegramBot from 'node-telegram-bot-api';
import NodeID3 from 'node-id3';
import fs from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';
import express from 'express';
import session from 'express-session';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegStatic from 'ffmpeg-static';

const BOT_TOKEN = '8240738261:AAFNWPr0-QfFKjc0U0ninwu_BzDhpmfwFxQ';
const ADMIN_IDS = [7733133838,7813136291];
const ADMIN_LOGIN = 'admin';
const ADMIN_PASSWORD = 'admin123';
const TEMP_DIR = './temp_files';
const USERS_DB = './users.json';
const MAX_FILE_SIZE = 50 * 1024 * 1024;
const EXPRESS_PORT = 3000;

ffmpeg.setFfmpegPath(ffmpegStatic);


if (!fs.existsSync(TEMP_DIR)) {
    fs.mkdirSync(TEMP_DIR, { recursive: true });
}

const bot = new TelegramBot(BOT_TOKEN, { polling: true });
const app = express();
const userStates = {};
const userFiles = {};

function loadUsersDB() {
    if (fs.existsSync(USERS_DB)) {
        try {
            return JSON.parse(fs.readFileSync(USERS_DB, 'utf8'));
        } catch (error) {
            console.error('Ошибка при чтении БД:', error);
            return {};
        }
    }
    return {};
}

function saveUsersDB(users) {
    try {
        fs.writeFileSync(USERS_DB, JSON.stringify(users, null, 2));
    } catch (error) {
        console.error('Ошибка при сохранении БД:', error);
    }
}

function saveOrUpdateUser(msg) {
    const users = loadUsersDB();
    const userId = msg.from.id;
    const now = new Date().toISOString();

    if (!users[userId]) {
        users[userId] = {
            user_id: userId,
            username: msg.from.username || 'Не указано',
            first_name: msg.from.first_name || 'Не указано',
            last_name: msg.from.last_name || 'Не указано',
            first_seen: now,
            last_seen: now,
            message_count: 1
        };
    } else {
        users[userId].last_seen = now;
        users[userId].message_count = (users[userId].message_count || 0) + 1;
    }

    saveUsersDB(users);
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
    secret: 'your-secret-key-change-this',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

function requireAuth(req, res, next) {
    if (req.session && req.session.authenticated) {
        return next();
    }
    res.redirect('/admin');
}

app.get('/admin', (req, res) => {
    if (req.session && req.session.authenticated) {
        return res.redirect('/admin/dashboard');
    }
    res.send(`
    <!DOCTYPE html>
    <html lang="ru">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Админ-панель - Вход</title>
      <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    </head>
    <body class="bg-light">
      <div class="container">
        <div class="row justify-content-center mt-5">
          <div class="col-md-4">
            <div class="card shadow">
              <div class="card-body">
                <h3 class="card-title text-center mb-4">🔐 Админ-панель</h3>
                <form method="POST" action="/admin/login">
                  <div class="mb-3">
                    <label class="form-label">Логин</label>
                    <input type="text" class="form-control" name="username" required>
                  </div>
                  <div class="mb-3">
                    <label class="form-label">Пароль</label>
                    <input type="password" class="form-control" name="password" required>
                  </div>
                  <button type="submit" class="btn btn-primary w-100">Войти</button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </div>
    </body>
    </html>
  `);
});

app.post('/admin/login', (req, res) => {
    const { username, password } = req.body;
    if (username === ADMIN_LOGIN && password === ADMIN_PASSWORD) {
        req.session.authenticated = true;
        res.redirect('/admin/dashboard');
    } else {
        res.redirect('/admin?error=1');
    }
});

app.get('/admin/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/admin');
});

app.get('/admin/dashboard', requireAuth, (req, res) => {
    const users = loadUsersDB();
    const userList = Object.values(users);

    let tableRows = '';
    userList.forEach(user => {
        tableRows += `
      <tr>
        <td>${user.user_id}</td>
        <td>${user.username}</td>
        <td>${user.first_name}</td>
        <td>${user.last_name}</td>
        <td>${new Date(user.first_seen).toLocaleString('ru-RU')}</td>
        <td>${new Date(user.last_seen).toLocaleString('ru-RU')}</td>
        <td>${user.message_count || 0}</td>
      </tr>
    `;
    });

    res.send(`
    <!DOCTYPE html>
    <html lang="ru">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Админ-панель - Пользователи</title>
      <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css" rel="stylesheet">
    </head>
    <body>
      <nav class="navbar navbar-dark bg-dark">
        <div class="container-fluid">
          <span class="navbar-brand mb-0 h1">🤖 Админ-панель бота</span>
          <a href="/admin/logout" class="btn btn-sm btn-outline-light">Выход</a>
        </div>
      </nav>
      <div class="container mt-4">
        <h2>📊 Статистика пользователей</h2>
        <div class="alert alert-info">
          Всего пользователей: <strong>${userList.length}</strong>
        </div>
        <div class="table-responsive">
          <table class="table table-striped table-hover">
            <thead class="table-dark">
              <tr>
                <th>Telegram ID</th>
                <th>Username</th>
                <th>Имя</th>
                <th>Фамилия</th>
                <th>Первое обращение</th>
                <th>Последнее обращение</th>
                <th>Сообщений</th>
              </tr>
            </thead>
            <tbody>
              ${tableRows}
            </tbody>
          </table>
        </div>
      </div>
      <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js"></script>
    </body>
    </html>
  `);
});

app.listen(EXPRESS_PORT, () => {
    console.log(`🌐 Админ-панель запущена на http://localhost:${EXPRESS_PORT}/admin`);
});

async function applyBassBoost(inputPath, outputPath) {
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .audioFilters('equalizer=f=100:width_type=o:width=2:g=10')
            .on('end', () => resolve(true))
            .on('error', (err) => reject(err))
            .save(outputPath);
    });
}

async function changeSpeed(inputPath, outputPath, speed = 1.5) {
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .audioFilters(`atempo=${speed}`)
            .on('end', () => resolve(true))
            .on('error', (err) => reject(err))
            .save(outputPath);
    });
}

async function trimAudio(inputPath, outputPath, startTime = 0, duration = 30) {
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .setStartTime(startTime)
            .setDuration(duration)
            .on('end', () => resolve(true))
            .on('error', (err) => reject(err))
            .save(outputPath);
    });
}

async function convertToVoice(inputPath, outputPath) {
    return new Promise((resolve, reject) => {
        ffmpeg(inputPath)
            .toFormat('ogg')
            .audioCodec('libopus')
            .audioBitrate('96k')
            .audioChannels(1)
            .audioFrequency(48000)
            .on('end', () => resolve(true))
            .on('error', (err) => reject(err))
            .save(outputPath);
    });
}

async function downloadFile(fileId, savePath) {
    try {
        const file = await bot.getFile(fileId);
        const fileUrl = `https://api.telegram.org/file/bot${BOT_TOKEN}/${file.file_path}`;
        return new Promise((resolve, reject) => {
            const protocol = fileUrl.startsWith('https') ? https : http;
            const fileStream = fs.createWriteStream(savePath);
            protocol.get(fileUrl, (response) => {
                response.pipe(fileStream);
                fileStream.on('finish', () => {
                    fileStream.close();
                    resolve(true);
                });
            }).on('error', (err) => {
                fs.unlink(savePath, () => {});
                reject(err);
            });
        });
    } catch (error) {
        console.error('Ошибка при скачивании файла:', error);
        return false;
    }
}

function getMetadata(filePath) {
    try {
        const tags = NodeID3.read(filePath);
        return {
            title: tags.title || 'Не указано',
            artist: tags.artist || 'Не указано',
            album: tags.album || 'Не указано',
            hasCover: tags.image ? true : false
        };
    } catch (error) {
        console.error('Ошибка при чтении метаданных:', error);
        return {
            title: 'Не указано',
            artist: 'Не указано',
            album: 'Не указано',
            hasCover: false
        };
    }
}

function setTitle(filePath, title) {
    try {
        const tags = { title: title };
        NodeID3.update(tags, filePath);
        return true;
    } catch (error) {
        console.error('Ошибка при установке названия:', error);
        return false;
    }
}

function setArtist(filePath, artist) {
    try {
        const tags = { artist: artist };
        NodeID3.update(tags, filePath);
        return true;
    } catch (error) {
        console.error('Ошибка при установке исполнителя:', error);
        return false;
    }
}

function setCover(filePath, imagePath) {
    try {
        const imageBuffer = fs.readFileSync(imagePath);
        const tags = {
            image: {
                mime: 'image/jpeg',
                type: {
                    id: 3,
                    name: 'front cover'
                },
                description: 'Cover',
                imageBuffer: imageBuffer
            }
        };
        NodeID3.update(tags, filePath);
        return true;
    } catch (error) {
        console.error('Ошибка при установке обложки:', error);
        return false;
    }
}

function cleanupUserFiles(userId) {
    if (userFiles[userId]) {
        const filePath = userFiles[userId];
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
        delete userFiles[userId];
    }
    if (userStates[userId]) {
        delete userStates[userId];
    }
}

function isAdmin(userId) {
    return ADMIN_IDS.includes(userId);
}

function createEditKeyboard() {
    return {
        inline_keyboard: [
            [
                { text: '🎵 Название', callback_data: 'edit_title' },
                { text: '🎤 Исполнzитель', callback_data: 'edit_artist' }
            ],
            [
                { text: '🖼️ Обложка', callback_data: 'edit_cover' }
            ],
            [
                { text: '🎚️ Эффекты', callback_data: 'show_effects' }
            ],
            [
                { text: '✅ Готово', callback_data: 'finish' }
            ]
        ]
    };
}

function createEffectsKeyboard() {
    return {
        inline_keyboard: [
            [
                { text: '🔊 Усилить бас', callback_data: 'effect_bass' },
                { text: '⚡ Ускорить (1.5x)', callback_data: 'effect_speed_up' }
            ],
            [
                { text: '🐌 Замедлить (0.75x)', callback_data: 'effect_speed_down' },
                { text: '✂️ Обрезать', callback_data: 'effect_trim' }
            ],
            [
                { text: '🎙️ В голосовое', callback_data: 'effect_voice' }
            ],
            [
                { text: '◀️ Назад', callback_data: 'back_to_main' }
            ]
        ]
    };
}

function createAdminKeyboard() {
    return {
        inline_keyboard: [
            [
                { text: '📊 Статистика пользователей', callback_data: 'admin_stats' }
            ],
            [
                { text: '🌐 Открыть веб-панель', url: `http://localhost:${EXPRESS_PORT}/admin` }
            ]
        ]
    };
}

bot.onText(/\/start|\/help/, (msg) => {
    saveOrUpdateUser(msg);
    const chatId = msg.chat.id;
    let welcomeText = `
🎵 *Бот для редактирования MP3 файлов*

Просто отправьте мне аудио файл, и я помогу вам:
• Изменить название песни 🎵
• Изменить исполнителя 🎤
• Изменить обложку альбома 🖼️
• Применить аудио-эффекты 🎚️
  - Усиление баса 🔊
  - Изменение скорости ⚡
  - Обрезка аудио ✂️
  - Конвертация в голосовое сообщение 🎙️

*Команды:*
/start - Начать работу
/help - Помощь
/cancel - Отменить текущую операцию
`;

    if (isAdmin(msg.from.id)) {
        welcomeText += `
/admin - Админ-панель 👨‍💼
`;
    }

    welcomeText += `
_Просто отправьте мне MP3 файл для начала!_
`;

    bot.sendMessage(chatId, welcomeText, { parse_mode: 'Markdown' });
});

bot.onText(/\/admin/, (msg) => {
    saveOrUpdateUser(msg);
    const chatId = msg.chat.id;
    const userId = msg.from.id;

    if (!isAdmin(userId)) {
        bot.sendMessage(chatId, '⛔ У вас нет прав доступа к админ-панели.');
        return;
    }

    const users = loadUsersDB();
    const userCount = Object.keys(users).length;

    bot.sendMessage(chatId,
        `👨‍💼 *Админ-панель*\n\nВсего пользователей: *${userCount}*\n\nВыберите действие:`,
        {
            parse_mode: 'Markdown',
            reply_markup: createAdminKeyboard()
        }
    );
});

bot.onText(/\/cancel/, (msg) => {
    saveOrUpdateUser(msg);
    const chatId = msg.chat.id;
    const userId = msg.from.id;
    cleanupUserFiles(userId);
    bot.sendMessage(chatId, '🚫 Операция отменена. Отправьте новый файл.');
});

bot.on('audio', async (msg) => {
    saveOrUpdateUser(msg);
    await handleAudioFile(msg, msg.audio);
});

bot.on('document', async (msg) => {
    saveOrUpdateUser(msg);
    if (msg.document.file_name && msg.document.file_name.toLowerCase().endsWith('.mp3')) {
        await handleAudioFile(msg, msg.document);
    } else {
        bot.sendMessage(msg.chat.id, '⚠️ Пожалуйста, отправьте MP3 файл.');
    }
});

async function handleAudioFile(msg, fileInfo) {
    const chatId = msg.chat.id;
    const userId = msg.from.id;

    if (fileInfo.file_size > MAX_FILE_SIZE) {
        bot.sendMessage(chatId, '⚠️ Файл слишком большой. Максимум 50 МБ.');
        return;
    }

    bot.sendMessage(chatId, '⏳ Загружаю файл...');

    try {
        const fileName = fileInfo.file_name || `audio_${userId}_${Date.now()}.mp3`;
        const filePath = path.join(TEMP_DIR, `${userId}_${fileName}`);
        const downloaded = await downloadFile(fileInfo.file_id, filePath);

        if (!downloaded) {
            bot.sendMessage(chatId, '❌ Ошибка при загрузке файла.');
            return;
        }

        userFiles[userId] = filePath;
        const metadata = getMetadata(filePath);
        const infoText = `
📝 *Текущие данные файла:*

🎵 Название: ${metadata.title}
🎤 Исполнитель: ${metadata.artist}
📀 Альбом: ${metadata.album}
🖼️ Обложка: ${metadata.hasCover ? 'Есть' : 'Нет'}

Выберите что хотите изменить:
`;

        bot.sendMessage(chatId, infoText, {
            parse_mode: 'Markdown',
            reply_markup: createEditKeyboard()
        });

    } catch (error) {
        console.error('Ошибка при обработке файла:', error);
        bot.sendMessage(chatId, `❌ Ошибка при обработке файла: ${error.message}`);
        cleanupUserFiles(userId);
    }
}

bot.on('callback_query', async (callbackQuery) => {
    const message = callbackQuery.message;
    const chatId = message.chat.id;
    const userId = callbackQuery.from.id;
    const data = callbackQuery.data;

    bot.answerCallbackQuery(callbackQuery.id);

    if (data === 'edit_title') {
        userStates[userId] = 'waiting_title';
        bot.sendMessage(chatId, '🎵 Введите новое название песни:');

    } else if (data === 'edit_artist') {
        userStates[userId] = 'waiting_artist';
        bot.sendMessage(chatId, '🎤 Введите имя исполнителя:');

    } else if (data === 'edit_cover') {
        userStates[userId] = 'waiting_cover';
        bot.sendMessage(chatId, '🖼️ Отправьте изображение для обложки:');

    } else if (data === 'show_effects') {
        bot.sendMessage(chatId, '🎚️ Выберите эффект:', {
            reply_markup: createEffectsKeyboard()
        });

    } else if (data === 'back_to_main') {
        bot.sendMessage(chatId, '🔧 Главное меню:', {
            reply_markup: createEditKeyboard()
        });

    } else if (data.startsWith('effect_')) {
        await handleEffect(chatId, userId, data);

    } else if (data === 'admin_stats') {
        if (!isAdmin(userId)) {
            bot.sendMessage(chatId, '⛔ У вас нет прав доступа.');
            return;
        }

        const users = loadUsersDB();
        const userList = Object.values(users);
        let statsText = '📊 *Статистика пользователей:*\n\n';

        userList.slice(0, 10).forEach((user, index) => {
            statsText += `${index + 1}. @${user.username}\n`;
            statsText += `   ID: ${user.user_id}\n`;
            statsText += `   Сообщений: ${user.message_count || 0}\n\n`;
        });

        if (userList.length > 10) {
            statsText += `_... и еще ${userList.length - 10} пользователей_\n\n`;
        }

        statsText += `Всего пользователей: *${userList.length}*`;

        bot.sendMessage(chatId, statsText, { parse_mode: 'Markdown' });

    } else if (data === 'finish') {
        if (!userFiles[userId]) {
            bot.sendMessage(chatId, '❌ Файл не найден.');
            return;
        }

        const filePath = userFiles[userId];

        if (!fs.existsSync(filePath)) {
            bot.sendMessage(chatId, '❌ Файл не найден. Отправьте файл заново.');
            cleanupUserFiles(userId);
            return;
        }

        bot.sendMessage(chatId, '⏳ Отправляю файл...');

        try {
            await bot.sendAudio(chatId, filePath, {
                caption: '✅ Ваш файл готов!'
            });
            cleanupUserFiles(userId);
        } catch (error) {
            console.error('Ошибка при отправке файла:', error);
            bot.sendMessage(chatId, '❌ Ошибка при отправке файла.');
            cleanupUserFiles(userId);
        }
    }
});

async function handleEffect(chatId, userId, effectType) {
    const filePath = userFiles[userId];

    if (!filePath || !fs.existsSync(filePath)) {
        bot.sendMessage(chatId, '❌ Файл не найден. Отправьте файл заново.');
        cleanupUserFiles(userId);
        return;
    }

    bot.sendMessage(chatId, '⏳ Применяю эффект...');

    try {
        const outputPath = path.join(TEMP_DIR, `${userId}_effect_${Date.now()}.mp3`);
        let success = false;

        switch (effectType) {
            case 'effect_bass':
                success = await applyBassBoost(filePath, outputPath);
                break;
            case 'effect_speed_up':
                success = await changeSpeed(filePath, outputPath, 1.5);
                break;
            case 'effect_speed_down':
                success = await changeSpeed(filePath, outputPath, 0.75);
                break;
            case 'effect_trim':
                userStates[userId] = 'waiting_trim_params';
                bot.sendMessage(chatId, '✂️ Введите параметры обрезки в формате: начало длительность\nПример: 0 30 (обрезать с 0 секунды, длительность 30 секунд)');
                return;
            case 'effect_voice':
                const voicePath = path.join(TEMP_DIR, `${userId}_voice_${Date.now()}.ogg`);
                success = await convertToVoice(filePath, voicePath);
                if (success) {
                    await bot.sendVoice(chatId, voicePath, { caption: '✅ Конвертировано в голосовое сообщение!' });
                    fs.unlinkSync(voicePath);
                    bot.sendMessage(chatId, '🔧 Что еще хотите сделать?', { reply_markup: createEditKeyboard() });
                }
                return;
        }

        if (success) {
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }
            userFiles[userId] = outputPath;
            bot.sendMessage(chatId, '✅ Эффект применен!');

            setTimeout(() => {
                bot.sendMessage(chatId, '🔧 Что еще хотите изменить?', {
                    reply_markup: createEditKeyboard()
                });
            }, 500);
        } else {
            bot.sendMessage(chatId, '❌ Ошибка при применении эффекта.');
        }

    } catch (error) {
        console.error('Ошибка при применении эффекта:', error);
        bot.sendMessage(chatId, `❌ Ошибка: ${error.message}`);
    }
}

bot.on('text', async (msg) => {
    saveOrUpdateUser(msg);
    const chatId = msg.chat.id;
    const userId = msg.from.id;
    const text = msg.text;

    if (text.startsWith('/')) {
        return;
    }

    if (!userStates[userId]) {
        return;
    }

    const state = userStates[userId];
    const filePath = userFiles[userId];

    if (!filePath || !fs.existsSync(filePath)) {
        bot.sendMessage(chatId, '❌ Файл не найден. Отправьте файл заново.');
        cleanupUserFiles(userId);
        return;
    }

    try {
        if (state === 'waiting_title') {
            const success = setTitle(filePath, text);
            if (success) {
                bot.sendMessage(chatId, `✅ Название изменено на: ${text}`);
            } else {
                bot.sendMessage(chatId, '❌ Ошибка при изменении названия.');
            }
            delete userStates[userId];

        } else if (state === 'waiting_artist') {
            const success = setArtist(filePath, text);
            if (success) {
                bot.sendMessage(chatId, `✅ Исполнитель изменен на: ${text}`);
            } else {
                bot.sendMessage(chatId, '❌ Ошибка при изменении исполнителя.');
            }
            delete userStates[userId];

        } else if (state === 'waiting_trim_params') {
            const params = text.split(' ').map(p => parseInt(p));
            if (params.length === 2 && !isNaN(params[0]) && !isNaN(params[1])) {
                bot.sendMessage(chatId, '⏳ Обрезаю аудио...');
                const outputPath = path.join(TEMP_DIR, `${userId}_trimmed_${Date.now()}.mp3`);

                const success = await trimAudio(filePath, outputPath, params[0], params[1]);
                if (success) {
                    if (fs.existsSync(filePath)) {
                        fs.unlinkSync(filePath);
                    }
                    userFiles[userId] = outputPath;
                    bot.sendMessage(chatId, '✅ Аудио обрезано!');
                } else {
                    bot.sendMessage(chatId, '❌ Ошибка при обрезке.');
                }
                delete userStates[userId];
            } else {
                bot.sendMessage(chatId, '❌ Неверный формат. Пример: 0 30');
                return;
            }
        }

        setTimeout(() => {
            bot.sendMessage(chatId, '🔧 Что еще хотите изменить?', {
                reply_markup: createEditKeyboard()
            });
        }, 500);

    } catch (error) {
        console.error('Ошибка при обработке текста:', error);
        bot.sendMessage(chatId, `❌ Ошибка: ${error.message}`);
    }
});

bot.on('photo', async (msg) => {
    saveOrUpdateUser(msg);
    const chatId = msg.chat.id;
    const userId = msg.from.id;

    if (!userStates[userId] || userStates[userId] !== 'waiting_cover') {
        return;
    }

    const filePath = userFiles[userId];

    if (!filePath || !fs.existsSync(filePath)) {
        bot.sendMessage(chatId, '❌ Файл не найден.');
        cleanupUserFiles(userId);
        return;
    }

    bot.sendMessage(chatId, '⏳ Обрабатываю изображение...');

    try {
        const photo = msg.photo[msg.photo.length - 1];
        const imagePath = path.join(TEMP_DIR, `${userId}_cover_${Date.now()}.jpg`);
        const downloaded = await downloadFile(photo.file_id, imagePath);

        if (!downloaded) {
            bot.sendMessage(chatId, '❌ Ошибка при загрузке изображения.');
            return;
        }

        const success = setCover(filePath, imagePath);

        if (fs.existsSync(imagePath)) {
            fs.unlinkSync(imagePath);
        }

        if (success) {
            bot.sendMessage(chatId, '✅ Обложка изменена!');
        } else {
            bot.sendMessage(chatId, '❌ Ошибка при изменении обложки.');
        }

        delete userStates[userId];

        setTimeout(() => {
            bot.sendMessage(chatId, '🔧 Что еще хотите изменить?', {
                reply_markup: createEditKeyboard()
            });
        }, 500);

    } catch (error) {
        console.error('Ошибка при обработке фото:', error);
        bot.sendMessage(chatId, `❌ Ошибка: ${error.message}`);
    }
});

bot.on('polling_error', (error) => {
    console.error('Ошибка polling:', error.code, error.message);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection:', reason);
});

setInterval(() => {
    try {
        const files = fs.readdirSync(TEMP_DIR);
        const now = Date.now();
        const maxAge = 24 * 60 * 60 * 1000;
        files.forEach(file => {
            const filePath = path.join(TEMP_DIR, file);
            const stats = fs.statSync(filePath);
            const age = now - stats.mtimeMs;
            if (age > maxAge) {
                fs.unlinkSync(filePath);
                console.log(`🗑️ Удален старый файл: ${file}`);
            }
        });
    } catch (error) {
        console.error('Ошибка при очистке файлов:', error);
    }
}, 60 * 60 * 1000);

console.log('🤖 Бот запущен и готов к работе!');


