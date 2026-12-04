const messages = document.getElementById("messages");
const messageForm = document.getElementById("messageForm");
const messageInput = document.getElementById("messageInput");
const searchChats = document.getElementById("searchChats");

const chatItems = document.querySelectorAll(".chat-item");

// Automatically scroll to the latest message when page opens.
messages.scrollTop = messages.scrollHeight;

// Send a new message.
messageForm.addEventListener("submit", function (e) {
  e.preventDefault();

  const text = messageInput.value.trim();

  if (text === "") {
    return;
  }

  const message = document.createElement("div");
  message.className = "message sent";

  const content = document.createElement("div");
  content.className = "message-content";

  content.textContent = text;

  const time = document.createElement("small");

  time.textContent =
    new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }) + " ✓✓";

  content.appendChild(time);
  message.appendChild(content);

  messages.appendChild(message);

  messageInput.value = "";

  // Scroll to the newly added message.
  messages.scrollTop = messages.scrollHeight;
});

// Search conversations.
searchChats.addEventListener("input", function () {
  const searchText = searchChats.value.toLowerCase();

  chatItems.forEach(function (item) {
    const name = item.dataset.name.toLowerCase();

    if (name.includes(searchText)) {
      item.style.display = "flex";
    } else {
      item.style.display = "none";
    }
  });
});

// Change the selected contact.
chatItems.forEach(function (item) {
  item.addEventListener("click", function () {
    chatItems.forEach(function (chat) {
      chat.classList.remove("active");
    });

    item.classList.add("active");

    document.getElementById("headerName").innerText = item.dataset.name;

    document.getElementById("headerAvatar").innerText =
      item.dataset.name.charAt(0);
  });
});
