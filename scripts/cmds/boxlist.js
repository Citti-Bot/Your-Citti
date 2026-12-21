const moment = require("moment-timezone");

async function sendRaw(api, body, threadID, replyToMessage = null) {
	const tid = String(threadID);
	const payload = String(body);

	if (typeof api.sendMessage !== "function") {
		throw new Error("api.sendMessage is not a function");
	}

	// আপনার FCA-এর sendMessage Promise-only (3rd arg = replyToMessage)
	if (api.sendMessage.constructor?.name === "AsyncFunction") {
		return replyToMessage
			? api.sendMessage(payload, tid, String(replyToMessage))
			: api.sendMessage(payload, tid);
	}

	// অন্য কোনো FCA ফর্কে ফিরে গেলে callback fallback
	return new Promise((resolve, reject) => {
		const cb = (err, info) => (err ? reject(err) : resolve(info || null));
		try {
			const maybePromise = replyToMessage
				? api.sendMessage(payload, tid, cb, String(replyToMessage))
				: api.sendMessage(payload, tid, cb);

			if (maybePromise && typeof maybePromise.then === "function") {
				maybePromise.then(resolve).catch(reject);
			}
		} catch (err) {
			reject(err);
		}
	});
}

async function deleteGroupData(threadsData, threadID) {
	const tid = String(threadID);
	const deleted = [];

	if (threadsData) {
		for (const method of ["remove", "delete", "del", "destroy"]) {
			if (typeof threadsData[method] === "function") {
				try {
					await threadsData[method](tid);
					deleted.push(`threadsData.${method}`);
					break;
				} catch (_) {}
			}
		}
	}

	// ইন-মেমোরি / গ্লোবাল ক্যাশ থাকলে সেখান থেকেও সরানো
	const cacheMaps = [
		global.GoatBot?.threadData,
		global.data?.threadData,
		global.client?.threadData
	];
	for (const store of cacheMaps) {
		if (!store) continue;
		if (typeof store.delete === "function") {
			store.delete(tid);
			deleted.push("cache.delete");
		} else if (typeof store === "object" && tid in store) {
			delete store[tid];
			deleted.push("cache.obj");
		}
	}

	return deleted.length > 0;
}

async function leaveAndPurgeGroup(api, threadsData, botID, targetThreadID, msgContent = null) {
	const tid = String(targetThreadID);
	let sentNotice = false;
	let leftGroup = false;
	let errorReason = "";

	if (msgContent) {
		try {
			await sendRaw(api, msgContent, tid);
			sentNotice = true;
		} catch (e) {
			errorReason = e?.message || String(e);
		}
	}

	if (typeof api.removeUserFromGroup === "function") {
		try {
			const res = api.removeUserFromGroup(String(botID), tid);
			if (res && typeof res.then === "function") {
				await res;
			}
			leftGroup = true;
		} catch (e) {
			const msg = e?.errorDescription || e?.message || String(e);
			// পুরনো আইডির গ্রুপে নতুন আইডি না থাকলেও ক্লিনআপের জন্য মার্ক করা
			if (/not in|not part|1545012|participant|permission|forbidden/i.test(msg)) {
				leftGroup = false;
			}
			errorReason = errorReason ? `${errorReason} | ${msg}` : msg;
		}
	} else {
		errorReason = "removeUserFromGroup not available";
	}

	const purgedData = await deleteGroupData(threadsData, tid);

	return {
		tid,
		sentNotice,
		leftGroup,
		purgedData,
		errorReason
	};
}

module.exports = {
	config: {
		name: "boxlist",
		version: "4.0",
		author: "Nawab",
		countDown: 5,
		role: 2,
		description: "Group list, cleanup & management (Reply number or all to leave)",
		category: "admin",
		guide: {
			en: "{pn}\nReply:\n- <number> : Leave that group & delete its data\n- <number> noti <text> : Notify then leave & delete data\n- all : Leave all groups except current & delete all group data\n- all noti <text> : Notify then leave all groups except current & delete data\n- <number> <text> : Send notification only"
		}
	},

	onStart: async function ({ api, event, threadsData }) {
		const threadID = String(event.threadID);
		const senderID = String(event.senderID);

		let threadList = [];
		try {
			threadList = await api.getThreadList(100, null, ["INBOX"]);
		} catch (err) {
			console.error("boxlist getThreadList error:", err?.message || err);
			await sendRaw(api, "❌ গ্রুপ লিস্ট আনতে সমস্যা হয়েছে।", threadID).catch(() => {});
			return;
		}

		// এক্টিভ গ্রুপ + পুরনো আইডির ডেটায় থাকা স্টেল গ্রুপ একত্রিত করা (ডুপ্লিকেট বাদে)
		const mapByID = new Map();

		for (const thread of threadList || []) {
			if (!thread || thread.isGroup !== true) continue;
			const tid = String(thread.threadID);
			mapByID.set(tid, {
				threadID: tid,
				threadName: thread.threadName || thread.name || "Unnamed Group",
				memberCount: Array.isArray(thread.participantIDs) ? thread.participantIDs.length : 0,
				isActive: thread.isSubscribed === true && thread.canReply !== false
			});
		}

		if (threadsData && typeof threadsData.getAll === "function") {
			try {
				const allStored = await threadsData.getAll();
				const entries = Array.isArray(allStored) ? allStored : Object.values(allStored || {});
				for (const item of entries) {
					const tid = String(item?.threadID || item?.id || "");
					if (!tid || tid === threadID || mapByID.has(tid)) continue;
					if (item?.isGroup === false) continue;
					mapByID.set(tid, {
						threadID: tid,
						threadName: item?.threadName || item?.name || "Stale / Old Group",
						memberCount: Array.isArray(item?.members) ? item.members.length : 0,
						isActive: false
					});
				}
			} catch (_) {}
		}

		const groups = Array.from(mapByID.values());
		if (groups.length === 0) {
			await sendRaw(api, "❌ বর্তমানে কোনো গ্রুপ বা সংরক্ষিত গ্রুপ ডেটা পাওয়া যায়নি।", threadID).catch(() => {});
			return;
		}

		let msg = "👑 𝐀𝐂𝐓𝐈𝐕𝐄 & 𝐒𝐀𝐕𝐄𝐃 𝐆𝐑𝐎𝐔𝐏 𝐋𝐈𝐒𝐓 👑\n━━━━━━━━━━━━━━━━━━\n";
		const list = [];
		let num = 1;

		for (const group of groups) {
			const statusTag = group.isActive ? "🟢 Active" : "⚪ Old/Inactive";
			list.push(group);
			msg += `|${num++}| 📂 ${group.threadName} [${statusTag}]\n🆔 ${group.threadID} (${group.memberCount} members)\n━━━━━━━━━━━━━━━━━━\n`;
		}

		msg +=
			"💡 [number] -> Leave group & delete saved data\n" +
			"💡 [number + noti + text] -> Notify, leave & delete data\n" +
			"💡 [all] -> Leave ALL groups (except current) & delete all data\n" +
			"💡 [all + noti + text] -> Notify, leave all (except current) & delete data\n" +
			"💡 [number + text] -> Simple notify";

		try {
			const info = await sendRaw(api, msg, threadID);
			if (info?.messageID && global.GoatBot?.onReply) {
				global.GoatBot.onReply.set(String(info.messageID), {
					commandName: this.config.name,
					messageID: String(info.messageID),
					author: senderID,
					originThreadID: threadID,
					list
				});
			}
		} catch (err) {
			console.error("boxlist sendMessage error:", err?.message || err);
		}
	},

	onReply: async function ({ api, event, Reply, threadsData }) {
		const { author, list, originThreadID } = Reply;
		if (String(event.senderID) !== String(author)) return;

		const threadID = String(event.threadID || originThreadID);
		const currentGroupID = String(originThreadID || threadID);
		const input = (event.body || "").trim();
		if (!input) return;

		const args = input.split(/\s+/);
		const action = (args[0] || "").toLowerCase();

		const sendNotice = async (text) => {
			try {
				return await sendRaw(api, text, threadID, event.messageID);
			} catch (e) {
				console.error("boxlist notice error:", e?.message || e);
				return null;
			}
		};

		const time = moment.tz("Asia/Dhaka").format("hh:mm A");
		let senderName = "Admin";
		try {
			const uid = String(event.senderID);
			if (typeof api.getUserInfo === "function") {
				const res = api.getUserInfo(uid);
				const userInfo = res && typeof res.then === "function" ? await res : res;
				senderName = userInfo?.[uid]?.name || "Admin";
			}
		} catch (_) {}

		const botID = String(api.getCurrentUserID());

		const premiumStyle = (text) => `»—💝— **𝙽𝙾𝚃𝙸𝙵𝙸𝙲𝙰𝚃𝙸𝙾𝙽** —💝—«

 ➤ 𝐓𝐢𝐦𝐞: ${time}
 ➤ 𝐀𝐝𝐦𝐢𝐧: ${senderName}

»———————— 𝐂𝐨𝐧𝐭𝐞𝐧𝐭 ————————«

${text}

»────────────────────«
🌸         Thank You Everyone        🌸`;

		// ১. `all` -> বর্তমান গ্রুপ বাদে বাকি সব গ্রুপ থেকে লিভ + সব গ্রুপের তথ্য মুছে ফেলা
		if (action === "all") {
			const isNotifyThenLeave = args[1]?.toLowerCase() === "noti";
			const rawMsg = isNotifyThenLeave ? args.slice(2).join(" ").trim() : "";
			const formattedMsg = rawMsg ? premiumStyle(rawMsg) : null;

			await sendNotice("⏳ Leaving all other groups (skipping current group) & cleaning saved data...");

			let leftCount = 0;
			let cleanedCount = 0;
			let skippedCurrent = 0;

			for (const group of list) {
				const tid = String(group.threadID);
				if (tid === currentGroupID) {
					skippedCurrent++;
					continue;
				}
				const res = await leaveAndPurgeGroup(api, threadsData, botID, tid, formattedMsg);
				if (res.leftGroup) leftCount++;
				if (res.purgedData) cleanedCount++;
			}

			return sendNotice(
				`✅ Completed.\n` +
				`• Left groups: ${leftCount}\n` +
				`• Deleted saved group data: ${cleanedCount}\n` +
				`• Skipped current group: ${skippedCurrent}`
			);
		}

		// ২. নম্বর দিয়ে রিপ্লাই -> লিভ + তথ্য মুছে ফেলা (বা `noti` থাকলে আগে মেসেজ, অথবা শুধু টেক্সট থাকলে নোটিফিকেশন)
		if (/^\d+$/.test(action)) {
			const index = parseInt(action, 10) - 1;
			const group = list[index];
			if (!group) {
				return sendNotice("⚠️ Invalid group number!");
			}

			const sub = (args[1] || "").toLowerCase();

			// নম্বর + noti + text -> মেসেজ দিয়ে লিভ + তথ্য মুছে ফেলা
			if (sub === "noti") {
				const rawMsg = args.slice(2).join(" ").trim();
				const formattedMsg = rawMsg ? premiumStyle(rawMsg) : null;
				const res = await leaveAndPurgeGroup(api, threadsData, botID, group.threadID, formattedMsg);
				return sendNotice(
					`✅ Processed "${group.threadName}" (${group.threadID})\n` +
					`• Left: ${res.leftGroup ? "Yes" : "No/Already left"}\n` +
					`• Data deleted: ${res.purgedData ? "Yes" : "No"}`
				);
			}

			// নম্বর + l (ব্যাকওয়ার্ড কম্প্যাটিবিলিটি)
			if (sub === "l") {
				const isNoti = args[2]?.toLowerCase() === "noti";
				const rawMsg = isNoti ? args.slice(3).join(" ").trim() : "";
				const formattedMsg = rawMsg ? premiumStyle(rawMsg) : null;
				const res = await leaveAndPurgeGroup(api, threadsData, botID, group.threadID, formattedMsg);
				return sendNotice(
					`✅ Processed "${group.threadName}" (${group.threadID})\n` +
					`• Left: ${res.leftGroup ? "Yes" : "No/Already left"}\n` +
					`• Data deleted: ${res.purgedData ? "Yes" : "No"}`
				);
			}

			// শুধু নম্বর + text -> নোটিফিকেশন পাঠানো
			if (args.length > 1) {
				const messageContent = args.slice(1).join(" ").trim();
				try {
					await sendRaw(api, premiumStyle(messageContent), group.threadID);
					return sendNotice(`✅ Sent to: ${group.threadName}`);
				} catch (_) {
					return sendNotice(`❌ Failed to send to ${group.threadName}.`);
				}
			}

			// শুধু নম্বর -> লিভ + ওই গ্রুপের তথ্য মুছে ফেলা
			const res = await leaveAndPurgeGroup(api, threadsData, botID, group.threadID, null);
			return sendNotice(
				`✅ Processed "${group.threadName}" (${group.threadID})\n` +
				`• Left: ${res.leftGroup ? "Yes" : "No/Already left"}\n` +
				`• Data deleted: ${res.purgedData ? "Yes" : "No"}`
			);
		}

		return sendNotice("⚠️ Wrong format! Reply with <number>, <number noti text>, <all>, <all noti text>, or <number text>.");
	}
};
