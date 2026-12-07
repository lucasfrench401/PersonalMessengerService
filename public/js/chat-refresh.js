const historySection = document.querySelector("#message-history");
const messagesUrl = new URL(window.location.href);
messagesUrl.searchParams.set("format", "json");

let lastMessageId;

async function refreshMessages() {
  try {
    const response = await fetch(messagesUrl, { redirect: "manual" });

    if (!response.ok) {
      return;
    }

    const messages = await response.json();
    const newestId = messages.at(-1)?.id ?? null;

    if (newestId === lastMessageId) {
      return;
    }

    const list = document.createElement("ul");

    for (const message of messages) {
      const item = document.createElement("li");
      const sender = document.createElement("strong");
      sender.textContent = `${message.sender}:`;

      item.append(sender, ` ${message.content}`);
      list.append(item);
    }

    if (messages.length === 0) {
      const empty = document.createElement("p");
      empty.textContent = "No messages yet. Say hello!";
      historySection.replaceChildren(empty);
    } else {
      historySection.replaceChildren(list);
    }

    lastMessageId = newestId;
  } catch (error) {
    console.warn("Could not refresh chat.", error);
  } finally {
    setTimeout(refreshMessages, 2000);
  }
}

if (historySection) {
  setTimeout(refreshMessages, 2000);
}