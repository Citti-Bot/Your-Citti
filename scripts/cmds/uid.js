const { findUid } = global.utils;
const regExCheckURL = /^(https?:\/\/)?(www\.|m\.|mbasic\.|web\.)?(facebook\.com|fb\.com|m\.me)\/[^\s]+$/i;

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

async function resolveUidFromLink(api, rawLink) {
	const link = /^https?:\/\//i.test(rawLink) ? rawLink : `https://${rawLink}`;

	// ১. সরাসরি লিংকের ভেতর থেকে Numeric ID (profile.php?id=... বা /1000...)
	const directIdMatch = link.match(/(?:profile\.php\?id=|\/)(\d{5,})(?:[/?&]|$)/i);
	if (directIdMatch?.[1]) {
		return String(directIdMatch[1]);
	}

	// ২. GoatBot-এর findUid চেষ্টা করা
	if (typeof findUid === "function") {
		try {
			const uid = await findUid(link);
			if (uid && /^\d+$/.test(String(uid))) {
				return String(uid);
			}
		} catch (_) {}
	}

	// ৩. username স্লাগ বের করে FCA-এর getUID / getUserID ফলব্যাক
	const slugMatch = link.match(/(?:facebook\.com|fb\.com|m\.me)\/([A-Za-z0-9._-]+)(?:[/?#]|$)/i);
	const slug = slugMatch?.[1];
	if (slug && !["profile.php", "people", "groups", "share", "reel", "watch"].includes(slug.toLowerCase())) {
		for (const fnName of ["getUID", "getUserID"]) {
			if (typeof api?.[fnName] === "function") {
				try {
					const res = await api[fnName](slug);
					const resolved =
						typeof res === "string" || typeof res === "number"
							? String(res)
							: res?.[slug]?.userID || res?.userID || "";
					if (/^\d+$/.test(resolved)) return resolved;
				} catch (_) {}
			}
		}
	}

	return null;
}

module.exports = {
	config: {
		name: "uid",
		version: "1.7",
		author: "AkHi",
		countDown: 5,
		role: 0,
		description: "View facebook user id of user",
		category: "information",
		guide: {
			en: "{pn} [mention/link/reply/blank]"
		}
	},

	onStart: async function ({ api, message, event, args }) {
		const { senderID, messageReply, mentions } = event;

		// ১. রিপ্লাই করলে ওই ইউজারের আইডি দেখাবে
		if (messageReply?.senderID) {
			return sendSafe(api, message, event, String(messageReply.senderID));
		}

		// ২. মেনশন (Tag) করলে আইডি দেখাবে
		const mentionKeys = Object.keys(mentions || {});
		if (mentionKeys.length > 0) {
			let msgMentions = "";
			for (const id of mentionKeys) {
				msgMentions += `${String(mentions[id] || "").replace("@", "")}: ${id}\n`;
			}
			return sendSafe(api, message, event, msgMentions.trim());
		}

		// ৩. প্রোফাইল লিংক দিলে আইডি বের করা (https:// ছাড়াও কাজ করবে)
		if (args[0] && regExCheckURL.test(args[0])) {
			let msg = "";
			for (const link of args) {
				if (!regExCheckURL.test(link)) continue;
				try {
					const uid = await resolveUidFromLink(api, link);
					if (uid) {
						msg += `🆔 UID: ${uid}\n🔗 Link: ${link}\n\n`;
					} else {
						msg += `❌ Could not find UID for this link: ${link}\n\n`;
					}
				} catch (e) {
					msg += `❌ Error: ${link} => ${e?.message || e}\n\n`;
				}
			}
			return sendSafe(api, message, event, msg.trim());
		}

		// ৪. আর্গুমেন্ট না থাকলে নিজের আইডি দেখাবে
		if (args.length === 0) {
			return sendSafe(api, message, event, String(senderID));
		}

		// ৫. অন্য কিছু লিখলে গাইড মেসেজ
		return sendSafe(
			api,
			message,
			event,
			"Please tag someone, reply to a message, or provide a valid Facebook link to view the UID."
		);
	}
};
