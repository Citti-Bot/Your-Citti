if (!global.client.busyList)
	global.client.busyList = {};

if (!global.client.dndNotiCooldown)
	global.client.dndNotiCooldown = {};

if (!global.client.sysDndActive)
	global.client.sysDndActive = false;

if (!global.client.groupDndMap)
	global.client.groupDndMap = {};

const DND_ON_BROADCAST = `╭─ • 「 𝗗𝗢 𝗡𝗢𝗧 𝗗𝗜𝗦𝗧𝗨𝗥𝗕 𝗠𝗢𝗗𝗘 」 • ─╮
│
│ 🔕 My developer "Mr. Nawab" has turned
│    on Do not Disturb Mode.
│ ⛔ So now I have don't permission to
│    talk to anyone.
│ ⏳ Please wait until this mode is
│    turned off.
│
╰──────────────────────────────╯`;

const DND_OFF_BROADCAST = `╭─ • 「 𝗗𝗢 𝗡𝗢𝗧 𝗗𝗜𝗦𝗧𝗨𝗥𝗕 𝗠𝗢𝗗𝗘 」 • ─╮
│
│ 🔕 My developer "Mr. Nawab" has turned
│    off Do not Disturb Mode.
│ 😀 Now I have permission to
│    talk to anyone.
│
╰──────────────────────────────╯`;

const DND_ON_OWNER_MSG = (targetName, reason) => `╭─ • 「 𝗗𝗡𝗗 𝗠𝗢𝗗𝗘 : 𝗢𝗡 」 • ─╮
│
│ 🔒 Do not disturb mode is turned on.
│ 📌 Target: ${targetName}
│ 📝 Reason:
│ ${reason}
│ 👑 Boss now I will not accept any
│    command without your permission.
│
╰────────────────────────────╯`;

const DND_OFF_OWNER_MSG = (targetName) => `╭─ • 「 𝗗𝗡𝗗 𝗠𝗢𝗗𝗘 : 𝗢𝗙𝗙 」 • ─╮
│
│ 🔓 Do not disturb mode is turned off.
│ 📌 Target: ${targetName}
│ ✅ Boss now you have given me
│    permission to accept users command.
│
╰────────────────────────────╯`;

function isBotOwnerOrAdmin(senderID) {
	const id = String(senderID);
	const adminBot = (global.GoatBot?.config?.adminBot || []).map(String);
	const devUsers = (global.GoatBot?.config?.devUsers || []).map(String);
	return adminBot.includes(id) || devUsers.includes(id);
}

async function getJoinedGroups(api, threadsData) {
	const groups = [];
	const seen = new Set();

	try {
		if (typeof api.getThreadList === "function") {
			const list = await api.getThreadList(100, null, ["INBOX"]);
			for (const item of (list || [])) {
				if (item && item.isGroup && item.threadID) {
					const tid = String(item.threadID);
					if (!seen.has(tid)) {
						seen.add(tid);
						groups.push({
							threadID: tid,
							name: item.name || item.threadName || `Group ${tid}`
						});
					}
				}
			}
		}
	}
	catch (e) {
		// fallback to cached threadsData below
	}

	const allThreads = global.db?.allThreadData || [];
	for (const t of allThreads) {
		if (t && t.isGroup && t.threadID) {
			const tid = String(t.threadID);
			if (!seen.has(tid)) {
				let tName = t.threadName;
				if (!tName && threadsData && typeof threadsData.get === "function") {
					const info = await threadsData.get(tid);
					tName = info?.threadName;
				}
				seen.add(tid);
				groups.push({
					threadID: tid,
					name: tName || `Group ${tid}`
				});
			}
		}
	}

	return groups;
}

async function persistDndState(globalData) {
	if (!globalData || typeof globalData.set !== "function")
		return;
	await globalData.set("dndSystemState", {
		sysDndActive: Boolean(global.client.sysDndActive),
		groupDndMap: global.client.groupDndMap || {}
	}, "data");
}

async function loadDndStateIfNeeded(globalData) {
	if (global.client._dndStateLoaded)
		return;
	global.client._dndStateLoaded = true;
	if (!globalData || typeof globalData.get !== "function")
		return;
	const saved = await globalData.get("dndSystemState", "data", null);
	if (saved && typeof saved === "object") {
		global.client.sysDndActive = Boolean(saved.sysDndActive);
		global.client.groupDndMap = saved.groupDndMap && typeof saved.groupDndMap === "object" ? saved.groupDndMap : {};
	}
}

module.exports = {
	config: {
		name: "busy",
		version: "2.0",
		author: "Nawab",
		countDown: 5,
		role: 0,
		description: {
			vi: "bật chế độ không làm phiền theo nhóm hoặc toàn hệ thống",
			en: "turn on do not disturb mode group-wise or for the whole system"
		},
		category: "box chat",
		guide: {
			vi: "   {pn} on: chọn nhóm theo số thứ tự để bật DND"
				+ "\n   {pn} off: chọn nhóm theo số thứ tự để tắt DND"
				+ "\n   {pn} on sys: bật DND cho toàn hệ thống"
				+ "\n   {pn} off sys: tắt DND cho toàn hệ thống",
			en: "   {pn} on: list joined groups by number to turn on DND"
				+ "\n   {pn} off: list active DND groups by number to turn off DND"
				+ "\n   {pn} on sys: turn on DND for whole system"
				+ "\n   {pn} off sys: turn off DND for whole system"
		}
	},

	langs: {
		vi: {
			turnedOff: "✓ | Đã tắt chế độ không làm phiền",
			turnedOn: "✓ | Đã bật chế độ không làm phiền",
			turnedOnWithReason: "✓ | Đã bật chế độ không làm phiền với lý do: %1",
			turnedOnWithoutReason: "✓ | Đã bật chế độ không làm phiền",
			alreadyOn: "Hiện tại người dùng %1 đang bận",
			alreadyOnWithReason: "Hiện tại người dùng %1 đang bận với lý do: %2"
		},
		en: {
			turnedOff: "✓ | Do not disturb mode has been turned off",
			turnedOn: "✓ | Do not disturb mode has been turned on",
			turnedOnWithReason: "✓ | Do not disturb mode has been turned on with reason: %1",
			turnedOnWithoutReason: "✓ | Do not disturb mode has been turned on",
			alreadyOn: "User %1 is currently busy",
			alreadyOnWithReason: "User %1 is currently busy with reason: %2"
		}
	},

	onStart: async function ({ args, message, event, api, threadsData, globalData }) {
		await loadDndStateIfNeeded(globalData);

		const senderID = String(event.senderID || event.userID || "");
		if (!isBotOwnerOrAdmin(senderID))
			return;

		const subCmd = (args[0] || "").toLowerCase();
		const targetScope = (args[1] || "").toLowerCase();

		// পুরো সিস্টেমের জন্য ON / OFF
		if (targetScope === "sys" && (subCmd === "on" || subCmd === "off")) {
			if (subCmd === "on") {
				global.client.sysDndActive = true;
				await persistDndState(globalData);
				return message.reply(DND_ON_OWNER_MSG("Whole System", DND_ON_BROADCAST));
			}
			else {
				global.client.sysDndActive = false;
				await persistDndState(globalData);
				return message.reply(DND_OFF_OWNER_MSG("Whole System"));
			}
		}

		// গ্রুপ ভিত্তিক ON: লিস্ট দেখাবে, নাম্বার দিয়ে রিপ্লাই করলে রিজন চাইবে
		if (subCmd === "on") {
			const groups = await getJoinedGroups(api, threadsData);
			if (!groups.length)
				return message.reply("❌ | No joined groups found.");

			const lines = groups.map((g, idx) => {
				const activeMark = global.client.groupDndMap[g.threadID] ? " [ON]" : "";
				return `${idx + 1}. ${g.name}${activeMark}`;
			});

			const sentMsg = await message.reply(
				`╭─ • 「 𝗦𝗘𝗟𝗘𝗖𝗧 𝗚𝗥𝗢𝗨𝗣 (𝗗𝗡𝗗 𝗢𝗡) 」 • ─╮\n│\n` +
				lines.map(l => `│ ${l}`).join("\n") +
				`\n│\n│ Reply with a group number.\n╰──────────────────────────────╯`
			);

			global.GoatBot.onReply.set(sentMsg.messageID, {
				commandName: this.config.name,
				messageID: sentMsg.messageID,
				author: senderID,
				step: "select_group_on",
				groups
			});
			return;
		}

		// গ্রুপ ভিত্তিক OFF: অন থাকা গ্রুপগুলো নাম্বার অনুযায়ী দেখাবে
		if (subCmd === "off") {
			const allGroups = await getJoinedGroups(api, threadsData);
			const activeGroups = allGroups.filter(g => Boolean(global.client.groupDndMap[g.threadID]));

			if (!activeGroups.length)
				return message.reply("ℹ | No group currently has Do Not Disturb mode turned on.");

			const lines = activeGroups.map((g, idx) => `${idx + 1}. ${g.name}`);
			const sentMsg = await message.reply(
				`╭─ • 「 𝗔𝗖𝗧𝗜𝗩𝗘 𝗗𝗡𝗗 𝗚𝗥𝗢𝗨𝗣𝗦 (𝗢𝗙𝗙) 」 • ─╮\n│\n` +
				lines.map(l => `│ ${l}`).join("\n") +
				`\n│\n│ Reply with a number to turn OFF.\n╰──────────────────────────────╯`
			);

			global.GoatBot.onReply.set(sentMsg.messageID, {
				commandName: this.config.name,
				messageID: sentMsg.messageID,
				author: senderID,
				step: "select_group_off",
				activeGroups
			});
			return;
		}

		return message.reply(
			"Usage:\n" +
			"• busy on — list groups by number to enable DND\n" +
			"• busy off — list active DND groups by number to disable DND\n" +
			"• busy on sys — enable DND for whole system\n" +
			"• busy off sys — disable DND for whole system"
		);
	},

	onReply: async function ({ Reply, event, message, api, globalData }) {
		await loadDndStateIfNeeded(globalData);

		const senderID = String(event.senderID || event.userID || "");
		if (senderID !== String(Reply.author) || !isBotOwnerOrAdmin(senderID))
			return;

		const inputText = (event.body || "").trim();
		if (!inputText)
			return;

		// ধাপ ১: ON করার জন্য গ্রুপ নাম্বার নির্বাচন
		if (Reply.step === "select_group_on") {
			const num = parseInt(inputText, 10);
			if (isNaN(num) || num < 1 || num > Reply.groups.length)
				return message.reply("❌ | Invalid number. Please reply with a valid group number.");

			const selectedGroup = Reply.groups[num - 1];
			global.GoatBot.onReply.delete(event.messageReply.messageID);

			const askReasonMsg = await message.reply(
				`📝 Selected Group: ${selectedGroup.name}\nPlease reply with the reason to turn on Do Not Disturb mode.`
			);

			global.GoatBot.onReply.set(askReasonMsg.messageID, {
				commandName: this.config.name,
				messageID: askReasonMsg.messageID,
				author: senderID,
				step: "enter_reason_on",
				selectedGroup,
				commandThreadID: String(event.threadID)
			});
			return;
		}

		// ধাপ ২: রিজন দিয়ে রিপ্লাই করলে নির্দিষ্ট গ্রুপে DND চালু ও ৫ সেকেন্ড পর ব্রডকাস্ট
		if (Reply.step === "enter_reason_on") {
			const reason = inputText;
			const { selectedGroup, commandThreadID } = Reply;
			global.GoatBot.onReply.delete(event.messageReply.messageID);

			global.client.groupDndMap[selectedGroup.threadID] = {
				enabled: true,
				reason,
				updatedAt: Date.now()
			};
			await persistDndState(globalData);

			// যে গ্রুপ থেকে কমান্ড দিয়েছেন সেখানে অন হওয়ার মেসেজ
			await api.sendMessage(
				DND_ON_OWNER_MSG(selectedGroup.name, reason),
				commandThreadID
			);

			// যে গ্রুপে অন হয়েছে সেখানে ৫ সেকেন্ড পর DND মেসেজ
			setTimeout(async () => {
				try {
					await api.sendMessage(DND_ON_BROADCAST, selectedGroup.threadID);
				}
				catch (e) {
					// ignore send error
				}
			}, 5000);
			return;
		}

		// ধাপ ৩: OFF করার জন্য অন থাকা গ্রুপ নাম্বার নির্বাচন
		if (Reply.step === "select_group_off") {
			const num = parseInt(inputText, 10);
			if (isNaN(num) || num < 1 || num > Reply.activeGroups.length)
				return message.reply("❌ | Invalid number. Please reply with a valid group number.");

			const selectedGroup = Reply.activeGroups[num - 1];
			global.GoatBot.onReply.delete(event.messageReply.messageID);

			delete global.client.groupDndMap[selectedGroup.threadID];
			await persistDndState(globalData);

			// আপনার কাছে অফ হওয়ার মেসেজ
			await message.reply(DND_OFF_OWNER_MSG(selectedGroup.name));

			// ওই গ্রুপে অফ হওয়ার ডিজাইন মেসেজ
			try {
				await api.sendMessage(DND_OFF_BROADCAST, selectedGroup.threadID);
			}
			catch (e) {
				// ignore send error
			}
			return;
		}
	},

	onAnyEvent: async function ({ event, message, globalData }) {
		await loadDndStateIfNeeded(globalData);

		const body = (event.body || "").trim();
		const prefix = global.GoatBot?.config?.prefix || "/";
		if (!body.startsWith(prefix))
			return;

		// busy কমান্ড নিজেই যাতে নিজের রিপ্লাই-ইন্টারসেপ্টে আটকে না যায়
		const cmdToken = body.slice(prefix.length).trim().split(/\s+/)[0]?.toLowerCase();
		if (cmdToken === "busy")
			return;

		const senderID = String(event.senderID || event.userID || "");
		if (!senderID || isBotOwnerOrAdmin(senderID))
			return;

		const threadID = String(event.threadID || "");
		const isGroupDndOn = Boolean(threadID && global.client.groupDndMap?.[threadID]);
		const isSysDndOn = Boolean(global.client.sysDndActive);

		if (!isSysDndOn && !isGroupDndOn)
			return;

		const key = `${threadID || "dm"}_${senderID}`;
		const now = Date.now();
		if (global.client.dndNotiCooldown[key] && now - global.client.dndNotiCooldown[key] < 5000)
			return;

		global.client.dndNotiCooldown[key] = now;
		await message.reply(DND_ON_BROADCAST);
	},

	onChat: async ({ event, message, getLang }) => {
		const { mentions } = event;

		if (!mentions || Object.keys(mentions).length == 0)
			return;
		const arrayMentions = Object.keys(mentions);

		for (const userID of arrayMentions) {
			const reasonBusy = global.db.allUserData.find(item => item.userID == userID)?.data.busy || false;
			if (reasonBusy !== false) {
				return message.reply(
					reasonBusy ?
						getLang("alreadyOnWithReason", mentions[userID].replace("@", ""), reasonBusy) :
						getLang("alreadyOn", mentions[userID].replace("@", "")));
			}
		}
	}
};
								
