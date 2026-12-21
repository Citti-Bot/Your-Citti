const axios = require("axios");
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
	return text.replace(/[^\w\s\u0980-\u09FF]/gi, "").replace(/\s+/g, " ").trim().toLowerCase();
}

function toMsgId(id) {
	if (id === undefined || id === null || id === "") return undefined;
	return String(id).valueOf();
}

async function sendMessageSafe(api, msg, threadID, replyToMessage = null) {
	const tid = String(threadID);
	const cleanReplyID = toMsgId(replyToMessage);

	if (typeof api.sendMessage !== "function") {
		throw new Error("api.sendMessage is not a function");
	}

	if (api.sendMessage.constructor?.name === "AsyncFunction") {
		return cleanReplyID
			? api.sendMessage(msg, tid, cleanReplyID)
			: api.sendMessage(msg, tid);
	}

	return new Promise((resolve, reject) => {
		const cb = (err, info) => (err ? reject(err) : resolve(info || null));
		try {
			const maybePromise = cleanReplyID
				? api.sendMessage(msg, tid, cb, cleanReplyID)
				: api.sendMessage(msg, tid, cb);

			if (maybePromise && typeof maybePromise.then === "function") {
				maybePromise.then(resolve).catch(reject);
			}
		} catch (err) {
			reject(err);
		}
	});
}

function registerReply(messageID, uid) {
	if (!messageID || !global.GoatBot?.onReply) return;
	global.GoatBot.onReply.set(String(messageID), {
		commandName: module.exports.config.name,
		author: String(uid)
	});
}

module.exports.config = {
	name: "citti",
	aliases: ["baby", "hinata", "bby"],
	version: "3.5.4",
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
	if (uid === "61586632438983") displayName = "Boss";
	else if (uid === "61586354826910") displayName = "Ma'am";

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

			const info = await sendMessageSafe(api, randomMsg, threadID, msgID);
			registerReply(info?.messageID, uid);
			return info;
		}

		if (args[0] === "teach") {
			if (!allowedThreads.includes(threadID)) {
				return sendMessageSafe(
					api,
					`⚠️ Access Restrictions! This group doesn't have permission to teach me. ${getEmoji()}`,
					threadID,
					msgID
				);
			}
			const content = dipto.replace(/^teach\s*/i, "");
			const [questionsRaw, answersRaw] = content.split(/\s*-\s*/);
			if (!questionsRaw || !answersRaw) {
				return sendMessageSafe(api, "❌ Invalid format! Use: teach q1+q2 - a1+a2", threadID, msgID);
			}

			const questions = questionsRaw.split(/\s*\+\s*/).filter(Boolean);
			const answers = answersRaw.split(/\s*\+\s*/).filter(Boolean);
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
			} catch (_) {
				console.log("Stats error");
			}

			const successMsg =
				`╭───『 **SUCCESSFUL** 』───⟡\n` +
				`│ 📝 **Questions:** ${questions.length}\n` +
				`│ 📩 **Answers:** ${answers.length}\n` +
				`│ 👤 **Teacher:** ${teacherName}\n` +
				`│ 📊 **Your Total Teach:** ${teacherTeachCount}\n` +
				`╰───────────────⟡ ${getEmoji()}`;
			return sendMessageSafe(api, successMsg, threadID, msgID);
		}

		if (args[0] === "remove") {
			if (!allowedThreads.includes(threadID)) {
				return sendMessageSafe(api, `⚠️ Access Restrictions! ${getEmoji()}`, threadID, msgID);
			}
			const content = dipto.replace(/^remove\s*/i, "");
			const [ask, ans] = content.split(/\s*-\s*/);
			const res = await axios.get(`${baseApiUrl}/remove`, {
				params: { ask: cleanText(ask), ans: (ans || "").trim() },
				timeout: 15000
			});
			return sendMessageSafe(
				api,
				res.data?.status === "success" ? `✅ Removed! ${getEmoji()}` : `❌ Not found! ${getEmoji()}`,
				threadID,
				msgID
			);
		}

		if (args[0] === "list" || args[0] === "top" || args[0] === "total") {
			const res = await axios.get(`${baseApiUrl}/${args[0]}`, { timeout: 15000 });
			let msg = "";
			if (args[0] === "list") {
				msg = `📜 **Teacher Contributions:**\n` + (res.data?.teachers || []).map((t, i) => `${i + 1}. ${t.teacher_name} [${t.teach_count}]`).join("\n");
			}
			if (args[0] === "top") {
				msg = `🌟 **Top 10 Contributors:**\n` + (res.data?.top_10_teachers || []).map((t, i) => `🏆 ${i + 1}. ${t.teacher_name} (${t.teach_count})`).join("\n");
			}
			if (args[0] === "total") {
				msg = `📊 **Global Database:** ${res.data?.total_commands} entries.`;
			}
			return sendMessageSafe(api, `${msg} ${getEmoji()}`, threadID, msgID);
		}

		const chatRes = await axios.get(`${baseApiUrl}`, {
			params: { text: cleanedDipto },
			timeout: 20000
		});

		if (chatRes.data && chatRes.data.reply) {
			const info = await sendMessageSafe(api, `${chatRes.data.reply} ${getEmoji()}`, threadID, msgID);
			registerReply(info?.messageID, uid);
			return info;
		}
		throw new Error("Empty Response");
	} catch (e) {
		console.error("API Error:", e.message);
		return sendMessageSafe(
			api,
			`⚠️ Database bitore ekkhon ektu jhamela hocche, abr try koro dear ${displayName}! ${getEmoji()}`,
			threadID,
			msgID
		);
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
			const info = await sendMessageSafe(api, `${res.data.reply} ${getEmoji()}`, threadID, msgID);
			registerReply(info?.messageID, uid);
			return info;
		}
	} catch (err) {
		console.error("Reply Error:", err.message);
		return sendMessageSafe(
			api,
			`⚠️ Connection ektu slow, abar reply dao! ${getEmoji()}`,
			String(event.threadID),
			toMsgId(event.messageID)
		);
	}
};

module.exports.onChat = async ({ api, event, usersData }) => {
	if (!event.body) return;

	const uid = String(event.senderID);
	const botID = typeof api.getCurrentUserID === "function" ? String(api.getCurrentUserID()) : "";
	if (botID && uid === botID) return;

	const body = event.body.toLowerCase().trim();
	const triggers = [
		"baby", "bby", "citti", "pori", "বট", "বেবি", "বটু", "বটলা", "পরি", "পরী", "চিট্টি", "bot", "botla", "botu", "@hi na ta"
	];
	const prefix = global.GoatBot?.config?.prefix;
	const hasPrefix = prefix && body.startsWith(String(prefix).toLowerCase());
	if (hasPrefix) return;

	const triggerUsed = triggers.find(t => body === t || body.startsWith(`${t} `) || body.startsWith(`${t},`));
	if (!triggerUsed) return;

	const rawText = body.slice(triggerUsed.length).replace(/^[\s,]+/, "").trim();
	const cleanedText = cleanText(rawText);

	const threadID = String(event.threadID);
	const msgID = toMsgId(event.messageID);
	const userData = await usersData.get(uid);

	let displayName = userData?.name || "User";
	if (uid === "61586632438983" || uid === "61585634146171") displayName = "Boss";
	else if (uid === "61586354826910" || uid === "61583939430347") displayName = "Ma'am";

	if (!cleanedText) {
		const info = await sendMessageSafe(api, `Yes ${displayName}, bolo ki bolbe? ${getEmoji()}`, threadID, msgID);
		registerReply(info?.messageID, uid);
		return info;
	}

	try {
		const res = await axios.get(`${baseApiUrl}`, { params: { text: cleanedText }, timeout: 20000 });
		if (res.data && res.data.reply) {
			const info = await sendMessageSafe(api, `${res.data.reply} ${getEmoji()}`, threadID, msgID);
			registerReply(info?.messageID, uid);
			return info;
		}
	} catch (err) {
		console.log("onChat Busy");
	}
};
