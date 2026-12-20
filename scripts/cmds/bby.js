const axios = require('axios');
const baseApiUrl = "https://nawab-api-wygb.onrender.com/api/bby";

// অনুমোদিত গ্রুপ আইডির তালিকা
const allowedThreads = ["1843831303531880"];

// র্যান্ডম ইমোজি ফাংশন
function getEmoji() {
    const emojis = ["😊", "😇", "😻", "✨", "🌸", "🧸", "🐥", "💫", "🍃", "🙃"];
    return emojis[Math.floor(Math.random() * emojis.length)];
}

// টেক্সট ক্লিন করার ফাংশন
function cleanText(text) {
    if (!text) return "";
    return text.replace(/[^\w\s\u0980-\u09FF]/gi, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function toMsgId(id) {
    if (id === undefined || id === null || id === "") return undefined;
    return String(id).valueOf();
}

module.exports.config = {
    name: "citti",
    aliases: ["baby", "hinata", "bby"],
    version: "3.5.3",
    author: "Nawab",
    countDown: 0,
    role: 0,
    description: "Multi-functional Chat",
    category: "chat",
    guide: "{pn} [message] - Chat with AI\n{pn} teach [q1+q2] - [a1+a2] - Teach multi Q/A\n{pn} remove [ask] - [ans] - Delete data\n{pn} list/top/total - Statistics"
};

module.exports.onStart = async ({ api, event, args, usersData }) => {
    const dipto = args.join(" ").toLowerCase();
    const cleanedDipto = cleanText(dipto);
    const uid = String(event.senderID);
    const threadID = String(event.threadID);
    const msgID = toMsgId(event.messageID);
    const userData = await usersData.get(uid);

    let displayName = userData?.name || "User";
    if (uid == "61586632438983") displayName = "Boss";
    else if (uid == "61586354826910") displayName = "Ma'am";

    try {
        if (!args[0]) {
            const ran = [
                `Yes ${displayName}, I'm here! ${getEmoji()}`,
                `${displayName}, Ki hoiche ${getEmoji()}`,
                `${displayName}, Kivabe Help korte pari apnk? ${getEmoji()}`,
                `Yes dear ${displayName}, I'm listening... ${getEmoji()}`,
                `Bolo ${displayName}, ki bolte chao? ${getEmoji()}`
            ];
            const randomMsg = ran[Math.floor(Math.random() * ran.length)];

            return api.sendMessage(randomMsg, threadID, (error, info) => {
                if (!error && info?.messageID) {
                    global.GoatBot.onReply.set(String(info.messageID), {
                        commandName: module.exports.config.name,
                        author: uid
                    });
                }
            }, msgID);
        }

        if (args[0] === 'teach') {
            if (!allowedThreads.includes(threadID)) {
                return api.sendMessage(`⚠️ Access Restrictions! This group doesn't have permission to teach me. ${getEmoji()}`, threadID, msgID);
            }
            const content = dipto.replace("teach ", "");
            const [questionsRaw, answersRaw] = content.split(/\s*-\s*/);
            if (!questionsRaw || !answersRaw) {
                return api.sendMessage('❌ Invalid format! Use: teach q1+q2 - a1+a2', threadID, msgID);
            }

            const questions = questionsRaw.split(/\s*\+\s*/);
            const answers = answersRaw.split(/\s*\+\s*/);
            const teacherName = userData?.name || "Unknown";

            for (const q of questions) {
                const qClean = cleanText(q);
                for (const a of answers) {
                    await axios.get(`${baseApiUrl}/teach`, {
                        params: { ask: qClean, ans: a.trim(), teacher: teacherName },
                        timeout: 20000
                    });
                }
            }

            let teacherTeachCount = "1";
            try {
                const listRes = await axios.get(`${baseApiUrl}/list`, { timeout: 10000 });
                const teacherStats = listRes.data?.teachers?.find(t => t.teacher_name === teacherName);
                teacherTeachCount = teacherStats ? teacherStats.teach_count : "1";
            } catch (err) {
                console.log("Stats error");
            }

            const successMsg = `╭───『 **SUCCESSFUL** 』───⟡\n│ 📝 **Questions:** ${questions.length}\n│ 📩 **Answers:** ${answers.length}\n│ 👤 **Teacher:** ${teacherName}\n│ 📊 **Your Total Teach:** ${teacherTeachCount}\n╰───────────────⟡ ${getEmoji()}`;
            return api.sendMessage(successMsg, threadID, msgID);
        }

        if (args[0] === 'remove') {
            if (!allowedThreads.includes(threadID)) {
                return api.sendMessage(`⚠️ Access Restrictions! ${getEmoji()}`, threadID, msgID);
            }
            const content = dipto.replace("remove ", "");
            const [ask, ans] = content.split(/\s*-\s*/);
            const res = await axios.get(`${baseApiUrl}/remove`, {
                params: { ask: cleanText(ask), ans: (ans || "").trim() },
                timeout: 15000
            });
            return api.sendMessage(res.data?.status === "success" ? `✅ Removed! ${getEmoji()}` : `❌ Not found! ${getEmoji()}`, threadID, msgID);
        }

        if (args[0] === 'list' || args[0] === 'top' || args[0] === 'total') {
            const res = await axios.get(`${baseApiUrl}/${args[0]}`, { timeout: 15000 });
            let msg = "";
            if (args[0] === 'list') {
                msg = `📜 **Teacher Contributions:**\n` + (res.data?.teachers || []).map((t, i) => `${i + 1}. ${t.teacher_name} [${t.teach_count}]`).join('\n');
            }
            if (args[0] === 'top') {
                msg = `🌟 **Top 10 Contributors:**\n` + (res.data?.top_10_teachers || []).map((t, i) => `🏆 ${i + 1}. ${t.teacher_name} (${t.teach_count})`).join('\n');
            }
            if (args[0] === 'total') {
                msg = `📊 **Global Database:** ${res.data?.total_commands} entries.`;
            }
            return api.sendMessage(`${msg} ${getEmoji()}`, threadID, msgID);
        }

        const chatRes = await axios.get(`${baseApiUrl}`, {
            params: { text: cleanedDipto },
            timeout: 20000
        });

        if (chatRes.data && chatRes.data.reply) {
            return api.sendMessage(`${chatRes.data.reply} ${getEmoji()}`, threadID, (error, info) => {
                if (!error && info?.messageID) {
                    global.GoatBot.onReply.set(String(info.messageID), {
                        commandName: module.exports.config.name,
                        author: uid
                    });
                }
            }, msgID);
        }
        throw new Error("Empty Response");
    } catch (e) {
        console.error("API Error:", e.message);
        return api.sendMessage(`⚠️ Database bitore ekkhon ektu jhamela hocche, abr try koro dear ${displayName}! ${getEmoji()}`, threadID, msgID);
    }
};

module.exports.onReply = async ({ api, event }) => {
    try {
        const cleanedReply = cleanText(event.body);
        if (!cleanedReply) return;

        const uid = String(event.senderID);
        const threadID = String(event.threadID);
        const msgID = toMsgId(event.messageID);

        const res = await axios.get(`${baseApiUrl}`, { params: { text: cleanedReply }, timeout: 20000 });
        if (res.data && res.data.reply) {
            return api.sendMessage(`${res.data.reply} ${getEmoji()}`, threadID, (error, info) => {
                if (!error && info?.messageID) {
                    global.GoatBot.onReply.set(String(info.messageID), {
                        commandName: module.exports.config.name,
                        author: uid
                    });
                }
            }, msgID);
        }
    } catch (err) {
        console.error("Reply Error:", err.message);
        return api.sendMessage(`⚠️ Connection ektu slow, abar reply dao! ${getEmoji()}`, String(event.threadID), toMsgId(event.messageID));
    }
};

module.exports.onChat = async ({ api, event, usersData }) => {
    if (!event.body) return;

    const body = event.body.toLowerCase();
    const triggers = ["baby", "bby", "citti", "pori", "বট", "বেবি", "বটু", "বটলা", "পরি", "পরী", "চিট্টি", "bot", "botla", "botu", "@hi na ta"];
    const hasTrigger = triggers.some(t => body.startsWith(t));
    const prefix = global.GoatBot?.config?.prefix;
    const hasPrefix = prefix && body.startsWith(String(prefix).toLowerCase());

    if (hasTrigger && !hasPrefix) {
        const triggerUsed = triggers.find(t => body.startsWith(t));
        const rawText = body.slice(triggerUsed.length).trim();
        const cleanedText = cleanText(rawText);

        const uid = String(event.senderID);
        const threadID = String(event.threadID);
        const msgID = toMsgId(event.messageID);
        const userData = await usersData.get(uid);

        let displayName = userData?.name || "User";
        if (uid == "61585634146171") displayName = "Sir";
        else if (uid == "61583939430347") displayName = "Ma'am";

        if (!cleanedText) {
            return api.sendMessage(`Yes ${displayName}, bolo ki bolbe? ${getEmoji()}`, threadID, (error, info) => {
                if (!error && info?.messageID) {
                    global.GoatBot.onReply.set(String(info.messageID), {
                        commandName: module.exports.config.name,
                        author: uid
                    });
                }
            });
        }

        try {
            const res = await axios.get(`${baseApiUrl}`, { params: { text: cleanedText }, timeout: 20000 });
            if (res.data && res.data.reply) {
                return api.sendMessage(`${res.data.reply} ${getEmoji()}`, threadID, (error, info) => {
                    if (!error && info?.messageID) {
                        global.GoatBot.onReply.set(String(info.messageID), {
                            commandName: module.exports.config.name,
                            author: uid
                        });
                    }
                }, msgID);
            }
        } catch (err) {
            console.log("onChat Busy");
        }
    }
};
