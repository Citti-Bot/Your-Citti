module.exports = {
  config: {
    name: "accept",
    aliases: ["acp", "confirm"],
    version: "2.5.1",
    author: "Nawab",
    countDown: 10,
    role: 2,
    shortDescription: "Accept or delete friend requests",
    longDescription: "Manage your Facebook friend requests easily.",
    category: "Utility",
    guide: "{pn}"
  },

  onStart: async function ({ event, api, commandName }) {
    const { threadID, messageID, senderID } = event;
    const uid = String(api.getCurrentUserID());

    try {
      const form = {
        av: uid,
        fb_api_req_friendly_name: "FriendingCometFriendRequestsRootQueryRelayPreloader",
        fb_api_caller_class: "RelayModern",
        doc_id: "4499164963466303",
        variables: JSON.stringify({ input: { scale: 3 } })
      };

      const rawRes = await fetchGraphQL(api, form);
      const data = typeof rawRes === "string" ? JSON.parse(rawRes) : rawRes;

      if (Array.isArray(data?.errors) && data.errors.length > 0) {
        const errMsg = data.errors[0]?.message || "GraphQL rejected request";
        console.error("Accept GraphQL errors:", JSON.stringify(data.errors));
        return api.sendMessage(`❌ FB GraphQL Error: ${errMsg}`, threadID, messageID);
      }

      const listRequest = data?.data?.viewer?.friending_possibilities?.edges || [];

      if (listRequest.length === 0) {
        return api.sendMessage("✅ No pending friend requests found.", threadID, messageID);
      }

      let msg = "📩 𝐏𝐞𝐧𝐝𝐢𝐧𝐠 𝐅𝐫𝐢𝐞𝐧𝐝 𝐑𝐞𝐪𝐮𝐞𝐬𝐭𝐬:\n━━━━━━━━━━━━━━━━━━\n";
      listRequest.forEach((user, index) => {
        const node = user?.node || {};
        msg += `\n${index + 1}. 𝐍𝐚𝐦𝐞: ${node.name || "Unknown"}\n𝐈𝐃: ${node.id || "N/A"}\n`;
      });

      api.sendMessage(
        `${msg}\n━━━━━━━━━━━━━━━━━━\nReply with:\n➤ add <number | all>\n➤ del <number | all>`,
        threadID,
        (err, info) => {
          if (err || !info?.messageID) {
            console.error("Accept sendMessage error:", err);
            return;
          }
          global.GoatBot.onReply.set(info.messageID, {
            commandName,
            messageID: info.messageID,
            listRequest,
            author: senderID
          });
        }
      );
    } catch (err) {
      console.error("Accept onStart error:", err);
      return api.sendMessage(
        `❌ Error fetching requests: ${err?.message || "API connection failed."}`,
        threadID,
        messageID
      );
    }
  },

  onReply: async function ({ event, api, Reply }) {
    const { author, listRequest, messageID } = Reply;
    if (String(event.senderID) !== String(author)) return;

    const args = (event.body || "").trim().toLowerCase().split(/\s+/);
    const action = args[0];
    const target = args[1];

    if (!["add", "del"].includes(action) || !target) return;

    const targets = target === "all"
      ? listRequest.map((_, i) => i + 1)
      : args.slice(1).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= listRequest.length);

    if (targets.length === 0) {
      return api.sendMessage("❌ Invalid request number.", event.threadID, event.messageID);
    }

    const uid = String(api.getCurrentUserID());
    const success = [];
    const failed = [];

    if (typeof api.unsendMessage === "function") {
      api.unsendMessage(messageID, () => {});
    }

    const processingMsg = await new Promise((resolve) => {
      api.sendMessage(`⏳ Processing ${targets.length} request(s)...`, event.threadID, (err, info) => {
        resolve(err ? null : info);
      });
    });

    for (const index of targets) {
      const user = listRequest[index - 1];
      const requesterId = user?.node?.id;
      const requesterName = user?.node?.name || requesterId || "Unknown";
      if (!requesterId) continue;

      const variables = {
        input: {
          source: "friends_tab",
          actor_id: uid,
          friend_requester_id: String(requesterId),
          client_mutation_id: Math.floor(Math.random() * 100000).toString()
        },
        scale: 3
      };

      const form = {
        av: uid,
        fb_api_caller_class: "RelayModern",
        variables: JSON.stringify(variables)
      };

      if (action === "add") {
        form.fb_api_req_friendly_name = "FriendingCometFriendRequestConfirmMutation";
        form.doc_id = "3147613905362928";
      } else {
        form.fb_api_req_friendly_name = "FriendingCometFriendRequestDeleteMutation";
        form.doc_id = "4108254489275063";
      }

      try {
        const rawRes = await fetchGraphQL(api, form);
        const resText = typeof rawRes === "string" ? rawRes : JSON.stringify(rawRes);
        if (resText.includes('"friendship_status":"ARE_FRIENDS"') || resText.includes('"friendship_status":"CAN_REQUEST"')) {
          success.push(requesterName);
        } else {
          failed.push(requesterName);
        }
      } catch (e) {
        failed.push(requesterName);
      }

      await new Promise(resolve => setTimeout(resolve, 1500));
    }

    if (processingMsg?.messageID && typeof api.unsendMessage === "function") {
      api.unsendMessage(processingMsg.messageID, () => {});
    }

    api.sendMessage(
      `✅ 𝐂𝐨𝐦𝐩𝐥𝐞𝐭𝐞𝐝!\n━━━━━━━━━━━━━━━━━━\n✨ 𝐀𝐜𝐜𝐞𝐩𝐭𝐞𝐝: ${success.length}\n❌ 𝐅𝐚𝐢𝐥𝐞𝐝: ${failed.length}\n━━━━━━━━━━━━━━━━━━\n${success.length > 0 ? "Users: " + success.join(", ") : ""}`,
      event.threadID,
      event.messageID
    );
    global.GoatBot.onReply.delete(messageID);
  }
};

async function fetchGraphQL(api, form) {
  const url = "https://www.facebook.com/api/graphql/";
  if (typeof api.httpPost === "function") {
    const maybePromise = api.httpPost(url, form);
    if (maybePromise && typeof maybePromise.then === "function") {
      return await maybePromise;
    }
    return await new Promise((resolve, reject) => {
      api.httpPost(url, form, (err, res) => {
        if (err) return reject(err);
        resolve(res);
      });
    });
  }
  throw new Error("api.httpPost is not available on this FCA build");
}
