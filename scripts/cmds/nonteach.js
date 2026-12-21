const axios = require("axios");
const baseApiUrl = "https://nawab-api-wygb.onrender.com/api/bby";

// অনুমোদিত গ্রুপ আইডির তালিকা
const allowedThreads = ["1843831303531880"];

async function sendMessageSafe(api, msg, threadID, replyToMessage = null) {
	const tid = String(threadID);

	if (typeof api.sendMessage !== "function") {
		throw new Error("api.sendMessage is not a function");
	}

	if (api.sendMessage.constructor?.name === "AsyncFunction") {
		return replyToMessage
			? api.sendMessage(msg, tid, String(replyToMessage))
			: api.sendMessage(msg, tid);
	}

	return new Promise((resolve, reject) => {
		const cb = (err, info) => (err ? reject(err) : resolve(info || null));
		try {
			const maybePromise = replyToMessage
				? api.sendMessage(msg, tid, cb, String(replyToMessage))
				: api.sendMessage(msg, tid, cb);

			if (maybePromise && typeof maybePromise.then === "function") {
				maybePromise.then(resolve).catch(reject);
			}
		} catch (err) {
			reject(err);
		}
	});
}

module.exports.config = {
	name: "nonteach",
	aliases: ["nt"],
	version: "3.7.1",
	author: "Nawab",
	countDown: 5,
	role: 0,
	description: "Learn and answer questions with auto-next feature and group locking.",
	category: "chat",
	guide: "{pn} OR {pn} repeat"
};

// --- মেইন প্রশ্ন পাঠানোর ফাংশন ---
async function sendQuestion(api, event, args, commandName) {
	const threadID = String(event.threadID);
	const senderID = String(event.senderID);
	const prefix = global.GoatBot?.config?.prefix || "!";

	// থ্রেড লক চেক
	if (!allowedThreads.includes(threadID)) {
		return sendMessageSafe(
			api,
			`⚠️ Access Restrictions! This group doesn't have permission to teach me.\n\nYou can teach me on our official groups. To join our support group, type: ${prefix}supportgc`,
			threadID,
			event.messageID
		);
	}

	try {
		const type = args && args[0] === "repeat" ? "repeat" : "new";
		const response = await axios.get(`${baseApiUrl}/questions?type=${type}`);
		const randomQuestion = response.data?.question;

		if (!randomQuestion) throw new Error("No question found");

		const msg = type === "repeat"
			? `🔄 **Repeat Question (Add more answers):**\n\n"${randomQuestion}"`
			: `🧠 **Next Unanswered Question:**\n\n"${randomQuestion}"`;

		const info = await sendMessageSafe(
			api,
			`${msg}\n\n💬 Reply with answer!`,
			threadID,
			event.messageID
		);

		if (info?.messageID && global.GoatBot?.onReply) {
			global.GoatBot.onReply.set(String(info.messageID), {
				commandName,
				messageID: String(info.messageID),
				type: "teach_reply",
				question: randomQuestion,
				author: senderID,
				args
			});
		}

		return info;
	} catch (e) {
		return sendMessageSafe(
			api,
			"⚠️ API Offline or No more questions available right now!",
			threadID
		);
	}
}

module.exports.onStart = async ({ api, event, args }) => {
	return await sendQuestion(api, event, args, module.exports.config.name);
};

module.exports.onReply = async ({ api, event, Reply, usersData, Currencies }) => {
	const { question, author, args, commandName, messageID } = Reply;
	const threadID = String(event.threadID);
	const senderID = String(event.senderID);

	// রিপ্লাই এর ক্ষেত্রেও থ্রেড লক চেক
	if (!allowedThreads.includes(threadID)) return;

	// শুধুমাত্র যে ইউজার !nt লিখেছে সে উত্তর দিলে কাজ করবে
	if (senderID !== String(author)) return;

	try {
		const answer = (event.body || "").trim();
		if (!answer) return;

		const userData = await usersData.get(String(author));
		const teacherName = userData?.name || "Unknown";

		// আপনার API-তে ডাটা সেভ করা
		await axios.get(`${baseApiUrl}/teach`, {
			params: {
				ask: question,
				ans: answer,
				teacher: teacherName
			}
		});

		// রিওয়ার্ড প্রদান
		if (Currencies && typeof Currencies.increaseMoney === "function") {
			await Currencies.increaseMoney(String(author), 1000);
		}

		// লিস্ট এবং স্ট্যাটাস আনা
		let teacherStats;
		try {
			const listRes = await axios.get(`${baseApiUrl}/list`);
			teacherStats = listRes.data?.teachers?.find(t => t.teacher_name === teacherName);
		} catch (_) {}

		// আগের রিপ্লাই হ্যান্ডলারটি মুছে ফেলা
		if (messageID && global.GoatBot?.onReply) {
			global.GoatBot.onReply.delete(String(messageID));
		}

		// সেভ হওয়ার পর কনফার্মেশন পাঠানো
		await sendMessageSafe(
			api,
			`✅ **Saved!**\n👤 Teacher: ${teacherName}\n📚 Total Teachs: ${teacherStats?.teach_count || 1}\n🎁 +1000$ & +100 EXP\n\n🔄 Fetching next question...`,
			threadID
		);

		// পরবর্তী প্রশ্ন পাঠানোর জন্য ফাংশন কল
		return await sendQuestion(api, event, args, commandName || module.exports.config.name);
	} catch (err) {
		console.error("Teach Error:", err.response ? err.response.data : err.message);
		return sendMessageSafe(api, "❌ Error saving reply! Please try again.", threadID);
	}
};
