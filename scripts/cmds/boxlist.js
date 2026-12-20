const moment = require("moment-timezone");

function sendRaw(api, body, threadID) {
  const tid = String(threadID);
  return new Promise((resolve, reject) => {
    api.sendMessage(String(body), tid, (err, info) => {
      if (err) return reject(err);
      resolve(info || null);
    });
  });
}

module.exports = {
  config: {
    name: "boxlist",
    version: "3.2",
    author: "Nawab",
    countDown: 5,
    role: 2,
    description: "Group list and management (Only active groups)",
    category: "admin",
    guide: {
      en: "{pn} work with reply"
    }
  },

  onStart: async function ({ api, event }) {
    const threadID = String(event.threadID);
    const senderID = String(event.senderID);

    let threadList = [];
    try {
      threadList = await api.getThreadList(100, null, ["INBOX"]);
    } catch (err) {
      console.error("boxlist getThreadList error:", err?.message || err);
      return sendRaw(api, "❌ গ্রুপ লিস্ট আনতে সমস্যা হয়েছে।", threadID).catch(() => {});
    }

    const activeGroups = (threadList || []).filter(
      (thread) =>
        thread &&
        thread.isGroup === true &&
        thread.isSubscribed === true &&
        thread.canReply !== false
    );

    if (activeGroups.length === 0) {
      return sendRaw(api, "❌ বর্তমানে কোনো একটিভ গ্রুপ খুঁজে পাওয়া যায়নি।", threadID).catch(() => {});
    }

    let msg = "👑 𝐀𝐂𝐓𝐈𝐕𝐄 𝐆𝐑𝐎𝐔𝐏 𝐋𝐈𝐒𝐓 👑\n━━━━━━━━━━━━━━━━━━\n";
    const list = [];
    let num = 1;

    for (const thread of activeGroups) {
      const tid = String(thread.threadID);
      const tName = thread.threadName || thread.name || "Unnamed Group";
      const memberCount = Array.isArray(thread.participantIDs) ? thread.participantIDs.length : 0;

      list.push({
        threadID: tid,
        threadName: tName,
        memberCount
      });

      msg += `|${num++}| 📂 ${tName}\n🆔 ${tid} (${memberCount} members)\n━━━━━━━━━━━━━━━━━━\n`;
    }

    msg += "💡 [number/all + L] -> Simple Leave\n💡 [number/all + L + noti + text] -> Message then Leave\n💡 [number/all + text] -> Simple Notify";

    api.sendMessage(msg, threadID, (err, info) => {
      if (err || !info?.messageID) {
        console.error("boxlist sendMessage error:", err?.message || err);
        return;
      }
      global.GoatBot.onReply.set(String(info.messageID), {
        commandName: this.config.name,
        messageID: String(info.messageID),
        author: senderID,
        list
      });
    });
  },

  onReply: async function ({ api, event, Reply }) {
    const { author, list } = Reply;
    if (String(event.senderID) !== String(author)) return;

    const threadID = String(event.threadID);
    const input = (event.body || "").trim();
    const args = input.split(/\s+/);
    const action = (args[0] || "").toLowerCase();

    const sendNotice = async (text) => {
      try {
        return await sendRaw(api, text, threadID);
      } catch (e) {
        console.error("boxlist notice error:", e?.message || e);
        return null;
      }
    };

    const time = moment.tz("Asia/Dhaka").format("hh:mm A");
    let senderName = "Admin";
    try {
      const uid = String(event.senderID);
      const userInfo = await api.getUserInfo(uid);
      senderName = userInfo?.[uid]?.name || "Admin";
    } catch (_) {}

    const botID = String(api.getCurrentUserID());

    const premiumStyle = (text) => `»—💝— **𝙽𝙾𝚃𝙸𝙵𝙸𝙲𝙰𝚃𝙸𝙾𝙽** —💝—«

 ➤ 𝐓𝐢𝐦𝐞: ${time}
 ➤ 𝐀𝐝𝐦𝐢𝐧: ${senderName}

»———————— 𝐂𝐨𝐧𝐭𝐞𝐧𝐭 ————————«

${text}

»────────────────────«
🌸         Thank You Everyone        🌸`;

    const handleLeave = async (targetThreadID, msgContent) => {
      const tid = String(targetThreadID);
      try {
        if (msgContent) {
          await sendRaw(api, premiumStyle(msgContent), tid);
        }
        await api.removeUserFromGroup(botID, tid);
        return true;
      } catch (e) {
        return false;
      }
    };

    // ১. সব গ্রুপ থেকে লিভ
    if (action === "all" && args[1]?.toLowerCase() === "l") {
      let messageToSend = null;
      if (args[2]?.toLowerCase() === "noti") messageToSend = args.slice(3).join(" ");

      await sendNotice("⏳ Processing leave from all groups...");
      for (const group of list) {
        await handleLeave(group.threadID, messageToSend);
      }
      return sendNotice("✅ Successfully left all groups.");
    }

    // ২. সব গ্রুপে নোটিফিকেশন
    if (action === "all") {
      const messageContent = args.slice(1).join(" ");
      if (!messageContent) return sendNotice("⚠️ Please provide a message content.");
      await sendNotice("⏳ Sending notification to all groups...");
      for (const group of list) {
        try {
          await sendRaw(api, premiumStyle(messageContent), group.threadID);
        } catch (_) {}
      }
      return sendNotice("✅ Notification sent to all groups.");
    }

    // ৩. নির্দিষ্ট গ্রুপ থেকে লিভ
    if (!isNaN(action) && args[1]?.toLowerCase() === "l") {
      const index = parseInt(action, 10) - 1;
      const group = list[index];
      if (group) {
        let messageToSend = null;
        if (args[2]?.toLowerCase() === "noti") messageToSend = args.slice(3).join(" ");
        const ok = await handleLeave(group.threadID, messageToSend);
        return sendNotice(ok ? `✅ Left from "${group.threadName}".` : `❌ Failed to leave "${group.threadName}".`);
      }
    }

    // ৪. নির্দিষ্ট গ্রুপে নোটিফিকেশন
    if (!isNaN(action)) {
      const index = parseInt(action, 10) - 1;
      const group = list[index];
      if (group) {
        const messageContent = args.slice(1).join(" ");
        if (!messageContent) return sendNotice("⚠️ Please provide a message content.");
        try {
          await sendRaw(api, premiumStyle(messageContent), group.threadID);
          return sendNotice(`✅ Sent to: ${group.threadName}`);
        } catch (_) {
          return sendNotice(`❌ Failed to send to ${group.threadName}.`);
        }
      }
    }

    return sendNotice("⚠️ Wrong format!");
  }
};
