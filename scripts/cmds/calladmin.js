const { getStreamsFromAttachment } = global.utils;
const moment = require("moment-timezone");
const mediaTypes = ["photo", "png", "animated_image", "video", "audio"];

// Admin Group ID
const ADMIN_GROUP_ID = "1843831303531880";

// Admin List for Fallback & Confirmation
const ADMIN_LIST = [
	{ name: "Shahryar Sabu (NAWAB)", id: "61586632438983" }
];

const FALLBACK_DELAY_MS = 30 * 1000;
const pendingGroupSessions = new Map(); // sessionKey -> { repliedInGroup, timer, dmMessageIDs }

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

function registerReply(messageID, data) {
	if (!messageID || !global.GoatBot?.onReply) return;
	global.GoatBot.onReply.set(String(messageID), {
		...data,
		messageID: String(messageID)
	});
}

function clearSessionTimer(sessionKey) {
	const session = pendingGroupSessions.get(sessionKey);
	if (session?.timer) {
		clearTimeout(session.timer);
		session.timer = null;
	}
}

module.exports = {
	config: {
		name: "calladmin",
		aliases: ["callad", "calldev"],
		version: "3.6",
		author: "AkHi",
		countDown: 5,
		role: 0,
		description: "Send report to admin group with 30s DM fallback and channel lock",
		category: "contacts admin",
		guide: "{pn} <message>"
	},

	onStart: async function ({ args, message, event, usersData, threadsData, api, commandName }) {
		const { senderID, threadID, isGroup, messageID } = event;

		if (!args[0]) return message.reply("❌ Please enter a message for the admins.");

		const time = moment.tz("Asia/Dhaka").format("hh:mm A");
		const senderName = await usersData.getName(senderID);

		let groupName = "Private Message";
		if (isGroup) {
			try {
				const threadInfo = await (threadsData || global.threadsData).get(threadID);
				groupName = threadInfo?.threadName || "Unnamed Group";
			} catch (e) {
				groupName = "Group Chat";
			}
		}

		const sessionKey = `${String(threadID)}_${String(messageID)}_${Date.now()}`;
		const body = "»—☀️— **𝙲𝙰𝙻𝙻 𝙰𝙳𝙼𝙸𝙽** —☀️—«\n\n"
			+ ` ➤ 𝐓𝐢𝐦𝐞: ${time}\n`
			+ ` ➤ 𝐔𝐬𝐞𝐫: ${senderName}\n`
			+ ` ➤ 𝐔𝐈𝐃: ${senderID}\n`
			+ ` ➤ 𝐆𝐫𝐨𝐮𝐩: ${groupName}\n\n`
			+ `»——— 𝐂𝐨𝐧𝐭𝐞𝐧𝐭 ———«\n\n${args.join(" ")}\n\n`
			+ `»─────────────────«\n💬 Reply to chat`;

		const payload = { body, mentions: [{ id: String(senderID), tag: senderName }] };

		try {
			const groupInfo = await sendMessageSafe(api, payload, ADMIN_GROUP_ID);

			if (!groupInfo?.messageID) {
				return message.reply("❌ Error: Could not send message to Admin Group.");
			}

			const session = {
				sessionKey,
				repliedInGroup: false,
				channel: null, // "group" | "inbox"
				lockedAdminID: null,
				timer: null,
				dmMessageIDs: []
			};
			pendingGroupSessions.set(sessionKey, session);

			registerReply(groupInfo.messageID, {
				commandName,
				sessionKey,
				threadID: String(threadID),
				messageIDSender: String(messageID),
				type: "userCallAdmin",
				targetType: "group"
			});

			// ৩০ সেকেন্ডের মধ্যে গ্রুপে রিপ্লাই না এলে অ্যাডমিনদের পার্সোনাল ইনবক্সেও পাঠানো
			session.timer = setTimeout(async () => {
				const current = pendingGroupSessions.get(sessionKey);
				if (!current || current.repliedInGroup || current.channel) return;

				for (const admin of ADMIN_LIST) {
					const adminID = String(admin.id);
					if (!adminID || adminID === String(ADMIN_GROUP_ID)) continue;
					try {
						const dmInfo = await sendMessageSafe(api, body, adminID);
						if (dmInfo?.messageID) {
							current.dmMessageIDs.push(String(dmInfo.messageID));
							registerReply(dmInfo.messageID, {
								commandName,
								sessionKey,
								threadID: String(threadID),
								messageIDSender: String(messageID),
								type: "userCallAdmin",
								targetType: "inbox",
								adminID
							});
						}
					} catch (err) {
						console.error(`calladmin DM fallback error (${adminID}):`, err?.message || err);
					}
				}
			}, FALLBACK_DELAY_MS);

			const adminInfo = ADMIN_LIST.map(ad => `${ad.name} : ${ad.id}`).join("\n");
			const response = `✅ Your Call Admin Message sent to ${ADMIN_LIST.length} admin Successfully:\n`
				+ `»────────────────────«\n`
				+ `${adminInfo}\n`
				+ `»────────────────────«\n`
				+ `*please wait for admin response!`;

			return message.reply(response);
		} catch (e) {
			console.error("calladmin onStart error:", e);
			return message.reply("❌ Error: Could not send message to Admin Group. Make sure the bot is a member of that group.");
		}
	},

	onReply: async ({ args, event, api, message, Reply, usersData, threadsData, commandName }) => {
		const { type, threadID, messageIDSender, sessionKey, targetType } = Reply;
		const replySenderID = String(event.senderID);
		const replyThreadID = String(event.threadID);
		const isAdmin = ADMIN_LIST.some(ad => String(ad.id) === replySenderID);

		const session = sessionKey ? pendingGroupSessions.get(sessionKey) : null;

		// চ্যানেল লক চেক: গ্রুপে লক হলে ইনবক্সের রিপ্লাই ইগনোর, ইনবক্সে লক হলে গ্রুপের রিপ্লাই ইগনোর
		if (session?.channel === "group" && replyThreadID !== String(ADMIN_GROUP_ID)) {
			return;
		}
		if (session?.channel === "inbox" && replyThreadID === String(ADMIN_GROUP_ID)) {
			return;
		}
		if (session?.channel === "inbox" && session.lockedAdminID && isAdmin && replySenderID !== session.lockedAdminID) {
			return;
		}

		const senderName = await usersData.getName(event.senderID);
		const time = moment.tz("Asia/Dhaka").format("hh:mm A");
		const rawAttachments = Array.isArray(event.attachments) ? event.attachments : [];
		const attachments = rawAttachments.filter(item => mediaTypes.includes(item.type));

		const isUserToAdmin = type === "userCallAdmin";

		// প্রথম অ্যাডমিন রিপ্লাইয়ের ভিত্তিতে চ্যানেল লক সেট করা
		if (isUserToAdmin && session && !session.channel) {
			if (replyThreadID === String(ADMIN_GROUP_ID)) {
				session.repliedInGroup = true;
				session.channel = "group";
				clearSessionTimer(sessionKey);
			} else {
				session.channel = "inbox";
				session.lockedAdminID = replySenderID;
				clearSessionTimer(sessionKey);
			}
		}

		let body = "";
		if (isUserToAdmin) {
			body = `»—📩— **𝐀𝐃𝐌𝐈𝐍 𝐑𝐄𝐒𝐏𝐎𝐍𝐒𝐄** —📩—«\n\n ➤ 𝐓𝐢𝐦𝐞: ${time}\n ➤ 𝐀𝐝𝐦𝐢𝐧: ${senderName}\n\n»——— 𝐂𝐨𝐧𝐭𝐞𝐧𝐭 ———«\n\n${args.join(" ")}\n\n»─────────────────«\n✍️ Reply to continue`;
		} else {
			let groupName = "Private Message";
			try {
				const threadInfo = await threadsData.get(event.threadID);
				groupName = threadInfo?.threadName || "Unnamed Group";
			} catch (e) {
				groupName = "Group Chat";
			}

			body = `»—👤— **𝐔𝐒𝐄𝐑 𝐑𝐄𝐏𝐋𝐘** —👤—«\n\n ➤ 𝐓𝐢𝐦𝐞: ${time}\n ➤ 𝐔𝐬𝐞𝐫: ${senderName}\n ➤ 𝐆𝐫𝐨𝐮𝐩: ${groupName}\n\n»——— 𝐂𝐨𝐧𝐭𝐞𝐧𝐭 ———«\n\n${args.join(" ")}\n\n»─────────────────«\n💬 Reply to chat`;
		}

		const payload = {
			body,
			mentions: [{ id: replySenderID, tag: senderName }]
		};

		if (attachments.length > 0 && typeof getStreamsFromAttachment === "function") {
			try {
				const streams = await getStreamsFromAttachment(attachments);
				if (Array.isArray(streams) && streams.length > 0) {
					payload.attachment = streams;
				}
			} catch (e) {
				console.error("calladmin attachment error:", e);
			}
		}

		// চ্যানেল লক অনুযায়ী গন্তব্য নির্ধারণ
		let destThreadID = threadID;
		let nextTargetType = targetType || "group";

		if (isUserToAdmin) {
			if (session?.channel === "inbox") {
				destThreadID = replySenderID;
				nextTargetType = "inbox";
			} else {
				destThreadID = String(threadID);
				nextTargetType = "group";
			}
		} else {
			if (session?.channel === "inbox" && session.lockedAdminID) {
				destThreadID = session.lockedAdminID;
				nextTargetType = "inbox";
			} else {
				destThreadID = String(ADMIN_GROUP_ID);
				nextTargetType = "group";
			}
		}

		try {
			const info = await sendMessageSafe(api, payload, destThreadID, messageIDSender);

			if (info?.messageID) {
				registerReply(info.messageID, {
					commandName,
					sessionKey,
					threadID: String(event.threadID),
					messageIDSender: String(event.messageID),
					type: isUserToAdmin ? "adminReply" : "userCallAdmin",
					targetType: nextTargetType,
					adminID: session?.channel === "inbox" ? session.lockedAdminID : undefined
				});
			}

			return message.reply(isUserToAdmin ? `✅ Response sent successfully!` : `✅ Your reply has been sent to admins!`);
		} catch (e) {
			console.error("calladmin onReply error:", e);
			return message.reply("❌ Failed to send reply.");
		}
	}
};
