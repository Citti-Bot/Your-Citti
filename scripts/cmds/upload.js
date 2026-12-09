const fs = require("fs-extra");
const path = require("path");
const axios = require("axios");

const EXCLUDED_DIRS = new Set([
	"node_modules",
	".git",
	".github",
	".cache",
	"cache",
	"temp",
	"tmp"
]);

function isOwnerOrAdmin(senderID) {
	const id = String(senderID || "");
	const adminBot = (global.GoatBot?.config?.adminBot || []).map(String);
	const devUsers = (global.GoatBot?.config?.devUsers || []).map(String);
	return adminBot.includes(id) || devUsers.includes(id);
}

function getProjectRoot() {
	return process.cwd();
}

function sanitizeFileName(rawName) {
	const cleaned = path.basename(String(rawName || "").trim()).replace(/[<>:"|?*\x00-\x1F]/g, "");
	return cleaned;
}

function isSafeTargetPath(rootDir, targetFilePath) {
	const resolvedRoot = path.resolve(rootDir);
	const resolvedTarget = path.resolve(targetFilePath);
	return resolvedTarget.startsWith(resolvedRoot + path.sep) || resolvedTarget === resolvedRoot;
}

/**
 * প্রজেক্টের ভেতরের ফোল্ডার ও সাব-ফোল্ডারগুলো নেস্টেড ট্রি আকারে সংগ্রহ করে
 */
function buildFolderTree(rootDir, maxDepth = 4) {
	const entries = [];

	function walk(currentDir, prefix, depth) {
		if (depth > maxDepth)
			return;

		let items = [];
		try {
			items = fs.readdirSync(currentDir, { withFileTypes: true })
				.filter(d => d.isDirectory() && !EXCLUDED_DIRS.has(d.name) && !d.name.startsWith("."))
				.sort((a, b) => a.name.localeCompare(b.name));
		} catch (e) {
			return;
		}

		items.forEach((dir, idx) => {
			const isLast = idx === items.length - 1;
			const fullPath = path.join(currentDir, dir.name);
			const relPath = path.relative(rootDir, fullPath).replace(/\\/g, "/");
			const connector = isLast ? "└── " : "├── ";
			const displayLine = `${prefix}${connector}📁 ${dir.name}/`;

			entries.push({
				index: entries.length + 1,
				fullPath,
				relPath,
				displayLine
			});

			const childPrefix = prefix + (isLast ? "    " : "│   ");
			walk(fullPath, childPrefix, depth + 1);
		});
	}

	walk(rootDir, "", 1);
	return entries;
}

function formatAskFileNameBox() {
	return `╭─ • 「 📤 𝗖𝗜𝗧𝗧𝗜 𝗨𝗣𝗟𝗢𝗔𝗗 : 𝗦𝗧𝗘𝗣 𝟭/𝟯 」 • ─╮
│
│ ✨ 𝗕𝗼𝘀𝘀, 𝗘𝗻𝘁𝗲𝗿 𝗬𝗼𝘂𝗿 𝗙𝗶𝗹𝗲 𝗡𝗮𝗺𝗲
│
│ 💡 𝗘𝘅𝗮𝗺𝗽𝗹𝗲: botstats.js / banner.png
│ 💬 Reply to this message with the name.
│
╰───────────────────────────────────╯`;
}

function formatFolderTreeBox(fileName, folders) {
	const rootDir = getProjectRoot();
	const lines = [
		`│ 0. 📂 . (Project Root) /`,
		...folders.map(f => `│ ${f.index}. ${f.displayLine}`)
	];

	return `╭─ • 「 📁 𝗦𝗘𝗟𝗘𝗖𝗧 𝗗𝗜𝗥𝗘𝗖𝗧𝗢𝗥𝗬 : 𝗦𝗧𝗘𝗣 𝟮/𝟯 」 • ─╮
│
│ 📄 𝗙𝗶𝗹𝗲 : ${fileName}
│ 📍 𝗥𝗼𝗼𝘁 : ${path.basename(rootDir)}/
│
${lines.join("\n")}
│
│ 💬 Reply with a number (0 - ${folders.length})
│    to choose the target folder.
│
╰──────────────────────────────────────────╯`;
}

function formatAskContentBox(fileName, relFolder) {
	return `╭─ • 「 🧩 𝗖𝗢𝗗𝗘 / 𝗠𝗘𝗗𝗜𝗔 : 𝗦𝗧𝗘𝗣 𝟯/𝟯 」 • ─╮
│
│ 📄 𝗙𝗶𝗹𝗲 : ${fileName}
│ 📂 𝗗𝗶𝗿 : ${relFolder || "."}/
│
│ ✨ 𝗕𝗼𝘀𝘀, 𝗽𝗹𝗲𝗮𝘀𝗲 𝗲𝗻𝘁𝗲𝗿 𝘁𝗵𝗲 𝗝𝗮𝘃𝗮𝗦𝗰𝗿𝗶𝗽𝘁
│    𝗰𝗼𝗱𝗲, 𝗳𝗶𝗹𝗲, 𝗼𝗿 𝗶𝗺𝗮𝗴𝗲.
│
╰────────────────────────────────────────╯`;
}

function formatLoadingBox(fileName, relPath) {
	return `╭─ • 「 ⏳ 𝗟𝗢𝗔𝗗𝗜𝗡𝗚 & 𝗦𝗔𝗩𝗜𝗡𝗚 」 • ─╮
│
│ 🔄 Writing file & syncing system...
│ 📄 ${fileName}
│ 📍 ${relPath}
│
╰────────────────────────────────╯`;
}

function formatSuccessBox({ fileName, relPath, sizeBytes, cmdStatus }) {
	const kb = (sizeBytes / 1024).toFixed(2);
	return `╭─ • 「 ✅ 𝗙𝗶𝗹𝗲 𝗦𝗮𝘃𝗲𝗱 𝗦𝘂𝗰𝗰𝗲𝘀𝘀𝗳𝘂𝗹𝗹𝘆 」 • ─╮
│
│ 📄 𝗙𝗶𝗹𝗲   : ${fileName}
│ 📂 𝗣𝗮𝘁𝗵   : ${relPath}
│ 📦 𝗦𝗶𝘇𝗲   : ${kb} KB
│ ⚡ 𝗖𝗼𝗺𝗺𝗮𝗻𝗱: ${cmdStatus}
│
│ 🛡️ Ready without bot restart!
│
╰────────────────────────────────────────╯`;
}

function extractCodeFromBody(body) {
	const raw = String(body || "").trim();
	if (!raw)
		return "";
	const fencedMatch = raw.match(/^```(?:javascript|js)?\s*\n([\s\S]*?)\n```$/i);
	if (fencedMatch)
		return fencedMatch[1];
	return raw;
}

/**
 * scripts/cmds ফোল্ডারের ভেতরে .js ফাইল সেভ হলে বট রিস্টার্ট ছাড়াই লাইভ লোড করে
 */
async function hotLoadCommandIfApplicable(filePath, api, usersData, threadsData, globalData) {
	const cmdsRoot = path.resolve(getProjectRoot(), "scripts", "cmds");
	const resolvedFile = path.resolve(filePath);

	if (!resolvedFile.startsWith(cmdsRoot + path.sep) || !resolvedFile.endsWith(".js")) {
		return "Saved (Non-command / sub-asset)";
	}

	const commandName = path.basename(resolvedFile, ".js");

	try {
		delete require.cache[require.resolve(resolvedFile)];
		const newCmd = require(resolvedFile);

		if (!newCmd || !newCmd.config || !newCmd.config.name || typeof newCmd.onStart !== "function") {
			return "Saved, but missing valid config/onStart";
		}

		const realName = String(newCmd.config.name).toLowerCase();
		const oldCmd = global.GoatBot?.commands?.get(realName);

		// পুরনো aliases পরিষ্কার করা
		if (oldCmd?.config?.aliases && Array.isArray(oldCmd.config.aliases) && global.GoatBot?.aliases) {
			for (const alias of oldCmd.config.aliases) {
				if (global.GoatBot.aliases.get(alias) === realName) {
					global.GoatBot.aliases.delete(alias);
				}
			}
		}

		global.GoatBot.commands.set(realName, newCmd);

		if (Array.isArray(newCmd.config.aliases) && global.GoatBot?.aliases) {
			for (const alias of newCmd.config.aliases) {
				global.GoatBot.aliases.set(alias, realName);
			}
		}

		if (typeof newCmd.onLoad === "function") {
			await newCmd.onLoad({ api, usersData, threadsData, globalData });
		}

		return `Live Loaded (!${realName})`;
	} catch (err) {
		return `Saved, load error: ${err.message}`;
	}
}

async function saveUploadedPayload({ event, targetDir, fileName, api, usersData, threadsData, globalData }) {
	const rootDir = getProjectRoot();
	const finalFileName = sanitizeFileName(fileName);
	if (!finalFileName) {
		throw new Error("Invalid file name.");
	}

	const fullTargetPath = path.join(targetDir, finalFileName);
	if (!isSafeTargetPath(rootDir, fullTargetPath)) {
		throw new Error("Unsafe target directory.");
	}

	await fs.ensureDir(targetDir);
	const relPath = path.relative(rootDir, fullTargetPath).replace(/\\/g, "/");

	const attachments = Array.isArray(event.attachments) ? event.attachments : [];
	const mediaAttachment = attachments.find(att => att && att.url);

	if (mediaAttachment) {
		const response = await axios.get(mediaAttachment.url, { responseType: "arraybuffer" });
		const buffer = Buffer.from(response.data);
		await fs.writeFile(fullTargetPath, buffer);
	} else {
		const codeText = extractCodeFromBody(event.body);
		if (!codeText) {
			throw new Error("No JavaScript code or image/file attachment received.");
		}
		await fs.writeFile(fullTargetPath, codeText, "utf8");
	}

	const stat = await fs.stat(fullTargetPath);
	const cmdStatus = await hotLoadCommandIfApplicable(fullTargetPath, api, usersData, threadsData, globalData);

	return {
		fileName: finalFileName,
		relPath,
		sizeBytes: stat.size,
		cmdStatus
	};
}

module.exports = {
	config: {
		name: "upload",
		aliases: ["addcmd", "savefile"],
		version: "1.0",
		author: "Nawab",
		countDown: 3,
		role: 2,
		description: {
			en: "Interactive file/JS/image uploader with nested folder tree and live command hot-reload",
			vi: "Trình tải lên tệp/JS/hình ảnh tương tác với cây thư mục lồng nhau và tải lại lệnh trực tiếp"
		},
		category: "owner",
		guide: {
			en: "   {pn}: start interactive upload (file name -> folder tree -> JS/image)"
				+ "\n   {pn} <fileName.js>: start directly with file name"
		}
	},

	onStart: async function ({ args, message, event }) {
		const senderID = String(event.senderID || event.userID || "");
		if (!isOwnerOrAdmin(senderID))
			return;

		const initialName = sanitizeFileName(args.join(" "));

		// ফাইল নেম আগে থেকেই দিলে সরাসরি ফোল্ডার ট্রি দেখাবে
		if (initialName) {
			const rootDir = getProjectRoot();
			const folders = buildFolderTree(rootDir);
			const sent = await message.reply(formatFolderTreeBox(initialName, folders));

			global.GoatBot.onReply.set(sent.messageID, {
				commandName: this.config.name,
				messageID: sent.messageID,
				author: senderID,
				step: "SELECT_FOLDER",
				fileName: initialName,
				folders
			});
			return;
		}

		// না দিলে আগে ফাইলের নাম চাইবে
		const sent = await message.reply(formatAskFileNameBox());
		global.GoatBot.onReply.set(sent.messageID, {
			commandName: this.config.name,
			messageID: sent.messageID,
			author: senderID,
			step: "ASK_FILENAME"
		});
	},

	onReply: async function ({ Reply, event, message, api, usersData, threadsData, globalData }) {
		const senderID = String(event.senderID || event.userID || "");
		if (String(Reply.author) !== senderID || !isOwnerOrAdmin(senderID))
			return;

		const rootDir = getProjectRoot();

		// STEP 1: ফাইলের নাম গ্রহণ ও ফোল্ডার ট্রি দেখানো
		if (Reply.step === "ASK_FILENAME") {
			const fileName = sanitizeFileName(event.body);
			if (!fileName) {
				return message.reply("⚠️ Please enter a valid file name (e.g., `botstats.js` or `logo.png`).");
			}

			const folders = buildFolderTree(rootDir);
			const sent = await message.reply(formatFolderTreeBox(fileName, folders));

			global.GoatBot.onReply.set(sent.messageID, {
				commandName: this.config.name,
				messageID: sent.messageID,
				author: senderID,
				step: "SELECT_FOLDER",
				fileName,
				folders
			});
			return;
		}

		// STEP 2: ডিরেক্টরি নম্বর নির্বাচন ও কোড/ইমেজ চাওয়া
		if (Reply.step === "SELECT_FOLDER") {
			const choice = parseInt(String(event.body || "").trim(), 10);
			const folders = Reply.folders || [];

			if (Number.isNaN(choice) || choice < 0 || choice > folders.length) {
				return message.reply(`⚠️ Invalid selection. Please reply with a number from 0 to ${folders.length}.`);
			}

			const selectedFolder = choice === 0
				? { fullPath: rootDir, relPath: "." }
				: folders[choice - 1];

			const sent = await message.reply(formatAskContentBox(Reply.fileName, selectedFolder.relPath));

			global.GoatBot.onReply.set(sent.messageID, {
				commandName: this.config.name,
				messageID: sent.messageID,
				author: senderID,
				step: "WAIT_CONTENT",
				fileName: Reply.fileName,
				targetDir: selectedFolder.fullPath,
				relFolder: selectedFolder.relPath
			});
			return;
		}

		// STEP 3: JavaScript কোড বা ইমেজ গ্রহণ, লোডিং, সেভ ও লাইভ লোড
		if (Reply.step === "WAIT_CONTENT") {
			const hasAttachment = Array.isArray(event.attachments) && event.attachments.some(a => a && a.url);
			const hasCode = Boolean(extractCodeFromBody(event.body));

			if (!hasAttachment && !hasCode) {
				return message.reply("⚠️ Please send JavaScript code or attach an image/file.");
			}

			const expectedRelPath = path.posix.join(
				Reply.relFolder === "." ? "" : Reply.relFolder,
				Reply.fileName
			);

			const loadingMsg = await message.reply(formatLoadingBox(Reply.fileName, expectedRelPath));

			try {
				const result = await saveUploadedPayload({
					event,
					targetDir: Reply.targetDir,
					fileName: Reply.fileName,
					api,
					usersData,
					threadsData,
					globalData
				});

				if (loadingMsg?.messageID) {
					try {
						await api.unsendMessage(loadingMsg.messageID);
					} catch (e) {}
				}

				return message.reply(formatSuccessBox(result));
			} catch (err) {
				return message.reply(`❌ Failed to save file: ${err.message}`);
			}
		}
	}
};
