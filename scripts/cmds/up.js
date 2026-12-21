const os = require("os");

function formatDuration(seconds) {
	const d = Math.floor(seconds / (3600 * 24));
	const h = Math.floor((seconds % (3600 * 24)) / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = Math.floor(seconds % 60);

	const parts = [];
	if (d > 0) parts.push(`${d} 𝗱𝗮𝘆𝘀`);
	if (h > 0) parts.push(`${h} 𝗵𝗼𝘂𝗿𝘀`);
	if (m > 0) parts.push(`${m} 𝗺𝗶𝗻𝘂𝘁𝗲𝘀`);
	if (s > 0 || parts.length === 0) parts.push(`${s} 𝘀𝗲𝗰𝗼𝗻𝗱𝘀`);

	return parts.join(" ");
}

async function sendSafe(api, message, event, text) {
	if (message && typeof message.reply === "function") {
		try {
			return await message.reply(text);
		} catch (_) {}
	}

	const tid = String(event.threadID);
	const mid = event.messageID ? String(event.messageID) : undefined;

	if (api.sendMessage.constructor?.name === "AsyncFunction") {
		return mid ? api.sendMessage(text, tid, mid) : api.sendMessage(text, tid);
	}

	return new Promise((resolve, reject) => {
		const cb = (err, info) => (err ? reject(err) : resolve(info || null));
		try {
			const res = mid ? api.sendMessage(text, tid, cb, mid) : api.sendMessage(text, tid, cb);
			if (res && typeof res.then === "function") res.then(resolve).catch(reject);
		} catch (e) {
			reject(e);
		}
	});
}

module.exports = {
	config: {
		name: "uptime",
		aliases: ["upt", "up", "runtime"],
		version: "1.6",
		author: "Nawab",
		countDown: 5,
		role: 0,
		category: "system",
		guide: { en: "{pn}" }
	},

	onStart: async function ({ api, message, event, threadsData, usersData }) {
		try {
			const botID = typeof api.getCurrentUserID === "function" ? String(api.getCurrentUserID()) : "";

			// সিস্টেম ও প্রসেস আপটাইম
			const systemUptime = formatDuration(os.uptime());
			const processUptime = formatDuration(process.uptime());

			// মেমোরি ক্যালকুলেশন
			const totalMemGB = os.totalmem() / (1024 * 1024 * 1024);
			const freeMemGB = os.freemem() / (1024 * 1024 * 1024);
			const totalMemory = totalMemGB.toFixed(2);
			const freeMemory = freeMemGB.toFixed(2);
			const usedMemory = Math.max(0, totalMemGB - freeMemGB).toFixed(2);

			// বর্তমান অ্যাকাউন্টের লাইভ গ্রুপ ও সেসব গ্রুপের ইউনিক ইউজার
			let totalUsers = 0;
			let totalThreads = 0;
			let usedLiveAccountData = false;

			if (typeof api.getThreadList === "function") {
				try {
					const threadList = await api.getThreadList(200, null, ["INBOX"]);
					const activeGroups = (Array.isArray(threadList) ? threadList : []).filter(
						(t) =>
							t &&
							t.isGroup === true &&
							t.isSubscribed !== false &&
							t.canReply !== false
					);

					const groupIDs = new Set();
					const activeUserIDs = new Set();

					for (const t of activeGroups) {
						const tid = String(t.threadID || "");
						if (tid) groupIDs.add(tid);

						if (Array.isArray(t.participantIDs)) {
							for (const uid of t.participantIDs) {
								const id = String(uid || "");
								if (id && id !== botID) activeUserIDs.add(id);
							}
						} else if (Array.isArray(t.userInfo)) {
							for (const u of t.userInfo) {
								const id = String(u?.id || "");
								if (id && id !== botID) activeUserIDs.add(id);
							}
						}
					}

					totalThreads = groupIDs.size;
					totalUsers = activeUserIDs.size;
					usedLiveAccountData = true;
				} catch (_) {
					usedLiveAccountData = false;
				}
			}

			// ফলব্যাক: লাইভ থ্রেড লিস্ট না পাওয়া গেলে ডাটাবেস থেকে নেওয়া
			if (!usedLiveAccountData) {
				const allUsers = await usersData.getAll().catch(() => []);
				const allThreads = await threadsData.getAll().catch(() => []);
				totalUsers = Array.isArray(allUsers) ? allUsers.length : 0;
				totalThreads = Array.isArray(allThreads) ? allThreads.length : 0;
			}

			const msg =
				`╭──✦ [ 𝗨𝗽𝘁𝗶𝗺𝗲 𝗜𝗻𝗳𝗼𝗿𝗺𝗮𝘁𝗶𝗼𝗻 ]\n` +
				`├‣ 🕒 𝗦𝘆𝘀𝘁𝗲𝗺 𝗨𝗽𝘁𝗶𝗺𝗲: ${systemUptime}\n` +
				`╰‣ ⏱ 𝗣𝗿𝗼𝗰𝗲𝘀𝘀 𝗨𝗽𝘁𝗶𝗺𝗲: ${processUptime}\n\n` +
				`╭──✦ [ 𝗦𝘆𝘀𝘁𝗲𝗺 𝗜𝗻𝗳𝗼𝗿𝗺𝗮𝘁𝗶𝗼𝗻 ]\n` +
				`├‣ 📡 𝗢𝗦: 𝗟𝗶𝗻𝘂𝘅 ${os.release()}\n` +
				`├‣ 🛡 𝗖𝗼𝗿𝗲𝘀: ${os.cpus().length}\n` +
				`├‣ 🔍 𝗔𝗿𝗰𝗵𝗶𝘁𝗲𝗰𝘁𝘂𝗿𝗲: ${os.arch()}\n` +
				`├‣ 🖥 𝗡𝗼𝗱𝗲 𝗩𝗲𝗿𝘀𝗶𝗼𝗻: ${process.version}\n` +
				`├‣ 📈 𝗧𝗼𝘁𝗮𝗹 𝗠𝗲𝗺𝗼𝗿𝘆: ${totalMemory} 𝗚𝗕\n` +
				`├‣ 📉 𝗙𝗿𝗲𝗲 𝗠𝗲𝗺𝗼𝗿𝘆: ${freeMemory} 𝗚𝗕\n` +
				`├‣ 📊 𝗥𝗔𝗠 𝗨𝘀𝗮𝗴𝗲: ${usedMemory} 𝗚𝗕\n` +
				`├‣ 👥 𝗧𝗼𝘁𝗮𝗹 𝗨𝘀𝗲𝗿𝘀: ${totalUsers} 𝗺𝗲𝗺𝗯𝗲𝗿𝘀\n` +
				`├‣ 📂 𝗧𝗼𝘁𝗮𝗹 𝗧𝗵𝗿𝗲𝗮𝗱𝘀: ${totalThreads} 𝗚𝗿𝗼𝘂𝗽𝘀\n` +
				`╰‣ ♻ 𝗗𝗲𝘃𝗲𝗹𝗼𝗽𝗲𝗿: 𝗡𝗔𝗪𝗔𝗕`;

			return sendSafe(api, message, event, msg);
		} catch (e) {
			console.log(e);
			return sendSafe(api, message, event, "কমান্ডটি চালানোর সময় ডাটাবেস সংযোগে সমস্যা হয়েছে।");
		}
	}
};
