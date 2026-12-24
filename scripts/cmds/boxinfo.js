const axios = require("axios");

module.exports = {
	config: {
		name: "boxinfo",
		aliases: ["groupinfo", "threadinfo"],
		version: "1.1.0",
		role: 2,
		author: "Nawab",
		description: "Get detailed information about the group.",
		category: "information",
		guide: {
			en: "{pn}"
		},
		countDown: 2
	},

	onStart: async function ({ api, event }) {
		const { threadID } = event;

		try {
			const threadInfo = await api.getThreadInfo(threadID);
			if (!threadInfo) {
				return api.sendMessage("গ্রুপের তথ্য পাওয়া যায়নি।", threadID);
			}

			const {
				threadName,
				participantIDs = [],
				adminIDs = [],
				approvalMode,
				emoji,
				color,
				messageCount,
				userInfo = [],
				imageSrc
			} = threadInfo;

			// সরাসরি getThreadInfo-এর userInfo থেকে লিঙ্গ গণনা (কোনো এক্সট্রা API কল ছাড়া)
			let maleCount = 0;
			let femaleCount = 0;
			let otherCount = 0;

			for (const u of userInfo) {
				const g = String(u?.gender || "").toLowerCase();
				if (g === "male" || g === "2") maleCount++;
				else if (g === "female" || g === "1") femaleCount++;
				else otherCount++;
			}

			const groupIcon = imageSrc || "https://i.imgur.com/6eSrt99.png";

			const infoMessage =
				`✨ 𝗚𝗥𝗢𝗨𝗣 𝗜𝗡𝗙𝗢𝗥𝗠𝗔𝗧𝗜𝗢𝗡 ✨\n` +
				`▬▬▬▬▬▬▬▬▬▬▬▬▬▬\n\n` +
				`📝 𝗡𝗮𝗺𝗲: ${threadName || "No Name"}\n` +
				`🆔 𝗜𝗗: ${threadID}\n` +
				`🎨 𝗧𝗵𝗲𝗺𝗲: ${color ? `#${color}` : "Default"}\n` +
				`🎭 𝗘𝗺𝗼𝗷𝗶: ${emoji || "👍"}\n` +
				`🛡️ 𝗔𝗽𝗽𝗿𝗼𝘃𝗮𝗹 𝗠𝗼𝗱𝗲: ${approvalMode ? "On" : "Off"}\n` +
				`💬 𝗧𝗼𝘁𝗮𝗹 𝗠𝗲𝘀𝘀𝗮𝗴𝗲𝘀: ${messageCount ?? "N/A"}\n\n` +
				`👥 𝗧𝗼𝘁𝗮𝗹 𝗠𝗲𝗺𝗯𝗲𝗿𝘀: ${participantIDs.length}\n` +
				`♂️ 𝗠𝗮𝗹𝗲: ${maleCount} | ♀️ 𝗙𝗲𝗺𝗮𝗹𝗲: ${femaleCount}` +
				(otherCount ? ` | ❔ 𝗢𝘁𝗵𝗲𝗿: ${otherCount}` : "") +
				`\n👮 𝗔𝗱𝗺𝗶𝗻𝘀: ${adminIDs.length}\n\n` +
				`▬▬▬▬▬▬▬▬▬▬▬▬▬▬\n` +
				`👑 𝗕𝗼𝘁 𝗢𝘄𝗻𝗲𝗿: Shahryar Sabu`;

			// ইমেজ ফেইল করলেও যেন টেক্সট মেসেজ চলে যায়
			try {
				const imgRes = await axios.get(groupIcon, {
					responseType: "stream",
					timeout: 15000
				});
				return await api.sendMessage(
					{
						body: infoMessage,
						attachment: imgRes.data
					},
					threadID
				);
			} catch (_) {
				return await api.sendMessage(infoMessage, threadID);
			}
		} catch (error) {
			console.error("boxinfo error:", error);
			return api.sendMessage("তথ্য সংগ্রহ করতে সমস্যা হয়েছে।", threadID);
		}
	}
};
